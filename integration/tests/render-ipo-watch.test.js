'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { caption, imageFilename, renderPages } = require('../src/render-ipo-watch');

function ipo(name, overrides = {}) {
  return {
    issueId: name,
    name,
    issueDates: { open: '2026-10-21', close: '2026-10-23', listing: '2026-10-28' },
    price: 100,
    priceLabel: 'Upper Price Band',
    priceBand: { low: 90, high: 100 },
    lotSizeShares: 150,
    oneLotAmountInr: 15000,
    totalIssueSizeInrCrore: 100,
    freshIssueInrCrore: null,
    offerForSaleInrCrore: 40,
    gmp: { amountInr: 25, percent: 25, asOf: '2026-10-23T11:30:00+05:30' },
    subscription: { totalTimes: 10, qib: null, nii: 4, retail: 6, categories: [] },
    ...overrides,
  };
}

const report = qualified => ({ reportDate: '2026-10-23', qualified, version: 1 });

test('builds the owner filename with ordinal day, page and version suffixes', () => {
  assert.equal(imageFilename('2026-09-28', 1, 1), 'IPO Watch_Gowtham_28th_Sep_2026.png');
  assert.equal(imageFilename('2026-10-23', 1, 1), 'IPO Watch_Gowtham_23rd_Oct_2026.png');
  assert.equal(imageFilename('2026-10-11', 2, 2), 'IPO Watch_Gowtham_11th_Oct_2026_p2_v2.png');
  assert.equal(imageFilename('2026-10-01', 1, 1), 'IPO Watch_Gowtham_1st_Oct_2026.png');
});

test('renders one page per three cards, balanced, with ranks continuing across pages', () => {
  const pages = renderPages(report(['A', 'B', 'C', 'D'].map(name => ipo(name))));
  assert.equal(pages.length, 2);
  assert.match(pages[1].html, /PRIORITY 3/);
  assert.match(pages[1].html, /Page 2\/2/);
  assert.match(pages[1].html, /TOTAL CAPITAL FOR 1 LOT EACH/);
  assert.doesNotMatch(pages[0].html, /TOTAL CAPITAL/);
});

test('shows unavailable values as N/A, never zero, and never labels a cutoff price', () => {
  const [page] = renderPages(report([ipo('A'), ipo('B')]));
  assert.match(page.html, /Fresh Issue:<\/span> <span class="na">N\/A<\/span>/);
  assert.match(page.html, /QIB<\/div><div class="val qib"><span class="na">N\/A/);
  assert.doesNotMatch(page.html, /cutoff/i);
  assert.match(page.html, /Upper Price Band/);
});

test('single IPO uses the detailed layout and escapes source text', () => {
  const pages = renderPages(report([ipo('<b>Jio</b> & Co')]));
  assert.equal(pages.length, 1);
  assert.match(pages[0].html, /page single/);
  assert.match(pages[0].html, /&lt;b&gt;Jio&lt;\/b&gt; &amp; Co/);
  assert.match(caption(report([ipo('Jio')])), /#1 Jio/);
});

test('single layout shows only Total Issue Size, Fresh Issue and OFS as issue facts', () => {
  const [page] = renderPages(report([ipo('Jio', { offerForSaleInrCrore: 0 })]));
  for (const label of ['Total Issue Size', 'Fresh Issue', 'OFS']) assert.match(page.html, new RegExp(label));
  for (const label of ['Face Value', 'Sale Type', 'Issue Type', 'Listing At', 'Issue Shares', 'Shareholding']) assert.doesNotMatch(page.html, new RegExp(label));
  assert.match(page.html, /OFS<\/div><div class="val">₹ 0\.00 Cr/);
});

test('omits GMP and its estimates on both layouts, including when re-rendering older reports', () => {
  const legacy = ipo('A', {
    gmp: { amountInr: 25, percent: 25, estimatedListingPriceInr: 125, estimatedProfitInr: 3750 },
  });
  const withoutGmp = ipo('B', { gmp: undefined, investorGainRating: 3 });
  for (const items of [[legacy], [withoutGmp], [legacy, withoutGmp]]) {
    const [page] = renderPages(report(items));
    const visibleCopy = page.html.replace(/<[^>]*>/g, '');
    assert.doesNotMatch(visibleCopy, /\bGMP\b|Estimated Listing Price|Estimated Profit per Lot/i);
    assert.match(page.html, /Total Subscription/);
    assert.match(visibleCopy, /Gowthamora's view/);
    assert.match(visibleCopy, /Chittorgarh\s*IPO details and subscriptions/);
    assert.match(visibleCopy, /InvestorGain\s*IPO screening ratings/);
  }
});

test('shows the InvestorGain flame rating below each rated IPO name', () => {
  const rated = ipo('Carlsberg India IPO', { investorGainRating: 3 });
  const older = ipo('Older issue');
  for (const items of [[rated], [rated, older]]) {
    const [page] = renderPages(report(items));
    assert.match(page.html, /Carlsberg India IPO<\/div>(?:<\/div>)?\s*<div class="badges"><div class="rating" role="img" aria-label="InvestorGain rating: 3 out of 5 flames">/);
    assert.equal((page.html.match(/class="flame filled"/g) ?? []).length, 3);
    assert.equal((page.html.match(/class="flame empty"/g) ?? []).length, 2);
  }
  assert.doesNotMatch(renderPages(report([older]))[0].html, /class="flame (?:filled|empty)"/);
});

test('renders the embedded logo when present and initials otherwise', () => {
  const uri = 'data:image/png;base64,AAAA';
  const [withLogo] = renderPages(report([ipo('Jio Platforms Ltd.', { logoDataUri: uri }), ipo('Other Gears Ltd.')]));
  assert.match(withLogo.html, /<img class="logo-img" src="data:image\/png;base64,AAAA"/);
  assert.match(withLogo.html, /<div class="logo">OG<\/div>/);
  const [single] = renderPages(report([ipo('Jio Platforms Ltd.', { logoDataUri: uri })]));
  assert.match(single.html, /<img class="logo-img"/);
  assert.doesNotMatch(renderPages(report([ipo('X', { logoDataUri: 'javascript:alert(1)' }), ipo('Y')]))[0].html, /javascript:/);
});

test('shows the rule score beside the rating, and none for reports without one', () => {
  const [page] = renderPages(report([ipo('A', { investorGainRating: 3, score: { passed: 4, total: 5 } }), ipo('B')]));
  assert.match(page.html, /3\/5<\/span><\/div>\s*<\/div><div class="rating score"><div class="rating-label">Rule score<\/div><div class="score-value">4\/5/);
  assert.equal((page.html.match(/class="score-value"/g) ?? []).length, 1);
});
