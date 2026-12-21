'use strict';

const { parse } = require('node-html-parser');

const IST_TIME_ZONE = 'Asia/Kolkata';
const LISTING_PAGE_URL = 'https://www.chittorgarh.com/report/ipo-in-india-list-main-board-sme/82/mainboard/';
const BASE_URL = 'https://www.chittorgarh.com';
const API_BASE_URL = 'https://webnodejs.chittorgarh.com';
const SUBSCRIPTION_BASE_URL = 'https://www.chittorgarh.net';
const INVESTORGAIN_RATING_URL = 'https://www.investorgain.com/report/ipo-gmp-live/331/';
const MONTHS = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10,
  october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

function cleanText(value) {
  return String(value ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\r\n]+/g, ' ')
    .trim();
}

function textFromCell(cell) {
  return cleanText(cell?.text ?? '');
}

function normalizeLabel(value) {
  return cleanText(value).replace(/\s+/g, ' ').replace(/:$/, '').toLowerCase();
}

function getIstDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function formatIsoDate({ year, month, day }) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatIstDateTime(date = new Date()) {
  const parts = getIstDateParts(date);
  return `${formatIsoDate(parts)}T${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}:${String(parts.second).padStart(2, '0')}+05:30`;
}

function buildListingApiUrl(date = new Date(), page = 1) {
  if (!Number.isInteger(page) || page < 1) {
    throw new Error('Listing page number must be a positive integer.');
  }
  const parts = getIstDateParts(date);
  const fiscalStartYear = parts.month >= 4 ? parts.year : parts.year - 1;
  const fiscalYear = `${fiscalStartYear}-${String(fiscalStartYear + 1).slice(-2)}`;
  const url = new URL(`/cloud/report/data-read/82/${page}/10/${parts.year}/${fiscalYear}/0/mainboard/0`, API_BASE_URL);
  url.searchParams.set('search', '');
  return url.toString();
}

