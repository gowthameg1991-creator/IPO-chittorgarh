'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { adaptScraperV1 } = require('../src/scraper-v1-adapter');
const { qualifyClosingToday } = require('../src/qualify-closing-today');

const REPORT_DATE = '2026-10-23';
const READY = { status: 'ready', data: {} };
const liveFixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'scraper-v1-live-2026-10-23.json'), 'utf8');

function ipo({ issueId, close = REPORT_DATE, gmpPercent = 20, totalTimes = 10, issuePriceInr = null, categories = [], saleType = 'Fresh Capital-cum-Offer for Sale', offerForSaleInrCrore = 40, logoUrl }) {
  return {
    name: `IPO ${issueId}`,
    issueId,
    detailUrl: `https://www.chittorgarh.com/ipo/x/${issueId}/`,
    status: 'open',
    issueDates: { open: '2026-10-21', close, listing: '2026-10-28' },
    issue: {
      priceBand: { low: 90, high: 100, currency: 'INR', raw: '₹90 to ₹100' },
      issuePriceInr,
      faceValueInr: 10,
      lotSizeShares: 150,
      oneLotAmountInr: 15000,
      totalIssueShares: 1000000,
      totalIssueSizeInrCrore: 100,
      freshIssueInrCrore: 60,
      offerForSaleInrCrore,
      saleType,
      issueType: 'Bookbuilding IPO',
      listingAt: 'BSE, NSE',
      preIssueShares: 5000000,
      postIssueShares: 5600000,
    },
    gmp: {
      amountInr: 25,
      percent: gmpPercent,
      asOfText: '23-Oct 11:30',
      estimatedListingPriceInr: 120,
      estimatedProfitInr: 3000,
      unofficial: true,
    },
    subscription: { totalTimes, asOfText: 'October 23, 2026 11:00:00 AM', categories },
    company: logoUrl === undefined ? {} : { logoUrl },
    sources: [],
  };
}

function snapshot(openIpos) {
  return { schemaVersion: '1.0', capturedAtIst: '2026-10-23T12:00:05+05:30', openIpos };
}

test('applies strict thresholds: equality never qualifies', () => {
  const result = qualifyClosingToday(snapshot([
    ipo({ issueId: '1', gmpPercent: 15, totalTimes: 10 }),
    ipo({ issueId: '2', gmpPercent: 20, totalTimes: 5 }),
    ipo({ issueId: '3', gmpPercent: 15.01, totalTimes: 5.01 }),
  ]), READY, REPORT_DATE);
  assert.equal(result.status, 'qualification-ready');
  assert.equal(result.candidateCount, 3);
  assert.deepEqual(result.qualified.map(item => item.issueId), ['3']);
});

test('uses 3+ InvestorGain rating with the existing subscription threshold for new captures', () => {
  const legacy = JSON.parse(liveFixture);
  const [candidate] = legacy.openIpos.filter(item => item.issueDates.close === REPORT_DATE);
  const source = {
    kind: 'investorgain-rating',
    url: 'https://www.investorgain.com/report/ipo-gmp-live/331/',
    retrievedAt: legacy.sources[0].retrievedAt,
  };
  const makeCandidate = (issueId, rating, totalTimes) => {
    const { gmp, ...base } = candidate;
    return {
      ...base,
      issueId,
      investorGainRating: rating,
      sources: base.sources.filter(item => item.kind !== 'unofficial-gmp'),
      subscription: { ...base.subscription, totalTimes },
    };
  };
  const data = {
    ...legacy,
    schemaVersion: '1.1',
    sources: [...legacy.sources, source],
    openIpos: [makeCandidate('1', 2, 20), makeCandidate('2', 3, 5.01), makeCandidate('3', 5, 5), makeCandidate('4', 4, 6)],
  };
  const qualify = () => qualifyClosingToday(data, adaptScraperV1(JSON.stringify(data)), REPORT_DATE);
  const result = qualify();
  assert.equal(result.status, 'qualification-ready');
  assert.deepEqual(result.qualified.map(item => item.issueId), ['4', '2']);
  assert.equal(Object.hasOwn(result.qualified[0], 'gmp'), false);
  data.openIpos[0].investorGainRating = null;
  assert.equal(qualify().status, 'indeterminate');
  data.openIpos[0].investorGainRating = 0;
  assert.equal(qualify().status, 'qualification-ready');
  data.sources.pop();
  assert.equal(qualify().status, 'indeterminate');
});

