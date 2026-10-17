# JSON data contract

**Status:** implemented contract; example values below are illustrative only.

The output is a JSON object with a schema version, capture metadata (including `capturedAtIst`), source list, and an `openIpos` array of currently open mainboard IPO records. Each record preserves the source issue ID and detail URL.

```json
{
  "schemaVersion": "1.0",
  "capturedAt": "ISO-8601 timestamp",
  "capturedAtIst": "India-local timestamp",
  "timezone": "Asia/Kolkata",
  "sources": [
    {
      "kind": "listing",
      "url": "https://www.chittorgarh.com/report/ipo-in-india-list-main-board-sme/82/mainboard/",
      "dataUrl": "public listing JSON endpoint",
      "retrievedAt": "ISO-8601 timestamp",
      "rowsRead": 0
    },
    { "kind": "ipo-detail", "url": "source page URL", "retrievedAt": "ISO-8601 timestamp" },
    { "kind": "subscription", "url": "source page URL", "retrievedAt": "ISO-8601 timestamp" },
    { "kind": "gmp", "url": "source page URL", "retrievedAt": "ISO-8601 timestamp" }
  ],
  "openIpos": [
    {
      "name": "Issuer name",
      "issueId": "source issue identifier",
      "detailUrl": "https://www.chittorgarh.com/ipo/...",
      "status": "open",
      "issueDates": {
        "open": "YYYY-MM-DD",
        "close": "YYYY-MM-DD"
      },
      "issue": {
        "priceBand": { "low": 0, "high": 0, "currency": "INR", "raw": "source text" },
        "issuePriceInr": null,
        "faceValueInr": null,
        "lotSizeShares": null,
        "oneLotAmountInr": null,
        "totalIssueShares": null,
        "totalIssueSizeInrCrore": null,
        "freshIssueInrCrore": null,
        "freshIssueBasis": null,
        "offerForSaleInrCrore": null
      },
      "gmp": {
        "amountInr": null,
        "percent": null,
        "asOf": null,
        "asOfText": null,
        "estimatedListingPriceInr": null,
        "estimatedProfitInr": null,
        "history": [],
        "unavailableReason": null,
        "sourceUrl": null,
        "unofficial": true
      },
      "subscription": {
        "totalTimes": null,
        "asOf": null,
        "totalApplications": null,
        "categories": [],
        "unavailableReason": null,
        "sourceUrl": null
      },
      "company": {
        "sector": null,
        "description": null,
        "profileUpdatedText": null
      },
      "financials": {
        "unit": "INR crore",
        "periods": [],
        "metrics": {},
        "derivedCagr": []
      },
      "kpis": { "periods": [], "metrics": {} },
      "valuation": {},
      "sources": [],
      "unavailableFields": []
    }
  ]
}
```

## Contract rules

- Actual numeric values are JSON numbers; unavailable, unreported, or not-comparable values are `null`, never `0` or an invented estimate.
- Financial values include their period end and unit. Source-reported KPI and valuation ratios retain raw text, parsed numeric value, and period where available.
- Derived growth rates identify both endpoints, period count, and formula. Do not calculate CAGR from partial-year figures or non-positive endpoints.
- A zero fresh-issue amount may be derived only when the detail page explicitly labels the sale type `OFS only`; `freshIssueBasis` identifies that derivation. Otherwise an absent amount remains null.
- Subscription and GMP carry their own source/as-of timestamps because they can change intraday; GMP is explicitly unofficial.
- Keep source links and retrieval timestamps for the listing, each detail page, and every other public source used by an IPO record.
- `unavailableFields` explains unavailable fields and whether they were absent at source, not yet available, or could not be parsed.
- `openIpos` may be empty when no mainboard issue is open; an empty result is valid only if listing retrieval and date filtering succeeded.
