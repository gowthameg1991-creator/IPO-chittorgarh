'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const pathWin32 = path.win32;
const { adaptScraperV1 } = require('./scraper-v1-adapter');

const MANIFEST_VERSION = 'handoff-manifest-v1';
const SNAPSHOT_SCHEMA_VERSION = '1.0';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_RE = /^[a-f0-9]{64}$/i;

function result(status, reason, extra = {}) {
  return { status, reason, ...extra };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidCalendarDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function parseTimestamp(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, offset] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  if (!isValidCalendarDate(year, month, day) || hour > 23 || minute > 59 || second > 59) return null;

  if (offset !== 'Z') {
    const offsetHour = Number(offset.slice(1, 3));
    const offsetMinute = Number(offset.slice(4, 6));
    if (offsetHour > 23 || offsetMinute > 59) return null;
  }

  const millis = Date.parse(value);
  return Number.isFinite(millis) ? millis : null;
}

function safeRelativeSnapshotPath(value, trustedBasePath) {
  if (typeof value !== 'string' || value.trim() === '' || typeof trustedBasePath !== 'string' || trustedBasePath.trim() === '') return false;
  if (value.includes('\0') || value.startsWith('\\') || value.startsWith('//')) return false;
  if (path.isAbsolute(trustedBasePath) === false && pathWin32.isAbsolute(trustedBasePath) === false) return false;
  if (path.isAbsolute(value) || pathWin32.isAbsolute(value) || /^[a-z]:/i.test(value)) return false;
  // Reject both slash styles as separators and reject traversal before normalization.
  const segments = value.replace(/\\/g, '/').split('/');
  if (!segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..') || !value.toLowerCase().endsWith('.json')) return false;
  const windowsBase = pathWin32.isAbsolute(trustedBasePath);
  const base = windowsBase ? pathWin32.normalize(trustedBasePath) : path.resolve(trustedBasePath);
  const relative = segments.join(windowsBase ? '\\' : path.sep);
  const target = windowsBase ? pathWin32.resolve(base, relative) : path.resolve(base, relative);
  const rel = windowsBase ? pathWin32.relative(base, target) : path.relative(base, target);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${windowsBase ? '\\' : path.sep}`) && !(windowsBase ? pathWin32.isAbsolute(rel) : path.isAbsolute(rel));
}

function validateHandoff({ manifest, snapshotText, knownRunIds, trustedBasePath } = {}) {
  if (!isRecord(manifest)) return result('invalid', 'Manifest must be a JSON object.');
  if (manifest.manifestVersion !== MANIFEST_VERSION) {
    return result('invalid', 'Unsupported or missing manifestVersion.');
  }
  if (typeof manifest.runId !== 'string' || !UUID_RE.test(manifest.runId)) {
    return result('invalid', 'runId must be a valid UUID.');
  }
  if (knownRunIds !== undefined && !Array.isArray(knownRunIds)) {
    return result('invalid', 'knownRunIds must be an array when supplied.');
  }
  if (Array.isArray(knownRunIds) && knownRunIds.some((id) => typeof id !== 'string')) {
    return result('invalid', 'knownRunIds may contain only strings.');
  }
  if (Array.isArray(knownRunIds) && knownRunIds.some((id) => id.toLowerCase() === manifest.runId.toLowerCase())) {
    return result('invalid', 'runId already exists in the caller-supplied knownRunIds set.');
  }
  if (!['success', 'failure'].includes(manifest.outcome)) {
    return result('invalid', 'outcome must be success or failure.');
  }
  if (!safeRelativeSnapshotPath(manifest.snapshotPath, trustedBasePath)) {
    return result('invalid', 'snapshotPath must be a safe relative .json path contained by an absolute caller-supplied trustedBasePath.');
  }
  if (!SHA256_RE.test(manifest.snapshotSha256 || '')) {
    return result('invalid', 'snapshotSha256 must be a 64-character SHA-256 hex digest.');
  }

  const started = parseTimestamp(manifest.captureStartedAt);
  const completed = parseTimestamp(manifest.captureCompletedAt);
  if (started === null || completed === null) {
    return result('invalid', 'Capture timestamps must be valid ISO-like timestamps.');
  }
  if (completed < started) return result('invalid', 'captureCompletedAt precedes captureStartedAt.');

  if (manifest.outcome === 'failure') {
    return result('indeterminate', 'The producer reported failure; an older snapshot must not be treated as this run.');
  }

  const evidence = manifest.completenessEvidence;
  if (!isRecord(evidence)) {
    return result('indeterminate', 'Structured completenessEvidence is missing.');
  }
  if (evidence.evidenceVersion !== 'producer-completeness-v1') {
    return result('indeterminate', 'Supported structured producer completeness evidence is missing.');
  }
  const pagination = evidence.pagination;
  if (!isRecord(pagination)) {
    return result('indeterminate', 'Pagination completeness evidence is missing.');
  }
  const integerFields = ['totalRecords', 'totalPages', 'pagesFetched', 'rowsRead'];
  if (integerFields.some((key) => !Number.isSafeInteger(pagination[key]) || pagination[key] < 0)
      || pagination.totalPages < 1 || pagination.pagesFetched < 1) {
    return result('invalid', 'Pagination counts must be non-negative safe integers and page counts must be positive.');
  }
  if (pagination.pagesFetched > pagination.totalPages) {
    return result('invalid', 'pagesFetched exceeds totalPages.');
  }
  if (pagination.rowsRead > pagination.totalRecords) {
    return result('invalid', 'rowsRead exceeds totalRecords.');
  }
  if (pagination.pagesFetched < pagination.totalPages || pagination.rowsRead < pagination.totalRecords) {
    return result('indeterminate', 'Pagination evidence does not demonstrate that all reported pages and rows were read.');
  }
  if (pagination.pageMetadataConsistent !== true) {
    return result('indeterminate', 'Producer has not established consistent pagination metadata across pages.');
  }
  if (!Number.isSafeInteger(evidence.openMainboardCandidateCount) || evidence.openMainboardCandidateCount < 0) {
    return result('invalid', 'openMainboardCandidateCount must be a non-negative safe integer.');
  }
  if (evidence.openMainboardCandidateCount > pagination.rowsRead) {
    return result('invalid', 'Open Mainboard candidate count exceeds the number of rows read.');
  }
  if (typeof evidence.producerCompletionConfirmed !== 'boolean') {
    return result('indeterminate', 'Explicit producer completion evidence is missing.');
  }
  if (evidence.producerCompletionConfirmed !== true) {
    return result('indeterminate', 'Producer completion was not confirmed.');
  }
  if (typeof snapshotText !== 'string') {
    return result('indeterminate', 'Snapshot bytes were not supplied for run/hash validation.');
  }

  const actualHash = crypto.createHash('sha256').update(snapshotText, 'utf8').digest('hex');
  if (actualHash.toLowerCase() !== manifest.snapshotSha256.toLowerCase()) {
    return result('invalid', 'Snapshot SHA-256 does not match the manifest.');
  }

  let snapshot;
  try {
    snapshot = JSON.parse(snapshotText);
  } catch {
    return result('invalid', 'Snapshot is not valid JSON.');
  }
  if (!isRecord(snapshot)) return result('invalid', 'Snapshot must be a JSON object.');
  if (snapshot.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
    return result('invalid', 'Snapshot schemaVersion must be 1.0.');
  }
  if (!Array.isArray(snapshot.openIpos)) return result('invalid', 'Snapshot openIpos must be an array.');
  if (snapshot.openIpos.length !== evidence.openMainboardCandidateCount) {
    return result('invalid', 'Snapshot openIpos length conflicts with producer candidate-count evidence.');
  }
  if (snapshot.openIpos.some((ipo) => !isRecord(ipo) || typeof ipo.issueId !== 'string' || ipo.issueId.length === 0)) {
    return result('invalid', 'Every openIpos entry must be an object with a non-empty string issueId.');
  }
  const ids = snapshot.openIpos.map((ipo) => ipo.issueId);
  if (new Set(ids).size !== ids.length) return result('invalid', 'Snapshot contains duplicate issueId values.');

  const capturedAt = parseTimestamp(snapshot.capturedAt);
  if (capturedAt === null) return result('invalid', 'Snapshot capturedAt must be an RFC 3339 timestamp with an explicit offset.');
  if (capturedAt < started || capturedAt > completed) {
    return result('invalid', 'Snapshot capturedAt must fall within the manifest capture interval.');
  }

  const adapted = adaptScraperV1(snapshotText);
  if (adapted.status !== 'ready') {
    const status = adapted.status === 'invalid' ? 'invalid' : 'indeterminate';
    return result(status, `Stage 1 adapter validation returned ${status}; snapshot data is withheld.`, {
      issues: adapted.issues.map(({ code, path: issuePath, message }) => ({ code, path: issuePath, message })),
    });
  }

  return result('ready', 'Manifest, completeness evidence, snapshot hash, capture window, and Stage 1 adapter validation are internally consistent; producer claims are not authenticated.', {
    runId: manifest.runId,
    snapshotPath: manifest.snapshotPath,
    data: adapted.data,
    authenticated: false,
  });
}

module.exports = { validateHandoff, MANIFEST_VERSION, SNAPSHOT_SCHEMA_VERSION };
