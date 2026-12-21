'use strict';

const RATING_SCHEMA_VERSION = '1.1';
const INVESTORGAIN_RATING_URL = 'https://www.investorgain.com/report/ipo-gmp-live/331/';
const IST_TIME_ZONE = 'Asia/Kolkata';
const IST_OFFSET = '+05:30';
const SOURCE_HOSTS = Object.freeze({
  listing: 'www.chittorgarh.com',
  listingData: 'webnodejs.chittorgarh.com',
  ipoDetail: 'www.chittorgarh.com',
  subscription: 'www.chittorgarh.net',
  gmp: 'www.investorgain.com',
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isValidCalendarDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function parseDate(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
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

  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) ? milliseconds : null;
}

function parseHttpsUrl(value, expectedHost) {
  if (typeof value !== 'string' || value.length === 0) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:'
      || url.username !== ''
      || url.password !== ''
      || url.hostname.toLowerCase() !== expectedHost
    ) return null;
    return url;
  } catch {
    return null;
  }
}

function addIssue(issues, code, path, message) {
  issues.push({ code, path, message });
}

function requireRecord(value, path, issues) {
  if (!isRecord(value)) {
    addIssue(issues, 'invalid_structure', path, 'Expected an object.');
    return false;
  }
  return true;
}

function validateTimestamp(value, path, issues, { optional = false } = {}) {
  if (value === null && optional) return null;
  const milliseconds = parseTimestamp(value);
  if (milliseconds === null) {
    addIssue(issues, 'invalid_timestamp', path, 'Expected an RFC 3339 timestamp with an explicit offset.');
  }
  return milliseconds;
}

function validateSourceUrl(value, host, path, issues, { optional = false } = {}) {
  if (value === null && optional) return null;
  const url = parseHttpsUrl(value, host);
  if (!url) {
    addIssue(issues, 'invalid_source_url', path, `Expected an HTTPS URL on ${host}.`);
  }
  return url;
}

function validateFiniteNumber(value, path, issues, { optional = false, nonNegative = false } = {}) {
  if (value === null && optional) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || (nonNegative && value < 0)) {
    addIssue(
      issues,
      'invalid_number',
      path,
      nonNegative
        ? 'Expected a finite non-negative JSON number or null.'
        : 'Expected a finite JSON number or null.',
    );
    return null;
  }
  return value;
}

function validateUnavailableFields(value, path, issues) {
  if (!Array.isArray(value)) {
    addIssue(issues, 'invalid_structure', path, 'Expected an array.');
    return [];
  }

  const seen = new Set();
  const result = [];
  for (let index = 0; index < value.length; index += 1) {
    const entryPath = `${path}[${index}]`;
    const entry = value[index];
    if (!isRecord(entry)) {
      addIssue(issues, 'invalid_unavailable_field', entryPath, 'Expected an object with field and reason strings.');
      continue;
    }
    if (typeof entry.field !== 'string' || entry.field.trim() === '') {
      addIssue(issues, 'invalid_unavailable_field', `${entryPath}.field`, 'Expected a non-empty field path.');
      continue;
    }
    if (typeof entry.reason !== 'string' || entry.reason.trim() === '') {
      addIssue(issues, 'invalid_unavailable_reason', `${entryPath}.reason`, 'Expected a non-empty reason.');
      continue;
    }
    if (seen.has(entry.field)) {
      addIssue(issues, 'duplicate_unavailable_field', `${entryPath}.field`, 'Unavailable field paths must be unique.');
      continue;
    }
    seen.add(entry.field);
    result.push({ field: entry.field, reason: entry.reason });
  }
  return result;
}

function validateUnavailableReason(value, path, issues) {
  if (value === null) return null;
  if (typeof value !== 'string' || value.trim() === '') {
    addIssue(issues, 'invalid_unavailable_reason', path, 'Expected a non-empty string or null.');
    return null;
  }
  return value;
}

function sourceReason(unavailableFields, acceptedPaths) {
  const entry = unavailableFields.find((item) => acceptedPaths.includes(item.field));
  return entry ? entry.reason : null;
}

