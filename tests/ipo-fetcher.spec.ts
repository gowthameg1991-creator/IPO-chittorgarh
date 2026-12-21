import { test, expect } from '@playwright/test';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const {
  INVESTORGAIN_RATING_URL,
  buildListingApiUrl,
  isIssueOpen,
  listingRowsForDate,
  parseDateTimeWithIstOffset,
  parseDetailHtml,
  parseGmpHtml,
  parseHumanDate,
  parseIndianDate,
  parseNumericValue,
  parsePriceBand,
  parseSubscriptionHtml,
  validateSourceUrl,
} = require('../src/ipo-data');
const { resolveOutputDirectory, writeSnapshot } = require('../src/ipo-output');
const { collectOpenIpos, fetchPublicImage, fetchPublicResource } = require('../src/ipo-fetcher');

const fixedNow = new Date('2026-10-17T12:00:00.000Z');
const captureDate = new Date('2026-10-17T06:30:00.000Z');
const listingUrl = 'https://www.chittorgarh.com/report/ipo-in-india-list-main-board-sme/82/mainboard/';

function listingRow({ name, issueId, category = 'Mainboard', opening = '15-Oct-2026', closing = '19-Oct-2026' }) {
  return {
    Company: `<a href="https://www.chittorgarh.com/ipo/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-ipo/${issueId}/">${name} Ltd.</a> O`,
    'Issue Category': category,
    'Pricing Method': 'Bookbuilding',
    'Opening Date': opening,
    'Closing Date': closing,
    'Listing Date': '23-Oct-2026',
    'Issue Price (Rs.)': '100.00 to 110.00',
    'Total Issue Amount (Incl.Firm reservations) (Rs.cr.)': '500.00',
    'Fresh Capital (Rs.cr.)': '250.00',
    'Offer for sale (Rs.cr.)': '250.00',
    'Listing at': 'BSE, NSE',
    'Left Lead Manager': 'Example Financial Ltd.',
  };
}

function listingPayload(rows) {
  return { reportTableData: rows, totalRecords: rows.length, totalPages: 1 };
}

test('constructs the source API URL for the current fiscal year in India time', () => {
  expect(buildListingApiUrl(new Date('2026-10-17T12:00:00.000Z'))).toBe(
    'https://webnodejs.chittorgarh.com/cloud/report/data-read/82/1/10/2026/2026-27/0/mainboard/0?search=',
  );
  expect(buildListingApiUrl(new Date('2026-02-01T12:00:00.000Z'))).toContain('/2026/2025-26/');
});

test('parses listing rows and includes only mainboard issues open on the IST capture date', () => {
  const payload = listingPayload([
    listingRow({ name: 'Open Issue', issueId: '101' }),
    listingRow({ name: 'Closing Today', issueId: '102', closing: '17-Oct-2026' }),
    listingRow({ name: 'Upcoming Issue', issueId: '103', opening: '21-Oct-2026', closing: '23-Oct-2026' }),
    listingRow({ name: 'Closed Issue', issueId: '104', opening: '01-Oct-2026', closing: '16-Oct-2026' }),
    listingRow({ name: 'SME Issue', issueId: '105', category: 'SME' }),
  ]);
  const open = listingRowsForDate(payload, fixedNow);
  expect(open.map(issue => issue.name)).toEqual(['Open Issue Ltd.', 'Closing Today Ltd.']);
  expect(open[0].listing.totalIssueSizeInrCrore).toBe(500);
  expect(open[0].detailUrl).toMatch(/\/ipo\/open-issue-ipo\/101\/$/);
});

test('rejects incomplete listing responses and invalid issue dates', () => {
  expect(() => listingRowsForDate({ reportTableData: [], totalRecords: 1, totalPages: 1 }, fixedNow)).toThrow(/incomplete snapshot/);
  expect(() => listingRowsForDate({
    reportTableData: [listingRow({ name: 'Bad Date', issueId: '201', opening: 'not-a-date' })],
    totalRecords: 1,
    totalPages: 1,
  }, fixedNow)).toThrow(/Invalid issue dates/);
});

