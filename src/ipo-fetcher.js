"use strict";

const {
   IST_TIME_ZONE,
   INVESTORGAIN_RATING_URL,
   LISTING_PAGE_URL,
   buildListingApiUrl,
   formatIstDateTime,
   formatIsoDate,
   getIstDateParts,
   listingRowsForDate,
   matchInvestorGainRating,
   parseDetailHtml,
   parseGmpHtml,
   parseInvestorGainRatings,
   parseSubscriptionHtml,
   parseSubscriptionUrl,
   validateSourceUrl,
} = require("./ipo-data");

const USER_AGENT =
   "IPO-chittorgarh-data-fetcher/1.0 (public IPO data collection)";
const MAX_JSON_BYTES = 5 * 1024 * 1024;
const MAX_HTML_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_BYTES = 200 * 1024;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_RETRIES = 2;

async function readLimitedBody(response, maxBytes) {
   const contentLength = Number(response.headers.get("content-length"));
   if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error(`Source response exceeds the ${maxBytes} byte limit.`);
   }
   if (!response.body) return Buffer.alloc(0);
   const reader = response.body.getReader();
   const chunks = [];
   let total = 0;
   while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
         await reader.cancel();
         throw new Error(`Source response exceeds the ${maxBytes} byte limit.`);
      }
      chunks.push(Buffer.from(value));
   }
   return Buffer.concat(chunks, total);
}

async function fetchPublicResource(
   inputUrl,
   expectedType,
   fetchImpl = globalThis.fetch,
) {
   const startUrl = validateSourceUrl(inputUrl);
   const maxBytes = { json: MAX_JSON_BYTES, html: MAX_HTML_BYTES, image: MAX_IMAGE_BYTES }[expectedType];
   let lastError;
   for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      let url = startUrl;
      let response;
      for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
         response = await fetchImpl(url.toString(), {
            method: "GET",
            redirect: "manual",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            headers: {
               accept: {
                  json: "application/json",
                  html: "text/html",
                  image: "image/png,image/jpeg,image/webp",
               }[expectedType],
               "user-agent": USER_AGENT,
               ...(url.hostname.endsWith("chittorgarh.com")
                  ? { referer: LISTING_PAGE_URL }
                  : {}),
            },
         });
         if (response.status < 300 || response.status >= 400) break;
         const location = response.headers.get("location");
         if (!location)
            throw new Error(
               `Source redirected without a Location header: ${url.origin}${url.pathname}.`,
            );
         const nextUrl = validateSourceUrl(new URL(location, url));
         if (nextUrl.origin !== url.origin) {
            throw new Error(
               `Source redirect changed host and was rejected: ${url.origin}${url.pathname}.`,
            );
         }
         if (redirectCount === 3) {
            throw new Error(
               `Source exceeded the redirect limit: ${url.origin}${url.pathname}.`,
            );
         }
         url = nextUrl;
      }
      if (!response)
         throw new Error("Source request did not return a response.");
      if (response.status === 429 || response.status >= 500) {
         lastError = new Error(
            `Source returned HTTP ${response.status} for ${url.origin}${url.pathname}.`,
         );
         if (attempt < MAX_RETRIES) {
            await new Promise((resolve) =>
               setTimeout(resolve, 300 * (attempt + 1)),
            );
            continue;
         }
         throw lastError;
      }
      if (!response.ok) {
         throw new Error(
            `Source returned HTTP ${response.status} for ${url.origin}${url.pathname}.`,
         );
      }
      const contentType = response.headers.get("content-type") ?? "";
      const expectedMime = {
         json: /application\/json/i,
         html: /text\/html/i,
         image: /^image\/(?:png|jpeg|webp)\b/i,
      }[expectedType];
      if (!expectedMime.test(contentType)) {
         throw new Error(
            `Unexpected content type from ${url.origin}${url.pathname}: ${contentType || "(missing)"}.`,
         );
      }
      const body = await readLimitedBody(response, maxBytes);
      return {
         url: url.toString(),
         retrievedAt: new Date().toISOString(),
         bytes: body,
         text: expectedType === "image" ? "" : body.toString("utf8"),
      };
   }
   throw lastError ?? new Error("Source request failed without a response.");
}

// The format comes from the file's magic bytes, never from the response header.
function imageContentType(bytes) {
   if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
   if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
   if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
   return null;
}

