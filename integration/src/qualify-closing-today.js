'use strict';

const MIN_GMP_PERCENT = 15;
const MIN_INVESTORGAIN_RATING = 3;
const MIN_TOTAL_SUBSCRIPTION = 5;
const CATEGORY_LABELS = Object.freeze({ qib: 'QIB (Ex Anchor)', nii: 'NII', retail: 'Retail' });

const finiteOrNull = value => (Number.isFinite(value) ? value : null);

function candidateIndex(issuePath) {
  const match = /^\$\.openIpos\[(\d+)\]/.exec(String(issuePath));
  return match ? Number(match[1]) : null;
}

function categoryTimes(categories, label) {
  const entry = categories.find(category => category.category === label);
  return entry ? finiteOrNull(entry.subscriptionTimes) : null;
}

// Mirrors the scraper's rule for "OFS only": only the source's explicit sale type implies the zero.
function offerForSaleOf(issue) {
  const reported = finiteOrNull(issue.offerForSaleInrCrore);
  if (reported !== null) return { value: reported, basis: null };
  if (String(issue.saleType ?? '').trim().toLowerCase() === 'fresh capital only') {
    return { value: 0, basis: 'derived_from_explicit_fresh_only_sale_type' };
  }
  return { value: null, basis: null };
}

function toDisplayRecord(ipo, usesRating) {
  const issue = ipo.issue ?? {};
  const gmp = ipo.gmp ?? {};
  const subscription = ipo.subscription ?? {};
  const categories = Array.isArray(subscription.categories) ? subscription.categories : [];
  const issuePrice = finiteOrNull(issue.issuePriceInr);
  const offerForSale = offerForSaleOf(issue);
  return {
    issueId: ipo.issueId,
    name: ipo.name,
    detailUrl: ipo.detailUrl,
    logoUrl: typeof ipo.company?.logoUrl === 'string' ? ipo.company.logoUrl : null,
    issueDates: { ...ipo.issueDates },
    // Never call the band high a cutoff: it is labelled as what it is.
    price: issuePrice ?? finiteOrNull(issue.priceBand?.high),
    priceLabel: issuePrice !== null ? 'Issue Price' : 'Upper Price Band',
    priceBand: { low: finiteOrNull(issue.priceBand?.low), high: finiteOrNull(issue.priceBand?.high) },
    lotSizeShares: finiteOrNull(issue.lotSizeShares),
    oneLotAmountInr: finiteOrNull(issue.oneLotAmountInr),
    faceValueInr: finiteOrNull(issue.faceValueInr),
    saleType: issue.saleType ?? null,
    issueType: issue.issueType ?? null,
    listingAt: issue.listingAt ?? null,
    totalIssueShares: finiteOrNull(issue.totalIssueShares),
    totalIssueSizeInrCrore: finiteOrNull(issue.totalIssueSizeInrCrore),
    freshIssueInrCrore: finiteOrNull(issue.freshIssueInrCrore),
    offerForSaleInrCrore: offerForSale.value,
    offerForSaleBasis: offerForSale.basis,
    preIssueShares: finiteOrNull(issue.preIssueShares),
    postIssueShares: finiteOrNull(issue.postIssueShares),
    ...(usesRating ? { investorGainRating: ipo.investorGainRating } : { gmp: {
      amountInr: finiteOrNull(gmp.amountInr),
      percent: finiteOrNull(gmp.percent),
      asOf: gmp.asOf ?? null,
      asOfText: gmp.asOfText ?? null,
      estimatedListingPriceInr: finiteOrNull(gmp.estimatedListingPriceInr),
      estimatedProfitInr: finiteOrNull(gmp.estimatedProfitInr),
      unofficial: true,
    } }),
    subscription: {
      totalTimes: finiteOrNull(subscription.totalTimes),
      asOf: subscription.asOf ?? null,
      asOfText: subscription.asOfText ?? null,
      qib: categoryTimes(categories, CATEGORY_LABELS.qib),
      nii: categoryTimes(categories, CATEGORY_LABELS.nii),
      retail: categoryTimes(categories, CATEGORY_LABELS.retail),
      categories: categories.map(category => ({ label: category.category, times: finiteOrNull(category.subscriptionTimes) })),
    },
  };
}

function qualifies(record, usesRating) {
  if (!(record.subscription.totalTimes > MIN_TOTAL_SUBSCRIPTION)) return false;
  return usesRating
    ? Number.isInteger(record.investorGainRating) && record.investorGainRating >= MIN_INVESTORGAIN_RATING
    : record.gmp.percent > MIN_GMP_PERCENT;
}

function compareRank(a, b, usesRating) {
  const scoreDifference = usesRating ? b.investorGainRating - a.investorGainRating : b.gmp.percent - a.gmp.percent;
  if (scoreDifference) return scoreDifference;
  if (a.subscription.totalTimes !== b.subscription.totalTimes) return b.subscription.totalTimes - a.subscription.totalTimes;
  // Plain string comparison keeps leading zeros significant ("0123" < "123").
  if (a.issueId === b.issueId) return 0;
  return a.issueId < b.issueId ? -1 : 1;
}

function qualifyClosingToday(snapshot, adapterResult, reportDate) {
  const base = { reportDate, capturedAtIst: snapshot?.capturedAtIst ?? null };
  if (adapterResult?.status === 'invalid') return { ...base, status: 'invalid', issues: adapterResult.issues };
  if (adapterResult?.status !== 'ready' && adapterResult?.status !== 'indeterminate') {
    return { ...base, status: 'invalid', issues: [{ code: 'unknown_adapter_status', path: '$', message: 'Adapter returned an unknown status.' }] };
  }

  const openIpos = snapshot.openIpos;
  const closesToday = index => openIpos[index]?.issueDates?.close === reportDate;
  if (adapterResult.status === 'indeterminate') {
    const blocking = adapterResult.issues.filter(issue => {
      const index = candidateIndex(issue.path);
      return index === null || closesToday(index);
    });
    if (blocking.length > 0) return { ...base, status: 'indeterminate', issues: blocking };
  }

  const usesRating = snapshot.schemaVersion === '1.1';
  const candidates = openIpos.filter((ipo, index) => closesToday(index)).map(ipo => toDisplayRecord(ipo, usesRating));
  const result = { ...base, openCount: openIpos.length, candidateCount: candidates.length, candidates, issues: [] };
  if (candidates.length === 0) return { ...result, status: 'empty-but-complete', qualified: [] };
  const qualified = candidates.filter(record => qualifies(record, usesRating)).sort((a, b) => compareRank(a, b, usesRating));
  return { ...result, status: 'qualification-ready', qualified };
}

module.exports = { qualifyClosingToday, MIN_GMP_PERCENT, MIN_TOTAL_SUBSCRIPTION };
