'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { validateHandoff } = require('../src/scraper-v1-handoff-validator');

const fixtureDir = path.join(__dirname, 'fixtures');
function readFixture(name) { return JSON.parse(fs.readFileSync(path.join(fixtureDir, name), 'utf8')); }
function sha(text) { return crypto.createHash('sha256').update(text, 'utf8').digest('hex'); }
function prepare(name = 'handoff-success.json') {
  const f = readFixture(name);
  const snapshotText = JSON.stringify(f.snapshot);
  f.manifest.snapshotSha256 = sha(snapshotText);
  return { manifest: f.manifest, snapshotText, trustedBasePath: '/trusted/ipo-handoff' };
}
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function assertNonReadyResultDoesNotExposeSnapshot(result, snapshotText) {
  assert.notEqual(result.status, 'ready');
  for (const key of ['snapshot', 'snapshotText', 'rawSnapshot', 'data', 'ipos', 'candidates', 'openIpos']) {
    assert.equal(Object.hasOwn(result, key), false, `unexpected ${key} property`);
  }
  const snapshot = JSON.parse(snapshotText);
  const serializedResult = JSON.stringify(result);
  assert.equal(serializedResult.includes(snapshotText), false);
  for (const ipo of snapshot.openIpos) {
    assert.equal(serializedResult.includes(ipo.name), false);
    assert.equal(serializedResult.includes(ipo.issueId), false);
  }
}

// 1. Successful non-empty run.
test('ready for internally consistent non-empty success fixture', () => {
  const input = prepare();
  const out = validateHandoff(input);
  assert.equal(out.status, 'ready');
  assert.equal(out.authenticated, false);
  assert.deepEqual(out.data.ipos.map((x) => x.identity.sourceIssueId), ['00123', '00456']);
});

// 2. A complete, valid empty result is ready, not an automatic failure.
test('ready for a complete empty snapshot', () => {
  const input = prepare();
  const snapshot = JSON.parse(input.snapshotText);
  snapshot.openIpos = [];
  input.snapshotText = JSON.stringify(snapshot);
  input.manifest.snapshotSha256 = sha(input.snapshotText);
  input.manifest.completenessEvidence.openMainboardCandidateCount = 0;
  const out = validateHandoff(input);
  assert.equal(out.status, 'ready');
  assert.deepEqual(out.data.ipos, []);
});

// 3. Failed newer run must not turn an older snapshot into a ready result.
test('failed run is indeterminate even when an older snapshot is supplied', () => {
  const input = prepare('handoff-failed-run.json');
  const snapshot = JSON.parse(input.snapshotText);
  const oldCapture = Date.parse(snapshot.capturedAt);
  const failedRunStart = Date.parse(input.manifest.captureStartedAt);
  const failedRunCompletion = Date.parse(input.manifest.captureCompletedAt);
  assert.ok(oldCapture < failedRunStart);
  assert.ok(oldCapture < failedRunCompletion);
  const result = validateHandoff(input);
  assert.equal(result.status, 'indeterminate');
  assert.equal(Object.hasOwn(result, 'data'), false);
  assert.equal(Object.hasOwn(result, 'snapshot'), false);
});

// 4. Missing manifest.
test('missing manifest is invalid', () => {
  assert.equal(validateHandoff({ snapshotText: '{}' }).status, 'invalid');
});

// 5. Missing snapshot bytes.
test('missing snapshot is indeterminate', () => {
  const input = prepare();
  assert.equal(validateHandoff({ manifest: input.manifest, trustedBasePath: input.trustedBasePath }).status, 'indeterminate');
});

// 6. Wrong snapshot bytes (hash mismatch).
test('different snapshot bytes cannot be accepted for the manifest', () => {
  const input = prepare();
  assert.equal(validateHandoff({ ...input, snapshotText: '{"schemaVersion":"1.0","openIpos":[]}' }).status, 'invalid');
});

// 7. Explicit hash mismatch.
test('hash mismatch is invalid', () => {
  const input = prepare();
  input.manifest.snapshotSha256 = '0'.repeat(64);
  assert.equal(validateHandoff(input).status, 'invalid');
});

// 8. Unsupported manifest version.
test('unsupported manifest version is invalid', () => {
  const input = prepare();
  input.manifest.manifestVersion = 'handoff-manifest-v99';
  assert.equal(validateHandoff(input).status, 'invalid');
});

// 9. Unsupported snapshot schema version.
test('unsupported snapshot schema is invalid', () => {
  const input = prepare();
  const snapshot = JSON.parse(input.snapshotText);
  snapshot.schemaVersion = '2.0';
  input.snapshotText = JSON.stringify(snapshot);
  input.manifest.snapshotSha256 = sha(input.snapshotText);
  assert.equal(validateHandoff(input).status, 'invalid');
});

// 10. Malformed manifest shape / digest.
test('malformed manifest digest is invalid', () => {
  const input = prepare();
  input.manifest.snapshotSha256 = 'not-a-digest';
  assert.equal(validateHandoff(input).status, 'invalid');
});

// 11. Missing or insufficient completeness evidence.
test('missing completeness evidence remains indeterminate', () => {
  const input = prepare();
  delete input.manifest.completenessEvidence;
  assert.equal(validateHandoff(input).status, 'indeterminate');
});
test('incomplete page and row evidence remains indeterminate', () => {
  const input = prepare();
  input.manifest.completenessEvidence.pagination.pagesFetched = 2;
  input.manifest.completenessEvidence.pagination.rowsRead = 80;
  assert.equal(validateHandoff(input).status, 'indeterminate');
});