function validateRoot(input, issues) {
  if (!requireRecord(input, '$', issues)) return null;

  if (!['1.0', RATING_SCHEMA_VERSION].includes(input.schemaVersion)) {
    addIssue(issues, 'unsupported_schema_version', '$.schemaVersion', 'Expected schemaVersion 1.0 or 1.1.');
  }
  if (typeof input.capturedAt !== 'string') {
    addIssue(issues, 'invalid_capture_metadata', '$.capturedAt', 'Expected a capture timestamp string.');
  }
  if (typeof input.capturedAtIst !== 'string') {
    addIssue(issues, 'invalid_capture_metadata', '$.capturedAtIst', 'Expected an IST capture timestamp string.');
  }
  if (input.timezone !== IST_TIME_ZONE) {
    addIssue(issues, 'invalid_capture_metadata', '$.timezone', `Expected timezone "${IST_TIME_ZONE}".`);
  }
  const capturedAtMs = validateTimestamp(input.capturedAt, '$.capturedAt', issues);
  const capturedAtIstMs = validateTimestamp(input.capturedAtIst, '$.capturedAtIst', issues);
  if (
    typeof input.capturedAtIst === 'string'
    && !input.capturedAtIst.endsWith(IST_OFFSET)
  ) {
    addIssue(issues, 'invalid_capture_metadata', '$.capturedAtIst', 'Expected an explicit +05:30 IST offset.');
  }
  if (
    capturedAtMs !== null
    && capturedAtIstMs !== null
    && Math.floor(capturedAtMs / 1000) !== Math.floor(capturedAtIstMs / 1000)
  ) {
    addIssue(issues, 'inconsistent_capture_metadata', '$.capturedAtIst', 'UTC and IST capture timestamps must identify the same instant to whole-second precision.');
  }
  if (!Array.isArray(input.openIpos)) {
    addIssue(issues, 'invalid_structure', '$.openIpos', 'Expected an array.');
  }
  if (!Array.isArray(input.sources)) {
    addIssue(issues, 'invalid_structure', '$.sources', 'Expected an array.');
  }
  return input;
}

function validateListingSource(sources, openIpoCount, capturedAtMs, issues, indeterminate) {
  const entries = sources.filter((entry) => isRecord(entry) && entry.kind === 'mainboard-listing');
  if (entries.length === 0) {
    addIssue(indeterminate, 'missing_listing_provenance', '$.sources', 'No mainboard-listing source entry is available.');
    return null;
  }
  if (entries.length > 1) {
    addIssue(issues, 'ambiguous_listing_provenance', '$.sources', 'Expected exactly one mainboard-listing source entry.');
    return null;
  }

  const source = entries[0];
  if (hasOwn(source, 'url')) {
    validateSourceUrl(source.url, SOURCE_HOSTS.listing, '$.sources[mainboard-listing].url', issues);
  } else {
    addIssue(indeterminate, 'incomplete_listing_provenance', '$.sources[mainboard-listing].url', 'The listing page URL is missing.');
  }
  if (hasOwn(source, 'dataUrl')) {
    validateSourceUrl(source.dataUrl, SOURCE_HOSTS.listingData, '$.sources[mainboard-listing].dataUrl', issues);
  } else {
    addIssue(indeterminate, 'incomplete_listing_provenance', '$.sources[mainboard-listing].dataUrl', 'The listing data URL is missing.');
  }
  if (!hasOwn(source, 'retrievedAt') || source.retrievedAt === null) {
    addIssue(indeterminate, 'missing_listing_retrieval_time', '$.sources[mainboard-listing].retrievedAt', 'The listing retrieval time is unavailable.');
  } else {
    const retrievedAtMs = validateTimestamp(source.retrievedAt, '$.sources[mainboard-listing].retrievedAt', issues);
    if (retrievedAtMs !== null && retrievedAtMs < capturedAtMs) {
      addIssue(indeterminate, 'listing_retrieval_predates_capture', '$.sources[mainboard-listing].retrievedAt', 'The listing retrieval timestamp predates this snapshot capture.');
    }
  }
  if (!hasOwn(source, 'rowsRead')) {
    addIssue(indeterminate, 'missing_listing_row_count', '$.sources[mainboard-listing].rowsRead', 'The source row count is unavailable.');
  } else if (!Number.isInteger(source.rowsRead) || source.rowsRead < 0) {
    addIssue(issues, 'invalid_listing_row_count', '$.sources[mainboard-listing].rowsRead', 'Expected a non-negative integer.');
  } else if (source.rowsRead < openIpoCount) {
    addIssue(issues, 'inconsistent_listing_row_count', '$.sources[mainboard-listing].rowsRead', 'The source row count cannot be smaller than the open IPO count.');
  }
  return source;
}