async function fetchPublicImage(inputUrl, fetchImpl = globalThis.fetch) {
   const response = await fetchPublicResource(inputUrl, "image", fetchImpl);
   const contentType = imageContentType(response.bytes);
   if (!contentType) throw new Error(`Unrecognized image format from ${new URL(response.url).pathname}.`);
   return { contentType, base64: response.bytes.toString("base64") };
}

async function fetchListingPayload(now, fetchImpl) {
   const firstUrl = buildListingApiUrl(now);
   const firstResponse = await fetchPublicResource(firstUrl, "json", fetchImpl);
   let payload;
   try {
      payload = JSON.parse(firstResponse.text);
   } catch (error) {
      throw new Error(
         `Chittorgarh listing response was not valid JSON: ${error.message}`,
      );
   }
   if (!Array.isArray(payload.reportTableData)) {
      throw new Error(
         "Chittorgarh listing response did not contain reportTableData.",
      );
   }
   const totalRecords = Number(payload.totalRecords);
   if (!Number.isInteger(totalRecords)) {
      throw new Error(
         "Chittorgarh listing response did not contain a valid totalRecords count.",
      );
   }
   const pageCount = Number(payload.totalPages);
   if (!Number.isInteger(pageCount) || pageCount < 1) {
      throw new Error(
         "Chittorgarh listing response did not contain a valid totalPages count.",
      );
   }
   const rows = [...payload.reportTableData];
   for (let page = 2; page <= pageCount; page += 1) {
      const pageUrl = buildListingApiUrl(now, page);
      const pageResponse = await fetchPublicResource(
         pageUrl,
         "json",
         fetchImpl,
      );
      let pagePayload;
      try {
         pagePayload = JSON.parse(pageResponse.text);
      } catch (error) {
         throw new Error(
            `Chittorgarh listing page ${page} was not valid JSON: ${error.message}`,
         );
      }
      if (!Array.isArray(pagePayload.reportTableData)) {
         throw new Error(
            `Chittorgarh listing page ${page} did not contain reportTableData.`,
         );
      }
      rows.push(...pagePayload.reportTableData);
   }
   if (rows.length < totalRecords) {
      throw new Error(
         `Chittorgarh returned ${rows.length} of ${totalRecords} listing rows; refusing an incomplete snapshot.`,
      );
   }
   return {
      payload: { ...payload, reportTableData: rows },
      source: {
         kind: "mainboard-listing-api",
         url: firstResponse.url,
         retrievedAt: firstResponse.retrievedAt,
      },
   };
}

function extractSubscriptionSource(issueId) {
   return parseSubscriptionUrl(issueId);
}

function makeUnavailable(reason, sourceUrl = null) {
   return {
      amountInr: null,
      percent: null,
      asOf: null,
      asOfText: null,
      estimatedListingPriceInr: null,
      estimatedProfitInr: null,
      trend: null,
      history: [],
      sourceUrl,
      unofficial: true,
      unavailableReason: reason,
   };
}

async function optionalPage(url, type, issueName, fetchImpl) {
   try {
      return await fetchPublicResource(url, type, fetchImpl);
   } catch (error) {
      console.warn(
         `Optional source unavailable for ${issueName}: ${error.message}`,
      );
      return { unavailableReason: error.message, url };
   }
}