test('skips announced issues whose dates are not set yet', () => {
  const payload = listingPayload([
    listingRow({ name: 'Open Issue', issueId: '101' }),
    listingRow({ name: 'Undated Issue', issueId: '301', opening: '', closing: '' }),
  ]);
  expect(listingRowsForDate(payload, fixedNow).map(issue => issue.name)).toEqual(['Open Issue Ltd.']);
});

test('normalizes numeric values, price bands, and date boundaries', () => {
  expect(parseNumericValue('₹1,21,74,046 shares')).toBe(12174046);
  expect(parseNumericValue('-ve')).toBeNull();
  expect(parsePriceBand('₹665 to ₹700')).toMatchObject({ low: 665, high: 700, currency: 'INR' });
  expect(parseIndianDate('15-Oct-2026')).toBe('2026-10-15');
  expect(parseHumanDate('Fri, Oct 23, 2026T')).toBe('2026-10-23');
  expect(isIssueOpen('2026-10-15', '2026-10-19', fixedNow)).toBe(true);
  expect(isIssueOpen('2026-10-18', '2026-10-19', fixedNow)).toBe(false);
  expect(isIssueOpen('2026-10-15', '2026-10-16', fixedNow)).toBe(false);
});

test('uses the one-lot retail row and the structured listing date when the older fields are blank', () => {
  const row = listingRow({ name: 'Example', issueId: '501' });
  const payload = listingPayload([{
    ...row,
    'Listing Date': '',
    '~ListingDate': '2026-10-23T00:00:00.000Z',
  }]);
  const [issue] = listingRowsForDate(payload, fixedNow);
  const html = `<table><thead><tr><th>Application</th><th>Lots</th><th>Shares</th><th>Amount</th></tr></thead>
    <tbody><tr><td>Retail (Max)</td><td>13</td><td>455</td><td>₹50,050</td></tr>
    <tr><td>Retail (Min)</td><td>1</td><td>35</td><td>₹3,850</td></tr></tbody></table>`;
  const result = parseDetailHtml(html, issue);
  expect(result.issue.lotSizeShares).toBe(35);
  expect(result.issue.oneLotAmountInr).toBe(3850);
  expect(result.issueDates.listing).toBe('2026-10-23');
  expect(parseDetailHtml(html.replace('<td>1</td>', '<td>2</td>'), issue).issue.lotSizeShares).toBeNull();
  expect(parseDetailHtml(html, {
    ...issue, listingDatesRaw: { listing: '', structuredListing: '2026-02-30T00:00:00.000Z' },
  }).issueDates.listing).toBeNull();
});