function validateCandidateSources(candidate, path, capturedAtMs, issues, indeterminate, usesRating) {
  if (!Array.isArray(candidate.sources)) {
    addIssue(indeterminate, 'missing_candidate_provenance', `${path}.sources`, 'Candidate source provenance is missing.');
    return [];
  }

  const byKind = new Map();
  const preserved = [];
  for (let index = 0; index < candidate.sources.length; index += 1) {
    const sourcePath = `${path}.sources[${index}]`;
    const source = candidate.sources[index];
    if (!isRecord(source)) {
      addIssue(issues, 'invalid_source_entry', sourcePath, 'Expected a source object.');
      continue;
    }
    if (typeof source.kind !== 'string' || source.kind.trim() === '') {
      addIssue(issues, 'invalid_source_entry', `${sourcePath}.kind`, 'Expected a non-empty source kind.');
      continue;
    }
    if (byKind.has(source.kind)) {
      addIssue(issues, 'duplicate_candidate_source', `${sourcePath}.kind`, 'Candidate source kinds must be unique.');
      continue;
    }
    byKind.set(source.kind, source);

    const sourceHost = {
      'ipo-detail': SOURCE_HOSTS.ipoDetail,
      subscription: SOURCE_HOSTS.subscription,
      'unofficial-gmp': SOURCE_HOSTS.gmp,
    }[source.kind];
    if (typeof source.url !== 'string') {
      addIssue(indeterminate, 'incomplete_candidate_provenance', `${sourcePath}.url`, 'A candidate source URL is missing.');
    } else if (sourceHost) {
      validateSourceUrl(source.url, sourceHost, `${sourcePath}.url`, issues);
    } else {
      try {
        const url = new URL(source.url);
        if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') {
          addIssue(issues, 'invalid_source_url', `${sourcePath}.url`, 'Expected an absolute HTTPS URL without embedded credentials.');
        }
      } catch {
        addIssue(issues, 'invalid_source_url', `${sourcePath}.url`, 'Expected an absolute HTTPS URL.');
      }
    }

    if (!hasOwn(source, 'retrievedAt') || source.retrievedAt === null) {
      addIssue(indeterminate, 'missing_candidate_retrieval_time', `${sourcePath}.retrievedAt`, 'The candidate source retrieval time is unavailable.');
    } else {
      const retrievedAtMs = validateTimestamp(source.retrievedAt, `${sourcePath}.retrievedAt`, issues);
      if (retrievedAtMs !== null && retrievedAtMs < capturedAtMs) {
        addIssue(indeterminate, 'candidate_retrieval_predates_capture', `${sourcePath}.retrievedAt`, 'The candidate source retrieval timestamp predates this snapshot capture.');
      }
    }
    preserved.push({
      kind: source.kind,
      url: source.url,
      retrievedAt: source.retrievedAt ?? null,
    });
  }

  for (const kind of ['ipo-detail', 'subscription', ...(usesRating ? [] : ['unofficial-gmp'])]) {
    if (!byKind.has(kind)) {
      addIssue(indeterminate, 'incomplete_candidate_provenance', `${path}.sources`, `The ${kind} source entry is missing.`);
    }
  }

  return { byKind, preserved };
}

function validateRatingSource(sources, capturedAtMs, issues, indeterminate) {
  const path = '$.sources[investorgain-rating]';
  const matches = Array.isArray(sources) ? sources.filter(source => source?.kind === 'investorgain-rating') : [];
  if (matches.length !== 1 || matches[0].url !== INVESTORGAIN_RATING_URL) {
    addIssue(indeterminate, 'missing_rating_source', path, 'The InvestorGain report source is missing or ambiguous.');
    return;
  }
  const retrievedAtMs = validateTimestamp(matches[0].retrievedAt, `${path}.retrievedAt`, issues);
  if (retrievedAtMs !== null && retrievedAtMs < capturedAtMs) {
    addIssue(indeterminate, 'rating_retrieval_predates_capture', path, 'The InvestorGain report was retrieved before this capture.');
  }
}

function validateInvestorGainRating(candidate, path, closesOnCaptureDate, issues, indeterminate) {
  const value = candidate.investorGainRating;
  const ratingPath = `${path}.investorGainRating`;
  if (value === null) {
    if (closesOnCaptureDate) {
      addIssue(indeterminate, 'unmatched_investorgain_rating', ratingPath, `Could not match an InvestorGain rating row for ${candidate.name}.`);
    }
  } else if (!Number.isInteger(value) || value < 0 || value > 5) {
    addIssue(issues, 'invalid_investorgain_rating', ratingPath, 'Expected a rating from 0 to 5 or null.');
  }
  return { metrics: { investorGainRating: value } };
}