async function fetchIssue(issue, capturedAt, fetchImpl, ratingReport) {
   const detailResponse = await fetchPublicResource(
      issue.detailUrl,
      "html",
      fetchImpl,
   );
   const detail = parseDetailHtml(detailResponse.text, issue);
   if (!ratingReport && !detail.gmpUrl) {
      throw new Error(
         `No Chittorgarh-linked GMP source was found on the IPO detail page for ${issue.name}.`,
      );
   }
   const subscriptionUrl = extractSubscriptionSource(issue.issueId);
   const [subscriptionResponse, gmpResponse] = await Promise.all([
      optionalPage(subscriptionUrl, "html", issue.name, fetchImpl),
      ratingReport ? null : optionalPage(detail.gmpUrl, "html", issue.name, fetchImpl),
   ]);

   let subscription;
   let gmp;
   if ("unavailableReason" in subscriptionResponse) {
      subscription = {
         totalTimes: null,
         totalApplications: null,
         asOf: null,
         asOfText: null,
         categories: [],
         sourceUrl: subscriptionUrl,
         unavailableReason: subscriptionResponse.unavailableReason,
      };
   } else {
      subscription = {
         ...parseSubscriptionHtml(subscriptionResponse.text),
         sourceUrl: subscriptionResponse.url,
      };
   }
   if (!gmpResponse) {
      gmp = null;
   } else if ("unavailableReason" in gmpResponse) {
      gmp = makeUnavailable(gmpResponse.unavailableReason, detail.gmpUrl);
   } else {
      gmp = {
         ...parseGmpHtml(gmpResponse.text, capturedAt),
         sourceUrl: gmpResponse.url,
         unofficial: true,
      };
   }

   const unavailableFields = [];
   if (!detail.company.description)
      unavailableFields.push({
         field: "company.description",
         reason: "No company overview paragraph was found on the detail page.",
      });
   unavailableFields.push({
      field: "company.sector",
      reason: "Sector is not separately labeled in the IPO detail source.",
   });
   if (subscription.unavailableReason)
      unavailableFields.push({
         field: "subscription",
         reason: subscription.unavailableReason,
      });
   if (gmp?.unavailableReason)
      unavailableFields.push({ field: "gmp", reason: gmp.unavailableReason });
   if (!detail.company.logoUrl)
      unavailableFields.push({
         field: "company.logo",
         reason: "No IPO logo image was found on the detail page.",
      });
   for (const metric of ["Total Income", "Profit After Tax"]) {
      if (
         !detail.financials.derivedCagr.some((entry) => entry.metric === metric)
      ) {
         unavailableFields.push({
            field: `financials.derivedCagr.${metric}`,
            reason: "Comparable positive full-year values were not available.",
         });
      }
   }

   return {
      name: issue.name,
      issueId: issue.issueId,
      detailUrl: issue.detailUrl,
      status: "open",
      issueDates: detail.issueDates,
      issue: detail.issue,
      ...(ratingReport ? {
         investorGainRating: matchInvestorGainRating(issue, ratingReport.ratings),
      } : { gmp }),
      subscription,
      company: detail.company,
      financials: detail.financials,
      kpis: detail.kpis,
      valuation: detail.valuation,
      sources: [
         {
            kind: "ipo-detail",
            url: detailResponse.url,
            retrievedAt: detailResponse.retrievedAt,
         },
         {
            kind: "subscription",
            url: subscription.sourceUrl,
            retrievedAt: subscriptionResponse.retrievedAt ?? null,
         },
         ...(gmp ? [{
            kind: "unofficial-gmp",
            url: gmp.sourceUrl,
            retrievedAt: gmpResponse.retrievedAt ?? null,
         }] : []),
      ],
      unavailableFields,
   };
}

async function mapWithConcurrency(items, concurrency, mapper) {
   const result = new Array(items.length);
   let nextIndex = 0;
   const workers = Array.from(
      { length: Math.min(concurrency, items.length) },
      async () => {
         while (true) {
            const index = nextIndex;
            nextIndex += 1;
            if (index >= items.length) return;
            result[index] = await mapper(items[index], index);
         }
      },
   );
   await Promise.all(workers);
   return result;
}

async function collectOpenIpos({
   now = new Date(),
   fetchImpl = globalThis.fetch,
   useInvestorGainRating = false,
} = {}) {
   const capturedAt = now.toISOString();
   const listing = await fetchListingPayload(now, fetchImpl);
   const openIssues = listingRowsForDate(listing.payload, now);
   let ratingReport = null;
   if (useInvestorGainRating) {
      const reportDate = formatIsoDate(getIstDateParts(now));
      ratingReport = { ratings: new Map(), source: null };
      if (openIssues.some(issue => issue.issueDates.close === reportDate)) {
         const response = await fetchPublicResource(INVESTORGAIN_RATING_URL, "html", fetchImpl);
         ratingReport = {
            ratings: parseInvestorGainRatings(response.text),
            source: { kind: "investorgain-rating", url: response.url, retrievedAt: response.retrievedAt },
         };
      }
   }
   const openIpos = await mapWithConcurrency(openIssues, 2, (issue) =>
      fetchIssue(issue, now, fetchImpl, ratingReport),
   );
   return {
      schemaVersion: useInvestorGainRating ? "1.1" : "1.0",
      capturedAt,
      capturedAtIst: formatIstDateTime(now),
      timezone: IST_TIME_ZONE,
      sources: [
         {
            kind: "mainboard-listing",
            url: LISTING_PAGE_URL,
            dataUrl: listing.source.url,
            retrievedAt: listing.source.retrievedAt,
            rowsRead: listing.payload.reportTableData.length,
         },
         ...(ratingReport?.source ? [ratingReport.source] : []),
      ],
      openIpos,
   };
}

module.exports = { collectOpenIpos, fetchPublicImage, fetchPublicResource };