function parseIndianDate(value) {
  const match = cleanText(value).match(/^(\d{1,2})-([A-Za-z]+)-(\d{4})$/);
  if (!match) return null;
  const month = MONTHS[match[2].toLowerCase()];
  if (!month) return null;
  const day = Number(match[1]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return formatIsoDate({ year, month, day });
}

function parseHumanDate(value) {
  const match = cleanText(value).match(/^(?:[A-Za-z]{3},\s*)?([A-Za-z]+)\s+(\d{1,2}),?\s*(\d{4})/);
  if (!match) return null;
  const month = MONTHS[match[1].toLowerCase()];
  if (!month) return null;
  const day = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return formatIsoDate({ year, month, day });
}

function parseListingDate(value) {
  const text = cleanText(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?$/.exec(text);
  if (!iso) return parseIndianDate(text) ?? parseHumanDate(text);
  const date = new Date(`${iso[1]}-${iso[2]}-${iso[3]}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== text.slice(0, 10)) return null;
  return text.slice(0, 10);
}

function isIssueOpen(openDate, closeDate, now = new Date()) {
  const today = formatIsoDate(getIstDateParts(now));
  return Boolean(openDate && closeDate && openDate <= today && today <= closeDate);
}

function parseNumericValue(value) {
  const raw = cleanText(value);
  if (!raw || /^[-–—]?(?:ve|n\.?a\.?|nil|)$/i.test(raw)) return null;
  const match = raw.replace(/,/g, '').match(/[-+]?\d+(?:\.\d+)?/);
  if (!match) return null;
  const number = Number(match[0]);
  return Number.isFinite(number) ? number : null;
}

function parsePriceBand(value) {
  const raw = cleanText(value);
  const values = raw.replace(/,/g, '').match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (values.length === 0 || values.some(value => !Number.isFinite(value))) {
    return { low: null, high: null, currency: 'INR', raw };
  }
  return {
    low: values[0],
    high: values.length > 1 ? values[1] : values[0],
    currency: 'INR',
    raw,
  };
}

function parseApiListingResponse(payload) {
  if (!payload || !Array.isArray(payload.reportTableData)) {
    throw new Error('Chittorgarh listing response is missing reportTableData.');
  }
  if (!Number.isInteger(Number(payload.totalRecords))) {
    throw new Error('Chittorgarh listing response is missing a valid totalRecords count.');
  }
  if (!Number.isInteger(Number(payload.totalPages)) || Number(payload.totalPages) < 1) {
    throw new Error('Chittorgarh listing response is missing a valid totalPages count.');
  }
  const rows = payload.reportTableData;
  const totalRecords = Number(payload.totalRecords);
  if (rows.length < totalRecords) {
    throw new Error(`Chittorgarh returned ${rows.length} of ${totalRecords} listing rows; refusing an incomplete snapshot.`);
  }

  return rows.flatMap(row => {
    if (cleanText(row['Issue Category']).toLowerCase() !== 'mainboard') return [];
    const companyRoot = parse(`<div>${String(row.Company ?? '')}</div>`);
    const link = companyRoot.querySelector('a');
    const name = textFromCell(link);
    if (!link || !name) {
      throw new Error('Chittorgarh listing row is missing a company detail link.');
    }
    // Announced IPOs with no dates yet are not open or closing today; skip, don't fail the snapshot.
    if (!cleanText(row['Opening Date']) && !cleanText(row['Closing Date'])) return [];
    const openingDate = parseIndianDate(row['Opening Date']);
    const closingDate = parseIndianDate(row['Closing Date']);
    if (!openingDate || !closingDate) {
      throw new Error(`Invalid issue dates in Chittorgarh listing row for ${name}.`);
    }
    if (closingDate < openingDate) {
      throw new Error(`Closing date precedes opening date for ${name}.`);
    }
    const detailUrl = new URL(link.getAttribute('href'), BASE_URL);
    validateSourceUrl(detailUrl);

    return [{
      name,
      detailUrl: detailUrl.toString(),
      issueId: detailUrl.pathname.match(/\/(\d+)\/?$/)?.[1] ?? null,
      issueDates: { open: openingDate, close: closingDate },
      listingDatesRaw: {
        open: cleanText(row['Opening Date']),
        close: cleanText(row['Closing Date']),
        listing: cleanText(row['Listing Date']) || null,
        structuredListing: cleanText(row['~ListingDate']) || null,
      },
      listing: {
        issueCategory: cleanText(row['Issue Category']),
        pricingMethod: cleanText(row['Pricing Method']) || null,
        issuePriceRaw: cleanText(row['Issue Price (Rs.)']) || null,
        totalIssueSizeInrCrore: parseNumericValue(row['Total Issue Amount (Incl.Firm reservations) (Rs.cr.)']),
        freshIssueInrCrore: parseNumericValue(row['Fresh Capital (Rs.cr.)']),
        offerForSaleInrCrore: parseNumericValue(row['Offer for sale (Rs.cr.)']),
        listingAt: cleanText(row['Listing at']) || null,
        leadManager: cleanText(row['Left Lead Manager']) || null,
      },
    }];
  });
}

function tableRows(table) {
  return table.querySelectorAll('tr').map(row => row.querySelectorAll('th, td').map(textFromCell));
}

function findTableByFirstHeader(root, expectedHeader) {
  const expected = normalizeLabel(expectedHeader);
  return root.querySelectorAll('table').find(table => {
    const firstRow = tableRows(table)[0] ?? [];
    return normalizeLabel(firstRow[0]) === expected;
  }) ?? null;
}

function rowsToLabeledValues(root) {
  const values = new Map();
  for (const table of root.querySelectorAll('table')) {
    for (const row of tableRows(table)) {
      if (row.length < 2) continue;
      const label = normalizeLabel(row[0]);
      if (label && !values.has(label)) values.set(label, row[1]);
    }
  }
  return values;
}

function parseDateTimeWithIstOffset(value, referenceYear = getIstDateParts().year) {
  const raw = cleanText(value);
  const full = raw.match(/(?:on\s+)?([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)/i);
  if (full) {
    return createIstTimestamp(Number(full[3]), MONTHS[full[1].toLowerCase()], Number(full[2]), Number(full[4]), Number(full[5]), Number(full[6] ?? 0), full[7]);
  }
  const short = raw.match(/^(\d{1,2})[-\s]([A-Za-z]{3,9})[,]?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!short) return null;
  return createIstTimestamp(referenceYear, MONTHS[short[2].toLowerCase()], Number(short[1]), Number(short[3]), Number(short[4]), Number(short[5] ?? 0), short[6]);
}

function createIstTimestamp(year, month, day, hour, minute, second, meridiem) {
  if (!month || day < 1 || day > 31 || minute > 59 || second > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (meridiem.toUpperCase() === 'PM' ? 12 : 0);
  }
  if (hour > 23) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${formatIsoDate({ year, month, day })}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}+05:30`;
}

function parseFinancials(root) {
  const table = findTableByFirstHeader(root, 'Period Ended');
  if (!table) return { unit: 'INR crore', periods: [], metrics: {}, derivedCagr: [] };
  const rows = tableRows(table);
  const periods = rows[0].slice(1);
  const metrics = {};
  for (const row of rows.slice(1)) {
    if (!row[0]) continue;
    metrics[row[0]] = row.slice(1, periods.length + 1).map(parseNumericValue);
  }
  const derivedCagr = [];
  for (const metricName of ['Total Income', 'Profit After Tax']) {
    const values = metrics[metricName];
    if (!values) continue;
    const annualEntries = periods.flatMap((period, index) => {
      const match = cleanText(period).match(/^31 Mar (\d{4})$/i);
      return match && Number.isFinite(values[index]) ? [{ year: Number(match[1]), period, value: values[index] }] : [];
    }).sort((a, b) => a.year - b.year);
    if (annualEntries.length < 2) continue;
    const first = annualEntries[0];
    const last = annualEntries[annualEntries.length - 1];
    const years = last.year - first.year;
    if (years < 1 || first.value <= 0 || last.value <= 0) continue;
    derivedCagr.push({
      metric: metricName,
      startPeriod: first.period,
      endPeriod: last.period,
      years,
      percent: Number(((Math.pow(last.value / first.value, 1 / years) - 1) * 100).toFixed(2)),
      formula: '(end / start) ^ (1 / years) - 1',
    });
  }
  return { unit: 'INR crore', periods, metrics, derivedCagr };
}

function parseKpis(root) {
  const table = findTableByFirstHeader(root, 'KPI');
  if (!table) return { periods: [], metrics: {} };
  const rows = tableRows(table);
  const periods = rows[0].slice(1);
  const metrics = {};
  for (const row of rows.slice(1)) {
    if (!row[0]) continue;
    const unit = row[0].toLowerCase().includes('nav') ? 'INR per share' : (row.slice(1).some(value => value.includes('%')) ? 'percent' : 'source unit');
    metrics[row[0]] = {
      unit,
      values: row.slice(1, periods.length + 1).map(value => ({ value: parseNumericValue(value), raw: value || null })),
    };
  }
  return { periods, metrics };
}

function parseValuation(root) {
  const table = findTableByFirstHeader(root, 'Valuation Metric');
  if (!table) return {};
  const rows = tableRows(table);
  const result = {};
  for (const row of rows.slice(1)) {
    if (!row[0]) continue;
    const key = row[0].replace(/\s*\([^)]*\)\s*$/, '').trim();
    result[key] = {
      preIpo: { value: parseNumericValue(row[1]), raw: row[1] || null },
      postIpo: { value: parseNumericValue(row[2]), raw: row[2] || null },
    };
  }
  return result;
}

function parseCompanyDescription(root) {
  const aboutHeading = root.querySelectorAll('h2').find(heading => /^about\b/i.test(textFromCell(heading)));
  const aboutContainer = aboutHeading?.parentNode?.parentNode;
  if (!aboutContainer) return [];
  return aboutContainer.querySelectorAll('p')
    .map(paragraph => textFromCell(paragraph))
    .filter(text => text.length >= 40 && !/^updated on\b/i.test(text))
    .slice(0, 5);
}

function parseRetailLotShares(root) {
  const table = findTableByFirstHeader(root, 'Application');
  if (!table) return null;
  const [header, ...rows] = tableRows(table);
  const labels = header.map(normalizeLabel);
  const lotsIndex = labels.indexOf('lots');
  const sharesIndex = labels.indexOf('shares');
  if (lotsIndex < 0 || sharesIndex < 0) return null;
  const retail = rows.find(row => normalizeLabel(row[0]) === 'retail (min)' && row[lotsIndex] === '1');
  const shares = parseNumericValue(retail?.[sharesIndex]);
  return Number.isInteger(shares) && shares > 0 ? shares : null;
}

function parseDetailHtml(html, listingIssue) {
  const root = parse(html);
  const labeledValues = rowsToLabeledValues(root);
  const get = label => labeledValues.get(normalizeLabel(label)) ?? null;
  const priceBandText = get('Price Band');
  const priceBand = parsePriceBand(priceBandText ?? listingIssue.listing.issuePriceRaw ?? '');
  const lotSizeShares = parseNumericValue(get('Lot Size')) ?? parseRetailLotShares(root);
  const oneLotAmountInr = lotSizeShares !== null && priceBand.high !== null
    ? Number((lotSizeShares * priceBand.high).toFixed(2))
    : null;
  const totalSizeText = get('Total Issue Size');
  const totalIssueShares = parseNumericValue(totalSizeText);
  const about = parseCompanyDescription(root);
  const description = about.length ? about.join(' ') : null;
  const saleType = cleanText(get('Sale Type')) || null;
  const reportedFreshIssue = listingIssue.listing.freshIssueInrCrore;
  const freshIssueInrCrore = reportedFreshIssue
    ?? (normalizeLabel(saleType) === 'ofs only' ? 0 : null);

  return {
    issueDates: {
      open: listingIssue.issueDates.open,
      close: listingIssue.issueDates.close,
      listing: parseListingDate(get('Listing Date'))
        ?? parseListingDate(listingIssue.listingDatesRaw.listing)
        ?? parseListingDate(listingIssue.listingDatesRaw.structuredListing),
    },
    issue: {
      priceBand,
      issuePriceInr: parseNumericValue(get('Issue Price')) ?? (priceBand.low === priceBand.high ? priceBand.high : null),
      faceValueInr: parseNumericValue(get('Face Value')),
      lotSizeShares,
      oneLotAmountInr,
      totalIssueShares,
      totalIssueSizeInrCrore: listingIssue.listing.totalIssueSizeInrCrore,
      freshIssueInrCrore,
      freshIssueBasis: reportedFreshIssue !== null
        ? 'reported_by_chittorgarh'
        : (freshIssueInrCrore === 0 ? 'derived_from_explicit_ofs_only_sale_type' : null),
      offerForSaleInrCrore: listingIssue.listing.offerForSaleInrCrore,
      saleType,
      issueType: cleanText(get('Issue Type')) || listingIssue.listing.pricingMethod,
      listingAt: cleanText(get('Listing At')) || listingIssue.listing.listingAt,
      leadManager: listingIssue.listing.leadManager,
      preIssueShares: parseNumericValue(get('Share Holding Pre Issue')),
      postIssueShares: parseNumericValue(get('Share Holding Post Issue')),
    },
    company: {
      sector: null,
      description,
      profileUpdatedText: aboutContainerUpdatedText(root),
      logoUrl: getLogoUrl(root),
    },
    financials: parseFinancials(root),
    kpis: parseKpis(root),
    valuation: parseValuation(root),
    gmpUrl: getGmpUrl(root),
    detailTitle: textFromCell(root.querySelector('h1')) || null,
  };
}

function aboutContainerUpdatedText(root) {
  const aboutHeading = root.querySelectorAll('h2').find(heading => /^about\b/i.test(textFromCell(heading)));
  const container = aboutHeading?.parentNode?.parentNode;
  const text = textFromCell(container);
  const match = text.match(/Updated on\s+([^]+?)(?=Incorporated|$)/i);
  return match ? cleanText(match[1]) : null;
}

function getGmpUrl(root) {
  const link = root.querySelectorAll('a').find(anchor => /^GMP\b/i.test(textFromCell(anchor)));
  if (!link) return null;
  const url = new URL(link.getAttribute('href'), BASE_URL);
  validateSourceUrl(url);
  return url.toString();
}

function getLogoUrl(root) {
  const image = root.querySelectorAll('img').find(candidate => /\bIPO Logo\s*$/i.test(candidate.getAttribute('alt') ?? ''));
  const source = image?.getAttribute('src');
  if (!source) return null;
  try {
    let url = new URL(source, BASE_URL);
    if (url.origin === BASE_URL && /^\/_next\/image\/?$/.test(url.pathname)) {
      const original = url.searchParams.get('url');
      if (!original) return null;
      url = new URL(original);
    }
    if (url.hostname !== 'www.chittorgarh.net' || !url.pathname.startsWith('/images/ipo/')) return null;
    validateSourceUrl(url);
    return url.toString();
  } catch {
    return null;
  }
}

function parseSubscriptionHtml(html) {
  const root = parse(html);
  const table = root.querySelectorAll('table').find(candidate => {
    const headers = tableRows(candidate)[0] ?? [];
    return normalizeLabel(headers[0]) === 'category' && normalizeLabel(headers[1]) === 'subscription (x)';
  });
  if (!table) {
    return {
      totalTimes: null,
      totalApplications: null,
      asOf: null,
      asOfText: null,
      categories: [],
      unavailableReason: 'Subscription table was not present in the source response.',
    };
  }
  const rows = tableRows(table);
  const paragraph = root.querySelectorAll('p').map(textFromCell).find(text => /subscribed .* times on /i.test(text)) ?? '';
  const asOfMatch = paragraph.match(/on\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4}\s+\d{1,2}:\d{2}:\d{2}\s*[AP]M)/i);
  const totalRow = rows.slice(1).find(row => normalizeLabel(row[0]) === 'total');
  const categories = rows.slice(1).filter(row => row[0] && normalizeLabel(row[0]) !== 'total').map(row => ({
    category: cleanText(row[0]),
    subscriptionTimes: parseNumericValue(row[1]),
    sharesOffered: parseNumericValue(row[2]),
    sharesBidFor: parseNumericValue(row[3]),
  }));
  const applicationsText = root.querySelectorAll('p').map(textFromCell).find(text => /^Total Applications:/i.test(text));
  return {
    totalTimes: parseNumericValue(totalRow?.[1]),
    totalApplications: parseNumericValue(applicationsText),
    asOf: asOfMatch ? parseDateTimeWithIstOffset(asOfMatch[1]) : null,
    asOfText: asOfMatch?.[1] ?? null,
    categories,
    unavailableReason: null,
  };
}