test('extracts issue terms, financials, derived full-year CAGRs, KPI, and valuation metrics', () => {
  const issue = listingRowsForDate(listingPayload([listingRow({ name: 'Example', issueId: '301' })]), fixedNow)[0];
  const html = `
    <html><head><title>Example IPO</title></head><body>
      <h1>Example IPO</h1>
      <table><tr><td>IPO Date</td><td>15 to 19 Oct, 2026</td></tr>
        <tr><td>Listing Date</td><td>Fri, Oct 23, 2026</td></tr>
        <tr><td>Price Band</td><td>₹100 to ₹110</td></tr>
        <tr><td>Issue Price</td><td>₹110 per share</td></tr>
        <tr><td>Lot Size</td><td>10 Shares</td></tr>
        <tr><td>Sale Type</td><td>OFS only</td></tr>
        <tr><td>Share Holding Pre Issue</td><td>1,00,000 shares</td></tr>
        <tr><td>Share Holding Post Issue</td><td>1,00,000 shares</td></tr>
      </table>
      <table><tr><td>Total Issue Size</td><td>10,000 shares (agg. up to ₹11 Cr)</td></tr></table>
      <div class="ipo-summary"><div><h2>About Example Ltd.</h2><span>Updated on Oct 10, 2026</span></div>
        <p>Example Ltd. makes industrial equipment for manufacturing customers in India.</p></div>
      <h2>Company Financials</h2>
      <table><tr><th>Period Ended</th><th>31 Mar 2024</th><th>31 Mar 2025</th><th>31 Mar 2026</th><th>30 Jun 2026</th></tr>
        <tr><td>Total Income</td><td>100</td><td>120</td><td>144</td><td>30</td></tr>
        <tr><td>Profit After Tax</td><td>10</td><td>12</td><td>14.4</td><td>3</td></tr>
      </table>
      <table><tr><th>KPI</th><th>Mar 31, 2026</th></tr><tr><td>ROE</td><td>14.5%</td></tr></table>
      <table><tr><th>Valuation Metric</th><th>Pre IPO</th><th>Post IPO</th></tr>
        <tr><td>EPS (₹)</td><td>8.88</td><td>-ve</td></tr><tr><td>P/E (x)</td><td>12.5</td><td>-ve</td></tr>
      </table>
      <a href="https://www.investorgain.com/chr-gmp/example-ipo/301">GMP</a>
    </body></html>`;
  const parsed = parseDetailHtml(html, issue);
  expect(parsed.issue).toMatchObject({ lotSizeShares: 10, oneLotAmountInr: 1100, saleType: 'OFS only' });
  expect(parsed.company.description).toContain('industrial equipment');
  expect(parsed.financials.metrics['Total Income']).toEqual([100, 120, 144, 30]);
  expect(parsed.financials.derivedCagr.find((metric: any) => metric.metric === 'Total Income')).toMatchObject({
    startPeriod: '31 Mar 2024',
    endPeriod: '31 Mar 2026',
    years: 2,
    percent: 20,
  });
  expect(parsed.kpis.metrics.ROE.values[0].value).toBe(14.5);
  expect(parsed.valuation.EPS.postIpo).toEqual({ value: null, raw: '-ve' });
  expect(parsed.gmpUrl).toBe('https://www.investorgain.com/chr-gmp/example-ipo/301');
});

test('derives zero fresh issue only when the source explicitly says OFS only', () => {
  const issue = listingRowsForDate(listingPayload([listingRow({ name: 'OFS', issueId: '302' })]), fixedNow)[0];
  issue.listing.freshIssueInrCrore = null;
  const parsed = parseDetailHtml('<table><tr><td>Sale Type</td><td>OFS only</td></tr></table>', issue);
  expect(parsed.issue.freshIssueInrCrore).toBe(0);
  expect(parsed.issue.freshIssueBasis).toBe('derived_from_explicit_ofs_only_sale_type');

  const mixedIssue = { ...issue, listing: { ...issue.listing, freshIssueInrCrore: null } };
  const mixed = parseDetailHtml('<table><tr><td>Sale Type</td><td>Fresh capital cum OFS</td></tr></table>', mixedIssue);
  expect(mixed.issue.freshIssueInrCrore).toBeNull();
  expect(mixed.issue.freshIssueBasis).toBeNull();
});

test('parses live subscription totals, categories, and reported timestamp', () => {
  const html = `<h2>IPO Subscription Status</h2>
    <p>The Example IPO is subscribed 7.78 times on October 16, 2026 5:07:12 PM (Day 2).</p>
    <table><tr><th>Category</th><th>Subscription (x)</th><th>Shares Offered</th><th>Shares bid for</th></tr>
      <tr><td>QIB (Ex Anchor)</td><td>3.95</td><td>24,32,010</td><td>96,12,750</td></tr>
      <tr><td>Retail</td><td>7.14</td><td>42,56,016</td><td>3,03,93,699</td></tr>
      <tr><td>Total</td><td>7.78</td><td>85,26,033</td><td>6,63,72,306</td></tr>
    </table><p>Total Applications: 12,15,819</p>`;
  const parsed = parseSubscriptionHtml(html);
  expect(parsed.totalTimes).toBe(7.78);
  expect(parsed.totalApplications).toBe(1215819);
  expect(parsed.asOf).toBe('2026-10-16T17:07:12+05:30');
  expect(parsed.categories).toHaveLength(2);
  expect(parsed.categories[0].sharesBidFor).toBe(9612750);
});