test('only IPOs closing on the report date are candidates', () => {
  const result = qualifyClosingToday(snapshot([
    ipo({ issueId: '1', close: '2026-10-24' }),
    ipo({ issueId: '2' }),
  ]), READY, REPORT_DATE);
  assert.equal(result.openCount, 2);
  assert.equal(result.candidateCount, 1);
  assert.deepEqual(result.qualified.map(item => item.issueId), ['2']);
});

test('ranks by GMP percent, then subscription, then issue ID as a string', () => {
  const result = qualifyClosingToday(snapshot([
    ipo({ issueId: '123', gmpPercent: 30, totalTimes: 10 }),
    ipo({ issueId: '0123', gmpPercent: 30, totalTimes: 10 }),
    ipo({ issueId: '9', gmpPercent: 30, totalTimes: 12 }),
    ipo({ issueId: '1', gmpPercent: 40, totalTimes: 6 }),
  ]), READY, REPORT_DATE);
  assert.deepEqual(result.qualified.map(item => item.issueId), ['1', '9', '0123', '123']);
});

test('no IPO closing today is empty-but-complete', () => {
  const result = qualifyClosingToday(snapshot([ipo({ issueId: '1', close: '2026-10-27' })]), READY, REPORT_DATE);
  assert.equal(result.status, 'empty-but-complete');
  assert.deepEqual(result.qualified, []);
});

test('candidates with no qualifier stay qualification-ready with an empty list and keep candidate values', () => {
  const result = qualifyClosingToday(snapshot([ipo({ issueId: '1', gmpPercent: 3 })]), READY, REPORT_DATE);
  assert.equal(result.status, 'qualification-ready');
  assert.deepEqual(result.qualified, []);
  assert.equal(result.candidates[0].gmp.percent, 3);
});

test('invalid adapter result is passed through without data', () => {
  const issues = [{ code: 'duplicate_issue_id', path: '$.openIpos[1].issueId', message: 'dup' }];
  const result = qualifyClosingToday(snapshot([ipo({ issueId: '1' })]), { status: 'invalid', issues }, REPORT_DATE);
  assert.equal(result.status, 'invalid');
  assert.deepEqual(result.issues, issues);
  assert.equal('qualified' in result, false);
});

test('indeterminate issues on a closing-today candidate or the root block the run', () => {
  const data = snapshot([ipo({ issueId: '1' }), ipo({ issueId: '2', close: '2026-10-27' })]);
  for (const issuePath of ['$.openIpos[0].gmp.percent', '$.sources']) {
    const result = qualifyClosingToday(data, { status: 'indeterminate', issues: [{ code: 'x', path: issuePath, message: 'm' }] }, REPORT_DATE);
    assert.equal(result.status, 'indeterminate');
    assert.equal('qualified' in result, false);
  }
});

test('indeterminate issues only on IPOs not closing today are ignored', () => {
  const data = snapshot([ipo({ issueId: '1' }), ipo({ issueId: '2', close: '2026-10-27', gmpPercent: null })]);
  const result = qualifyClosingToday(data, { status: 'indeterminate', issues: [{ code: 'x', path: '$.openIpos[1].gmp.percent', message: 'm' }] }, REPORT_DATE);
  assert.equal(result.status, 'qualification-ready');
  assert.deepEqual(result.qualified.map(item => item.issueId), ['1']);
});

test('never derives GMP percent from the amount', () => {
  const result = qualifyClosingToday(snapshot([ipo({ issueId: '1', gmpPercent: null })]), READY, REPORT_DATE);
  assert.deepEqual(result.qualified, []);
});

test('labels the published issue price, otherwise the upper price band', () => {
  const result = qualifyClosingToday(snapshot([
    ipo({ issueId: '1', issuePriceInr: 98 }),
    ipo({ issueId: '2', gmpPercent: 19 }),
  ]), READY, REPORT_DATE);
  assert.deepEqual(result.qualified.map(item => [item.price, item.priceLabel]), [[98, 'Issue Price'], [100, 'Upper Price Band']]);
});