function validateGmp(candidate, path, candidateSources, unavailableFields, issues, indeterminate) {
  if (!requireRecord(candidate.gmp, `${path}.gmp`, issues)) return {};
  const gmpUnavailableReason = validateUnavailableReason(candidate.gmp.unavailableReason, `${path}.gmp.unavailableReason`, issues);
  if (!hasOwn(candidate.gmp, 'percent')) {
    addIssue(issues, 'missing_required_field', `${path}.gmp.percent`, 'The GMP percentage field is required; use null when unavailable.');
  }
  if (!hasOwn(candidate.gmp, 'amountInr')) {
    addIssue(issues, 'missing_required_field', `${path}.gmp.amountInr`, 'The GMP amount field is required; use null when unavailable.');
  }
  if (!hasOwn(candidate.gmp, 'asOf')) {
    addIssue(issues, 'missing_required_field', `${path}.gmp.asOf`, 'The GMP source timestamp field is required; use null when unavailable.');
  }
  const gmpPercent = validateFiniteNumber(candidate.gmp.percent, `${path}.gmp.percent`, issues, { optional: true });
  const gmpAmount = validateFiniteNumber(candidate.gmp.amountInr, `${path}.gmp.amountInr`, issues, { optional: true });
  if (candidate.gmp.asOf !== null) validateTimestamp(candidate.gmp.asOf, `${path}.gmp.asOf`, issues);
  const gmpSourceUrl = hasOwn(candidate.gmp, 'sourceUrl')
    ? validateSourceUrl(candidate.gmp.sourceUrl, SOURCE_HOSTS.gmp, `${path}.gmp.sourceUrl`, issues, { optional: true })
    : null;
  if (!hasOwn(candidate.gmp, 'sourceUrl') || candidate.gmp.sourceUrl === null) {
    addIssue(indeterminate, 'missing_metric_provenance', `${path}.gmp.sourceUrl`, 'The GMP source URL is unavailable.');
  }
  const gmpSource = candidateSources?.byKind?.get('unofficial-gmp');
  if (gmpSource && gmpSourceUrl && gmpSource.url !== gmpSourceUrl.href) {
    addIssue(indeterminate, 'inconsistent_candidate_provenance', `${path}.gmp.sourceUrl`, 'The GMP source URL does not match its source entry.');
  }
  const gmpReason = gmpUnavailableReason || sourceReason(unavailableFields, ['gmp', 'gmp.percent']);
  if (gmpPercent === null) {
    if (!gmpReason) {
      addIssue(issues, 'unexplained_unavailable_value', `${path}.gmp.percent`, 'A null GMP percentage requires a non-empty unavailable reason.');
    } else {
      addIssue(indeterminate, 'missing_gmp_percentage', `${path}.gmp.percent`, gmpReason);
    }
  }
  if (
    typeof candidate.gmp.unofficial !== 'boolean'
    || candidate.gmp.unofficial !== true
  ) {
    addIssue(issues, 'invalid_gmp_source_label', `${path}.gmp.unofficial`, 'GMP must be explicitly labeled unofficial.');
  }
  return {
    metrics: { gmp: { amountInr: gmpAmount, percent: gmpPercent, asOf: candidate.gmp.asOf } },
    provenance: { gmp: { sourceUrl: candidate.gmp.sourceUrl ?? null, unofficial: candidate.gmp.unofficial } },
  };
}