test('parses latest unofficial GMP and retains its history and source-time text', () => {
  const html = `<table><tr><th>GMP Date</th><th>GMP</th><th>Est. Listing Price on upper price</th><th>Est. Profit*</th><th>Trend</th></tr>
    <tr><td>17-Oct 19:37</td><td>₹505 (72.14%) ▼</td><td>₹1,205</td><td>₹10,605</td><td>Strong Upward</td></tr>
    <tr><td>16-Oct 23:37</td><td>₹516 (73.71%) ▲</td><td>₹1,216</td><td>₹10,836</td><td>Strong Upward</td></tr></table>`;
  const parsed = parseGmpHtml(html, new Date('2026-10-17T14:00:00.000Z'));
  expect(parsed).toMatchObject({
    amountInr: 505,
    percent: 72.14,
    asOf: '2026-10-17T19:37:00+05:30',
    estimatedListingPriceInr: 1205,
  });
  expect(parsed.history).toHaveLength(2);
});

test('validates source URLs and restricts output to approved directories', () => {
  expect(() => validateSourceUrl('http://www.chittorgarh.com/ipo/name/1/')).toThrow(/HTTPS/);
  expect(() => validateSourceUrl('https://attacker.example/ipo/name/1/')).toThrow(/allowlist/);
  expect(() => validateSourceUrl('https://www.investorgain.com/other/path/1')).toThrow(/allowlist/);
  expect(validateSourceUrl('https://www.investorgain.com/gmp/example-ipo-gmp/501/').pathname).toBe('/gmp/example-ipo-gmp/501/');
  expect(() => resolveOutputDirectory('..\\outside', 'C:\\project', 'win32')).toThrow(/data\/daily/);
  expect(resolveOutputDirectory('/ipo-output', '/workspace/project', 'linux')).toBe('/ipo-output');
});