test('picks QIB, NII and Retail by exact source label and keeps all raw categories', () => {
  const categories = [
    { category: 'QIB (Ex Anchor)', subscriptionTimes: 16.42 },
    { category: 'bNII (> ₹10L)', subscriptionTimes: 12.11 },
    { category: 'NII', subscriptionTimes: 10.56 },
    { category: 'Retail', subscriptionTimes: 2.2 },
  ];
  const [item] = qualifyClosingToday(snapshot([ipo({ issueId: '1', categories })]), READY, REPORT_DATE).qualified;
  assert.deepEqual([item.subscription.qib, item.subscription.nii, item.subscription.retail], [16.42, 10.56, 2.2]);
  assert.equal(item.subscription.categories.length, 4);

  const [missing] = qualifyClosingToday(snapshot([ipo({ issueId: '1' })]), READY, REPORT_DATE).qualified;
  assert.deepEqual([missing.subscription.qib, missing.subscription.nii, missing.subscription.retail], [null, null, null]);
});

test('live 23 Oct 2026 snapshot passes the adapter and qualifies Jio Platforms only', () => {
  const adapted = adaptScraperV1(liveFixture);
  assert.equal(adapted.status, 'ready');
  const result = qualifyClosingToday(JSON.parse(liveFixture), adapted, REPORT_DATE);
  assert.equal(result.status, 'qualification-ready');
  assert.deepEqual(result.qualified.map(item => item.issueId), ['3152']);
});

test('OFS is 0 only when the source sale type says Fresh capital only', () => {
  const run = options => qualifyClosingToday(snapshot([ipo({ issueId: '1', offerForSaleInrCrore: null, ...options })]), READY, REPORT_DATE).qualified[0];
  const freshOnly = run({ saleType: ' Fresh capital only ' });
  assert.equal(freshOnly.offerForSaleInrCrore, 0);
  assert.equal(freshOnly.offerForSaleBasis, 'derived_from_explicit_fresh_only_sale_type');
  assert.equal(run({ saleType: 'Fresh Capital-cum-Offer for Sale' }).offerForSaleInrCrore, null);
  assert.equal(run({ saleType: null }).offerForSaleInrCrore, null);
  const reported = qualifyClosingToday(snapshot([ipo({ issueId: '1', saleType: 'Fresh capital only', offerForSaleInrCrore: 12 })]), READY, REPORT_DATE).qualified[0];
  assert.equal(reported.offerForSaleInrCrore, 12);
  assert.equal(reported.offerForSaleBasis, null);
});

test('passes the source logo URL through and leaves it null when missing', () => {
  const url = 'https://www.chittorgarh.net/images/ipo/x-logo.png';
  const [withLogo, without] = qualifyClosingToday(snapshot([ipo({ issueId: '1', logoUrl: url }), ipo({ issueId: '2', gmpPercent: 19 })]), READY, REPORT_DATE).qualified;
  assert.equal(withLogo.logoUrl, url);
  assert.equal(without.logoUrl, null);
});

test('rule score uses the latest 31 March KPIs and leaves missing values out of the total', () => {
  const candidate = ipo({ issueId: '1', categories: [{ category: 'QIB (Ex Anchor)', subscriptionTimes: 10 }] });
  candidate.financials = { derivedCagr: [{ metric: 'Total Income', percent: 14.9 }] };
  candidate.kpis = {
    periods: ['Mar 31, 2025', 'Sep 30, 2026', 'Mar 31, 2026'],
    metrics: { ROE: { values: [{ value: 40 }, { value: 40 }, { value: 8 }] }, 'Debt/Equity': { values: [{ value: 3 }, { value: 3 }, { value: 1 }] } },
  };
  candidate.valuation = { 'P/E': { preIpo: { value: 50 }, postIpo: { value: 30 } } };
  const [record] = qualifyClosingToday(snapshot([candidate]), READY, REPORT_DATE).candidates;
  // QIB, D/E, OFS (40 of 100) and post-IPO P/E pass; revenue growth and ROE fail; PAT growth is missing.
  assert.deepEqual(record.score, { passed: 4, total: 6 });
});