function parseGmpHtml(html, capturedAt = new Date()) {
  const root = parse(html);
  const table = root.querySelectorAll('table').find(candidate => {
    const headers = tableRows(candidate)[0] ?? [];
    return normalizeLabel(headers[0]) === 'gmp date' && normalizeLabel(headers[1]) === 'gmp';
  });
  if (!table) {
    return {
      amountInr: null,
      percent: null,
      asOf: null,
      asOfText: null,
      estimatedListingPriceInr: null,
      estimatedProfitInr: null,
      trend: null,
      history: [],
      unavailableReason: 'GMP table was not present in the linked source response.',
    };
  }
  const rows = tableRows(table);
  const history = rows.slice(1, 11).map(row => ({
    asOfText: row[0] || null,
    asOf: parseDateTimeWithIstOffset(row[0], getIstDateParts(capturedAt).year),
    amountInr: parseNumericValue(row[1]),
    percent: parsePercent(row[1]),
    estimatedListingPriceInr: parseNumericValue(row[2]),
    estimatedProfitInr: parseNumericValue(row[3]),
    trend: row[4] || null,
  }));
  const latest = history[0] ?? {};
  return {
    amountInr: latest.amountInr ?? null,
    percent: latest.percent ?? null,
    asOf: latest.asOf ?? null,
    asOfText: latest.asOfText ?? null,
    estimatedListingPriceInr: latest.estimatedListingPriceInr ?? null,
    estimatedProfitInr: latest.estimatedProfitInr ?? null,
    trend: latest.trend ?? null,
    history,
    unavailableReason: latest.amountInr === null ? 'Latest GMP value was not parseable.' : null,
  };
}

