'use strict';

// Sidecar for n8n: GET /report scrapes fresh, keeps the snapshot, validates it and returns the qualification result.
const http = require('node:http');
const path = require('node:path');
const { adaptScraperV1 } = require('./scraper-v1-adapter');
const { qualifyClosingToday } = require('./qualify-closing-today');
const { HELP_TEXT, applyCommand, parseCommand } = require('./report-modification');
const { caption, renderPages } = require('./render-ipo-watch');

const MAX_BODY_BYTES = 1024 * 1024;

const SCRAPER_ROOT = process.env.SCRAPER_ROOT ?? path.resolve(__dirname, '..', '..', 'IPO-chittorgarh');
const HOST = process.env.HOST ?? '0.0.0.0';
const PORT = Number(process.env.PORT ?? 8080);
const { collectOpenIpos, fetchPublicImage } = require(path.join(SCRAPER_ROOT, 'src', 'ipo-fetcher'));
const { resolveOutputDirectory, writeSnapshot } = require(path.join(SCRAPER_ROOT, 'src', 'ipo-output'));
const outputDirectory = resolveOutputDirectory(process.env.IPO_OUTPUT_DIR, SCRAPER_ROOT);

const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

// shortcut: fixed 3 x 20 s retry, so a slow network reconnect after wake doesn't fail the run; fine for one daily trigger.
async function collectWithRetry() {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await collectOpenIpos({ useInvestorGainRating: true });
    } catch (error) {
      if (attempt === 3) throw error;
      console.warn(`Scrape attempt ${attempt} failed (${error.message}); retrying in 20 s.`);
      await sleep(20000);
    }
  }
}

// A missing or unsafe logo only changes presentation (initials fallback); it never affects qualification.
async function attachLogos(qualified) {
  await Promise.all(qualified.map(async ipo => {
    ipo.logoDataUri = null;
    if (!ipo.logoUrl) return;
    try {
      const { contentType, base64 } = await fetchPublicImage(ipo.logoUrl);
      ipo.logoDataUri = `data:${contentType};base64,${base64}`;
    } catch (error) {
      console.warn(`Logo unavailable for ${ipo.name}: ${error.message}`);
    }
  }));
}

async function buildReport() {
  const snapshot = await collectWithRetry();
  const snapshotPath = await writeSnapshot(outputDirectory, snapshot);
  const reportDate = snapshot.capturedAtIst.slice(0, 10);
  const result = qualifyClosingToday(snapshot, adaptScraperV1(JSON.stringify(snapshot)), reportDate);
  if (result.qualified) await attachLogos(result.qualified);
  return { ...result, snapshotFile: path.basename(snapshotPath) };
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('Request body is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function isReport(report) {
  return report && /^\d{4}-\d{2}-\d{2}$/.test(report.reportDate) && Array.isArray(report.qualified);
}

// POST /render { report } -> one HTML page per image; POST /modify { report, text } -> changed report, help or error.
async function handlePost(request, response) {
  let body;
  try {
    body = await readJson(request);
  } catch (error) {
    return sendJson(response, 400, { error: `Invalid JSON body: ${error.message}` });
  }
  if (!isReport(body.report)) return sendJson(response, 400, { error: 'Body must contain a report with reportDate and qualified[].' });
  if (request.url === '/render') {
    return sendJson(response, 200, { pages: renderPages(body.report), caption: caption(body.report) });
  }
  if (request.url === '/modify') {
    const command = parseCommand(body.text);
    if (command.action === 'help') return sendJson(response, 200, { message: HELP_TEXT });
    const result = command.error ? command : applyCommand(body.report, command);
    if (result.error) return sendJson(response, 200, { message: result.error });
    return sendJson(response, 200, { report: result.report });
  }
  return sendJson(response, 404, { error: 'Not found.' });
}

// shortcut: one in-flight run at a time (409 otherwise); fine for a single daily trigger.
let running = false;

http.createServer(async (request, response) => {
  if (request.method === 'POST') return handlePost(request, response);
  if (request.method !== 'GET') return sendJson(response, 405, { error: 'Method not allowed.' });
  if (request.url === '/health') return sendJson(response, 200, { ok: true });
  if (request.url !== '/report') return sendJson(response, 404, { error: 'Not found.' });
  if (running) return sendJson(response, 409, { error: 'A report run is already in progress.' });
  running = true;
  try {
    sendJson(response, 200, await buildReport());
  } catch (error) {
    console.error(`IPO report failed: ${error.message}`);
    sendJson(response, 200, { status: 'indeterminate', issues: [{ code: 'scrape_failed', path: '$', message: error.message }] });
  } finally {
    running = false;
  }
}).listen(PORT, HOST, () => console.log(`IPO report server listening on ${HOST}:${PORT}`));