function validateCandidate(candidate, index, captureDate, capturedAtMs, issues, indeterminate, usesRating) {
  const path = `$.openIpos[${index}]`;
  if (!requireRecord(candidate, path, issues)) return null;

  if (typeof candidate.name !== 'string' || candidate.name.trim() === '') {
    addIssue(issues, 'invalid_candidate_name', `${path}.name`, 'Expected a non-empty issuer name.');
  }
  if (typeof candidate.issueId !== 'string' || candidate.issueId.trim() === '') {
    addIssue(issues, 'invalid_issue_id', `${path}.issueId`, 'Expected a non-empty source issue ID string.');
  }
  if (candidate.status !== 'open') {
    addIssue(issues, 'invalid_candidate_status', `${path}.status`, 'Expected status "open".');
  }
  validateSourceUrl(candidate.detailUrl, SOURCE_HOSTS.ipoDetail, `${path}.detailUrl`, issues);

  if (!requireRecord(candidate.issueDates, `${path}.issueDates`, issues)) return null;
  const open = parseDate(candidate.issueDates.open);
  const close = parseDate(candidate.issueDates.close);
  if (!open) addIssue(issues, 'invalid_issue_date', `${path}.issueDates.open`, 'Expected a real YYYY-MM-DD date.');
  if (!close) addIssue(issues, 'invalid_issue_date', `${path}.issueDates.close`, 'Expected a real YYYY-MM-DD date.');
  let listing = null;
  if (hasOwn(candidate.issueDates, 'listing') && candidate.issueDates.listing !== null) {
    listing = parseDate(candidate.issueDates.listing);
    if (!listing) addIssue(issues, 'invalid_issue_date', `${path}.issueDates.listing`, 'Expected a real YYYY-MM-DD date or null.');
  }
  if (open && close && open.year * 10000 + open.month * 100 + open.day > close.year * 10000 + close.month * 100 + close.day) {
    addIssue(issues, 'reversed_issue_dates', `${path}.issueDates`, 'The open date must not be after the close date.');
  }
  if (close && listing && close.year * 10000 + close.month * 100 + close.day > listing.year * 10000 + listing.month * 100 + listing.day) {
    addIssue(issues, 'reversed_issue_dates', `${path}.issueDates.listing`, 'The listing date must not be before the close date.');
  }
  if (
    open
    && close
    && (dateNumber(open) > dateNumber(captureDate) || dateNumber(close) < dateNumber(captureDate))
  ) {
    addIssue(issues, 'candidate_not_open_at_capture', `${path}.issueDates`, 'Issue dates do not include the capture date although status is "open".');
  }

  if (!requireRecord(candidate.subscription, `${path}.subscription`, issues)) return null;
  const unavailableFields = validateUnavailableFields(candidate.unavailableFields, `${path}.unavailableFields`, issues);
  const subscriptionUnavailableReason = validateUnavailableReason(candidate.subscription.unavailableReason, `${path}.subscription.unavailableReason`, issues);

  if (!hasOwn(candidate.subscription, 'totalTimes')) {
    addIssue(issues, 'missing_required_field', `${path}.subscription.totalTimes`, 'The subscription total field is required; use null when unavailable.');
  }
  if (!hasOwn(candidate.subscription, 'asOf')) {
    addIssue(issues, 'missing_required_field', `${path}.subscription.asOf`, 'The subscription source timestamp field is required; use null when unavailable.');
  }

  const subscriptionTotal = validateFiniteNumber(candidate.subscription.totalTimes, `${path}.subscription.totalTimes`, issues, { optional: true, nonNegative: true });
  if (candidate.subscription.asOf !== null) validateTimestamp(candidate.subscription.asOf, `${path}.subscription.asOf`, issues);

  const subscriptionSourceUrl = hasOwn(candidate.subscription, 'sourceUrl')
    ? validateSourceUrl(candidate.subscription.sourceUrl, SOURCE_HOSTS.subscription, `${path}.subscription.sourceUrl`, issues, { optional: true })
    : null;
  if (!hasOwn(candidate.subscription, 'sourceUrl') || candidate.subscription.sourceUrl === null) {
    addIssue(indeterminate, 'missing_metric_provenance', `${path}.subscription.sourceUrl`, 'The subscription source URL is unavailable.');
  }

  const candidateSources = validateCandidateSources(candidate, path, capturedAtMs, issues, indeterminate, usesRating);
  if (candidateSources && candidateSources.byKind) {
    const detailSource = candidateSources.byKind.get('ipo-detail');
    const subscriptionSource = candidateSources.byKind.get('subscription');
    if (detailSource && typeof candidate.detailUrl === 'string' && detailSource.url !== candidate.detailUrl) {
      addIssue(indeterminate, 'inconsistent_candidate_provenance', `${path}.sources`, 'The detail source URL does not match detailUrl.');
    }
    if (subscriptionSource && subscriptionSourceUrl && subscriptionSource.url !== subscriptionSourceUrl.href) {
      addIssue(indeterminate, 'inconsistent_candidate_provenance', `${path}.subscription.sourceUrl`, 'The subscription source URL does not match its source entry.');
    }

  }

  const subscriptionReason = subscriptionUnavailableReason || sourceReason(unavailableFields, ['subscription', 'subscription.totalTimes']);
  if (subscriptionTotal === null) {
    if (!subscriptionReason) {
      addIssue(issues, 'unexplained_unavailable_value', `${path}.subscription.totalTimes`, 'A null subscription total requires a non-empty unavailable reason.');
    } else {
      addIssue(indeterminate, 'missing_subscription_total', `${path}.subscription.totalTimes`, subscriptionReason);
    }
  }

  const selection = usesRating
    ? validateInvestorGainRating(candidate, path, close && dateNumber(close) === dateNumber(captureDate), issues, indeterminate)
    : validateGmp(candidate, path, candidateSources, unavailableFields, issues, indeterminate);
  const sources = candidateSources && candidateSources.preserved ? candidateSources.preserved : [];
  return {
    identity: {
      source: 'chittorgarh',
      sourceIssueId: candidate.issueId,
      name: candidate.name,
      detailUrl: candidate.detailUrl,
    },
    status: candidate.status,
    issueDates: {
      open: candidate.issueDates.open,
      close: candidate.issueDates.close,
      listing: hasOwn(candidate.issueDates, 'listing') ? candidate.issueDates.listing : null,
    },
    metrics: {
      ...selection.metrics,
      subscription: {
        totalTimes: subscriptionTotal,
        asOf: candidate.subscription.asOf,
      },
    },
    provenance: {
      ...selection.provenance,
      subscription: {
        sourceUrl: candidate.subscription.sourceUrl ?? null,
      },
      sources,
    },
    unavailableFields,
  };
}