function parsePercent(value) {
  const match = cleanText(value).match(/\(([-+]?\d+(?:\.\d+)?)\s*%\)/);
  if (!match) return null;
  const number = Number(match[1]);
  return Number.isFinite(number) ? number : null;
}

function parseInvestorGainRatings(html) {
  const table = parse(html).querySelector('#reportTable');
  const headers = table?.querySelectorAll('thead th').map(header => textFromCell(header).replace(/[▲▼]/g, '')) ?? [];
  const nameIndex = headers.indexOf('Name');
  const ratingIndex = headers.findIndex(label => /^\u{1F525}\s*Rating$/u.test(label));
  const closeIndex = headers.indexOf('Close');
  if ([nameIndex, ratingIndex, closeIndex].includes(-1)) {
    throw new Error('InvestorGain rating table is missing the Name, Rating or Close column.');
  }

  const ratings = new Map();
  for (const row of table.querySelectorAll('tbody tr')) {
    const cells = row.querySelectorAll('td');
    const nameCell = cells[nameIndex];
    const badges = nameCell?.querySelectorAll('.badge').map(textFromCell) ?? [];
    if (!badges.includes('IPO') || !badges.some(badge => badge === 'O' || badge === 'CT')) continue;
    const href = nameCell.querySelector('a')?.getAttribute('href') ?? '';
    const slug = /^\/(?:gmp|ipo)\/([a-z0-9-]+)\/\d+\/?$/i.exec(href)?.[1]?.toLowerCase();
    const close = textFromCell(cells[closeIndex]).toLowerCase().replace(/^0(?=\d-)/, '');
    const value = cells[ratingIndex] && textFromCell(cells[ratingIndex]).replace(/\s/g, '');
    if (!slug || !close) continue;
    const key = `${slug}:${close}`;
    const valid = value !== undefined && /^(?:\u{1F525}){0,5}$/u.test(value);
    ratings.set(key, valid && !ratings.has(key) ? Array.from(value).length : null);
  }
  return ratings;
}