// 12. Contradictory evidence is not ready.
test('contradictory page counts are rejected', () => {
  const input = prepare();
  input.manifest.completenessEvidence.pagination.pagesFetched = 4;
  assert.equal(validateHandoff(input).status, 'invalid');
});

test('rowsRead exceeding totalRecords is an invalid completeness contradiction', () => {
  const input = prepare();
  input.manifest.completenessEvidence.pagination.rowsRead = 105;
  assert.equal(input.manifest.completenessEvidence.pagination.rowsRead > input.manifest.completenessEvidence.pagination.totalRecords, true);
  assert.equal(validateHandoff(input).status, 'invalid');
});

// 13. Traversal path.
test('relative traversal, absolute POSIX/Windows, UNC, and backslash traversal paths are invalid', () => {
  for (const badPath of ['../snapshots/old.json', '/tmp/old.json', 'C:\\IPO\\data\\..\\secret.json', 'C:\\temp\\snap.json', '\\\\server\\share\\snap.json', 'snapshots\\..\\secret.json']) {
    const input = prepare();
    input.manifest.snapshotPath = badPath;
    assert.equal(validateHandoff(input).status, 'invalid', badPath);
  }
});

test('trusted base must be absolute', () => {
  const input = prepare();
  input.trustedBasePath = 'relative/base';
  assert.equal(validateHandoff(input).status, 'invalid');
});

test('indeterminate results do not expose raw snapshot content or normalized candidate data', () => {
  const input = prepare('handoff-failed-run.json');
  const result = validateHandoff(input);
  assertNonReadyResultDoesNotExposeSnapshot(result, input.snapshotText);
  assert.equal(result.status, 'indeterminate');
});

test('invalid results do not expose raw snapshot content or normalized candidate data', () => {
  const input = prepare();
  input.manifest.snapshotSha256 = '0'.repeat(64);
  const result = validateHandoff(input);
  assertNonReadyResultDoesNotExposeSnapshot(result, input.snapshotText);
  assert.equal(result.status, 'invalid');
});

test('incomplete success evidence remains indeterminate', () => {
  for (const mutate of [
    (e) => { e.producerCompletionConfirmed = false; },
    (e) => { e.pagination.pageMetadataConsistent = false; },
    (e) => { e.pagination.pagesFetched = 2; },
    (e) => { e.pagination.rowsRead = 80; },
  ]) {
    const input = prepare();
    mutate(input.manifest.completenessEvidence);
    const out = validateHandoff(input);
    assert.equal(out.status, 'indeterminate');
    assert.equal(Object.hasOwn(out, 'snapshot'), false);
    assert.equal(Object.hasOwn(out, 'data'), false);
  }
});

test('timestamps require explicit RFC 3339 offsets', () => {
  for (const value of ['2026-10-18T06:00:00', 'yesterday-ish']) {
    const input = prepare();
    input.manifest.captureStartedAt = value;
    assert.equal(validateHandoff(input).status, 'invalid');
  }
});

test('timestamps reject impossible calendar dates and invalid time or offset values', () => {
  for (const value of [
    '2026-02-30T06:00:00.000Z',
    '2026-10-18T25:00:00.000Z',
    '2026-10-18T06:60:00.000Z',
    '2026-10-18T06:00:00+24:00',
    '2026-10-18T06:00:00+05:60',
  ]) {
    const input = prepare();
    input.manifest.captureStartedAt = value;
    assert.equal(validateHandoff(input).status, 'invalid', value);
  }
});

test('snapshot capture must fall within the manifest interval', () => {
  const input = prepare();
  const snap = JSON.parse(input.snapshotText);
  snap.capturedAt = '2026-10-18T06:01:00.000Z';
  input.snapshotText = JSON.stringify(snap);
  input.manifest.snapshotSha256 = sha(input.snapshotText);
  assert.equal(validateHandoff(input).status, 'invalid');
});

// 14. Candidate count mismatch.
test('manifest candidate count must match snapshot rows', () => {
  const input = prepare();
  input.manifest.completenessEvidence.openMainboardCandidateCount = 3;
  assert.equal(validateHandoff(input).status, 'invalid');
});

// 15. Duplicate UUID checking is caller-supplied only.
test('duplicate run UUID is checked only against optional known-ID set', () => {
  const input = prepare();
  assert.equal(validateHandoff(input).status, 'ready');
  assert.equal(validateHandoff({ ...input, knownRunIds: [input.manifest.runId] }).status, 'invalid');
});

test('invalid run UUID is rejected', () => {
  const input = prepare();
  input.manifest.runId = 'not-a-uuid';
  assert.equal(validateHandoff(input).status, 'invalid');
});

// 16. Invalid / reversed timestamps.
test('invalid capture timestamp is rejected', () => {
  const input = prepare();
  input.manifest.captureStartedAt = 'yesterday-ish';
  assert.equal(validateHandoff(input).status, 'invalid');
});
test('completion timestamp before start is rejected', () => {
  const input = prepare();
  input.manifest.captureCompletedAt = '2026-10-17T06:00:00.000Z';
  assert.equal(validateHandoff(input).status, 'invalid');
});

test('duplicate issue IDs within a snapshot are rejected', () => {
  const input = prepare();
  const snapshot = JSON.parse(input.snapshotText);
  snapshot.openIpos[1].issueId = snapshot.openIpos[0].issueId;
  input.snapshotText = JSON.stringify(snapshot);
  input.manifest.snapshotSha256 = sha(input.snapshotText);
  assert.equal(validateHandoff(input).status, 'invalid');
});