function dateNumber(value) {
  return value.year * 10000 + value.month * 100 + value.day;
}

function makeInvalid(issues) {
  return { status: 'invalid', issues };
}

function adaptScraperV1(jsonText) {
  if (typeof jsonText !== 'string') {
    return makeInvalid([{
      code: 'invalid_input',
      path: '$',
      message: 'Expected the serialized scraper JSON as a string.',
    }]);
  }

  let input;
  try {
    input = JSON.parse(jsonText);
  } catch {
    return makeInvalid([{
      code: 'malformed_json',
      path: '$',
      message: 'Input is not valid JSON.',
    }]);
  }

  const issues = [];
  const indeterminate = [];
  validateRoot(input, issues);
  if (issues.length > 0 || !isRecord(input)) return makeInvalid(issues);

  const capturedAtMs = parseTimestamp(input.capturedAt);
  const captureDateText = input.capturedAtIst.slice(0, 10);
  const captureDate = parseDate(captureDateText);
  if (!captureDate) {
    addIssue(issues, 'invalid_capture_metadata', '$.capturedAtIst', 'Could not determine the IST capture calendar date.');
    return makeInvalid(issues);
  }

  const listingSource = validateListingSource(input.sources, input.openIpos.length, capturedAtMs, issues, indeterminate);
  const usesRating = input.schemaVersion === RATING_SCHEMA_VERSION;
  if (usesRating && input.openIpos.some(ipo => ipo?.issueDates?.close === captureDateText)) {
    validateRatingSource(input.sources, capturedAtMs, issues, indeterminate);
  }
  const seenIds = new Set();
  const ipos = [];
  for (let index = 0; index < input.openIpos.length; index += 1) {
    const candidate = input.openIpos[index];
    if (isRecord(candidate) && typeof candidate.issueId === 'string') {
      if (seenIds.has(candidate.issueId)) {
        addIssue(issues, 'duplicate_issue_id', `$.openIpos[${index}].issueId`, 'Source issue IDs must be unique.');
      } else {
        seenIds.add(candidate.issueId);
      }
    }
    const mapped = validateCandidate(candidate, index, captureDate, capturedAtMs, issues, indeterminate, usesRating);
    if (mapped) ipos.push(mapped);
  }

  if (issues.length > 0) return makeInvalid(issues);
  if (indeterminate.length > 0) return { status: 'indeterminate', issues: indeterminate };

  return {
    status: 'ready',
    data: {
      sourceSchemaVersion: input.schemaVersion,
      capture: {
        capturedAt: input.capturedAt,
        capturedAtIst: input.capturedAtIst,
        timezone: input.timezone,
      },
      listing: {
        url: listingSource.url,
        dataUrl: listingSource.dataUrl,
        retrievedAt: listingSource.retrievedAt,
        rowsRead: listingSource.rowsRead,
      },
      ipos,
    },
  };
}

module.exports = { adaptScraperV1 };