function matchInvestorGainRating(issue, ratings) {
  const slug = new URL(issue.detailUrl).pathname.split('/')[2].toLowerCase();
  const [, month, day] = issue.issueDates.close.split('-').map(Number);
  const shortMonth = Object.keys(MONTHS).find(key => key.length === 3 && MONTHS[key] === month);
  return ratings.get(`${slug}:${day}-${shortMonth}`) ?? null;
}

function validateSourceUrl(input) {
  const url = input instanceof URL ? input : new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('Source URL must use HTTPS without credentials or a custom port.');
  }
  const path = url.pathname;
  const allowed =
    (url.hostname === 'www.chittorgarh.com' && /^\/ipo\/[a-z0-9-]+\/\d+\/?$/i.test(path)) ||
    (url.hostname === 'webnodejs.chittorgarh.com' && /^\/cloud\/report\/data-read\/82\/\d+\/10\/\d{4}\/\d{4}-\d{2}\/0\/mainboard\/0$/.test(path)) ||
    (url.hostname === 'www.chittorgarh.net' && /^\/documents\/subscription\/\d+\/details\.html$/.test(path)) ||
    // Raster logos only: SVG can carry scripts.
    (url.hostname === 'www.chittorgarh.net' && /^\/images\/ipo\/[a-z0-9._-]+\.(?:png|jpe?g|webp)$/i.test(path)) ||
    url.href === INVESTORGAIN_RATING_URL ||
    (url.hostname === 'www.investorgain.com' && /^\/(?:chr-gmp|gmp)\/[a-z0-9-]+\/\d+\/?$/i.test(path));
  if (!allowed) throw new Error(`Source URL is outside the approved host/path allowlist: ${url.origin}${path}`);
  return url;
}