test('follows only same-origin canonical redirects within the allowlist', async () => {
  const calls: string[] = [];
  const responses = [
    new Response('', { status: 308, headers: { location: '/chr-gmp/example-ipo/501/' } }),
    new Response('<html>ok</html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }),
  ];
  const result = await fetchPublicResource(
    'https://www.investorgain.com/chr-gmp/example-ipo/501',
    'html',
    async (url: string) => {
      calls.push(url);
      return responses.shift()!;
    },
  );
  expect(calls).toEqual([
    'https://www.investorgain.com/chr-gmp/example-ipo/501',
    'https://www.investorgain.com/chr-gmp/example-ipo/501/',
  ]);
  expect(result.url).toBe('https://www.investorgain.com/chr-gmp/example-ipo/501/');

  await expect(fetchPublicResource(
    'https://www.investorgain.com/chr-gmp/example-ipo/501',
    'html',
    async () => new Response('', { status: 302, headers: { location: 'https://attacker.example/redirect' } }),
  )).rejects.toThrow(/allowlist/);
});

test('writes and re-reads a valid timestamped JSON snapshot', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'ipo-json-test-'));
  const snapshot = {
    schemaVersion: '1.0',
    capturedAt: captureDate.toISOString(),
    timezone: 'Asia/Kolkata',
    sources: [{ kind: 'synthetic-test', url: listingUrl }],
    openIpos: [{ name: 'Fixture IPO', status: 'open', gmp: { amountInr: null } }],
  };
  try {
    const writtenPath = await writeSnapshot(directory, snapshot, captureDate);
    const contents = JSON.parse(await readFile(writtenPath, 'utf8'));
    expect(path.basename(writtenPath)).toMatch(/^ipo-open-mainboard-2026-10-17_/);
    expect(contents).toEqual(snapshot);
    expect(await readdir(directory)).toHaveLength(1);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('parses source timestamps with an explicit IST offset', () => {
  expect(parseDateTimeWithIstOffset('October 16, 2026 5:07:12 PM')).toBe('2026-10-16T17:07:12+05:30');
  expect(parseDateTimeWithIstOffset('not a date')).toBeNull();
});

test('records the final redirected GMP URL consistently in gmp.sourceUrl and sources[]', async () => {
  const html = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  const fetchImpl = async (url: string) => {
    if (url.startsWith('https://webnodejs.chittorgarh.com/')) {
      return new Response(JSON.stringify(listingPayload([listingRow({ name: 'Example', issueId: '501' })])), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/ipo/example-ipo/501/')) return html('<a href="https://www.investorgain.com/chr-gmp/example-ipo/501">GMP</a>');
    if (url.includes('/documents/subscription/501/')) return html('<p>No subscription yet.</p>');
    if (url === 'https://www.investorgain.com/chr-gmp/example-ipo/501') {
      return new Response('', { status: 301, headers: { location: '/gmp/example-ipo-gmp/501/' } });
    }
    if (url === 'https://www.investorgain.com/gmp/example-ipo-gmp/501/') return html('<p>No GMP table.</p>');
    throw new Error(`Unexpected fixture URL: ${url}`);
  };
  const snapshot = await collectOpenIpos({ now: fixedNow, fetchImpl });
  const [ipo] = snapshot.openIpos;
  const gmpSource = ipo.sources.find((source: any) => source.kind === 'unofficial-gmp');
  const subscriptionSource = ipo.sources.find((source: any) => source.kind === 'subscription');
  expect(ipo.gmp.sourceUrl).toBe('https://www.investorgain.com/gmp/example-ipo-gmp/501/');
  expect(gmpSource.url).toBe(ipo.gmp.sourceUrl);
  expect(subscriptionSource.url).toBe(ipo.subscription.sourceUrl);
});

test('matches the InvestorGain report without requiring a GMP link on the IPO detail page', async () => {
  const html = (body: string) => new Response(body, { headers: { 'content-type': 'text/html' } });
  const fixtureRow = (score: string, close: string) => `<tr><td><a href="/gmp/example-ipo/987/">Example</a>
    <span class="badge">IPO</span><span class="badge">CT</span></td><td>${score}</td><td>${close}</td></tr>`;
  const fetchImpl = async (url: string) => {
    if (url.startsWith('https://webnodejs.chittorgarh.com/')) {
      return Response.json(listingPayload([listingRow({ name: 'Example', issueId: '501', closing: '17-Oct-2026' })]));
    }
    if (url === INVESTORGAIN_RATING_URL) return html(`<table id="reportTable"><thead>
      <tr><th>Name▲▼</th><th>&#128293;Rating▲▼</th><th>Close</th></tr></thead><tbody>
      ${fixtureRow('&#128293;'.repeat(3), '17-Oct')}${fixtureRow('&#128293;'.repeat(5), '16-Oct')}
      </tbody></table>`);
    if (url.includes('/ipo/example-ipo/501/')) return html('<h1>Example IPO</h1>');
    if (url.includes('/documents/subscription/501/')) return html('<p>No subscription yet.</p>');
    throw new Error(`Unexpected fixture URL: ${url}`);
  };
  const snapshot = await collectOpenIpos({ now: fixedNow, fetchImpl, useInvestorGainRating: true });
  expect(snapshot.schemaVersion).toBe('1.1');
  expect(snapshot.openIpos[0].investorGainRating).toBe(3);
  expect(snapshot.openIpos[0]).not.toHaveProperty('gmp');
  expect(snapshot.sources[1]).toMatchObject({ kind: 'investorgain-rating', url: INVESTORGAIN_RATING_URL });
});

test('extracts the company logo URL from the IPO detail page and ignores unrelated images', () => {
  const issue = listingRowsForDate(listingPayload([listingRow({ name: 'Example', issueId: '601' })]), fixedNow)[0];
  const page = (images: string) => `<html><body><h1>Example IPO</h1>${images}</body></html>`;
  const logo = '<img src="https://www.chittorgarh.net/images/ipo/example-logo.png" alt="Example IPO Logo" width="225">';
  const decoy = '<img src="https://www.chittorgarh.net//images/ipo/prostocks-logo-small.png" alt="ProStocks Logo">';
  expect(parseDetailHtml(page(decoy + logo), issue).company.logoUrl).toBe('https://www.chittorgarh.net/images/ipo/example-logo.png');
  expect(parseDetailHtml(page(decoy), issue).company.logoUrl).toBeNull();
  expect(parseDetailHtml(page('<img src="https://attacker.example/x.png" alt="Example IPO Logo">'), issue).company.logoUrl).toBeNull();
  expect(parseDetailHtml(page('<img src="https://www.chittorgarh.net/images/ipo/x.svg" alt="Example IPO Logo">'), issue).company.logoUrl).toBeNull();
  const optimized = (url: string) => `<img src="/_next/image/?url=${encodeURIComponent(url)}&amp;w=384&amp;q=75" alt="Example IPO Logo">`;
  const safeUrl = 'https://www.chittorgarh.net/images/ipo/example-logo.png';
  expect(parseDetailHtml(page(optimized(safeUrl)), issue).company.logoUrl).toBe(safeUrl);
  expect(parseDetailHtml(page(optimized('https://example.org/images/ipo/example-logo.png')), issue).company.logoUrl).toBeNull();
  expect(parseDetailHtml(page(optimized('https://www.chittorgarh.net/images/ipo/example-logo.svg')), issue).company.logoUrl).toBeNull();
});

test('allows only raster IPO logo images on the Chittorgarh image path', () => {
  expect(validateSourceUrl('https://www.chittorgarh.net/images/ipo/jio-platform-logo.png').pathname).toBe('/images/ipo/jio-platform-logo.png');
  expect(validateSourceUrl('https://www.chittorgarh.net/images/ipo/paras-healthcare-logo.jpeg').pathname).toContain('.jpeg');
  expect(() => validateSourceUrl('https://www.chittorgarh.net/images/ipo/logo.svg')).toThrow(/allowlist/);
  expect(() => validateSourceUrl('https://www.chittorgarh.net/images/other/logo.png')).toThrow(/allowlist/);
  expect(() => validateSourceUrl('https://www.chittorgarh.com/images/ipo/logo.png')).toThrow(/allowlist/);
});

test('fetchPublicImage returns verified raster bytes and rejects unsafe responses', async () => {
  const url = 'https://www.chittorgarh.net/images/ipo/example-logo.png';
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const respond = (body: Buffer, contentType: string) => async () => new Response(body, { status: 200, headers: { 'content-type': contentType } });

  const image = await fetchPublicImage(url, respond(png, 'image/png'));
  expect(image.contentType).toBe('image/png');
  expect(image.base64).toBe(png.toString('base64'));

  await expect(fetchPublicImage(url, respond(png, 'text/html'))).rejects.toThrow(/content type/i);
  await expect(fetchPublicImage(url, respond(Buffer.from('<svg onload="x()"/>'), 'image/png'))).rejects.toThrow(/image format/i);
  await expect(fetchPublicImage(url, respond(Buffer.concat([png, Buffer.alloc(200 * 1024)]), 'image/png'))).rejects.toThrow(/byte limit/);
});