function parseSubscriptionUrl(issueId) {
  if (!/^\d+$/.test(String(issueId))) throw new Error('Invalid issue ID for subscription source.');
  return `${SUBSCRIPTION_BASE_URL}/documents/subscription/${issueId}/details.html`;
}

function listingRowsForDate(payload, now = new Date()) {
  return parseApiListingResponse(payload).filter(issue => isIssueOpen(issue.issueDates.open, issue.issueDates.close, now));
}

module.exports = {
  API_BASE_URL,
  BASE_URL,
  IST_TIME_ZONE,
  INVESTORGAIN_RATING_URL,
  LISTING_PAGE_URL,
  SUBSCRIPTION_BASE_URL,
  buildListingApiUrl,
  cleanText,
  formatIsoDate,
  formatIstDateTime,
  getIstDateParts,
  getGmpUrl,
  isIssueOpen,
  parseHumanDate,
  listingRowsForDate,
  matchInvestorGainRating,
  parseApiListingResponse,
  parseDateTimeWithIstOffset,
  parseDetailHtml,
  parseGmpHtml,
  parseInvestorGainRatings,
  parseIndianDate,
  parseNumericValue,
  parsePriceBand,
  parseSubscriptionHtml,
  parseSubscriptionUrl,
  validateSourceUrl,
};
