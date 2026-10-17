# Test plan

## Deterministic automated tests

1. Parse a representative mainboard listing fixture; include mainboard records and ignore SME records.
2. Classify issue windows in Asia/Kolkata: before open, on opening date, during the window, on closing date, and after close.
3. Parse price, lot size, issue-size split, GMP, and subscription values with Indian number formatting and missing-value variants.
4. Parse financial tables while preserving period headings and units; calculate derived values only when the inputs and period definitions are valid.
5. Verify missing optional source data becomes null plus a reason; verify unexpected structural changes on required pages fail clearly.
6. Verify JSON schema/version and timestamped output naming, correct encoding, and atomic writes.
7. Verify output path traversal and unsupported output roots are rejected.
8. Simulate HTTP status failure, timeout, malformed HTML, oversized body, and redirect to a disallowed host; assert non-zero exit and no final partial snapshot.
9. Run parser tests without network access and without exposing workflow/credential data.

## Live-source verification

- After pack approval and implementation, run the fetcher against public Chittorgarh pages.
- Record capture timestamp, number of open mainboard issues, source URLs, and any fields unavailable at source.
- Independently inspect the resulting JSON for valid structure, source provenance, and lack of fabricated values.
- Live results are time-sensitive; tests assert structure and date logic rather than fixed current IPO names or metrics.

## n8n integration tests (separately approval-gated)

- Before changes, capture a sanitized baseline of the target workflow and shared Compose configuration.
- Confirm the project source mount is read-only and only the output directory is writable.
- Verify the intended command node can access Node and the parser package; no dynamic workflow inputs enter the command.
- Use a test workflow or a non-production/manual test path before touching the active scheduled path.
- Test command failure and retry behavior, duplicate invocation, permission errors, and output visibility in the host directory.
- Compare the workflow structurally after any approved change. Do not activate, publish, or execute the production workflow without specific approval.

## Rollback

- Standalone files: revert only the added project code/docs after reviewing user changes; preserve generated JSON.
- n8n: no rollback artifact exists because no infrastructure/workflow changes have occurred. Any future Compose/workflow integration needs a verified backup and explicit rollback plan before modification.

## Initial execution evidence

- **Automated:** `npm run ipo:test` — 12 passed. Coverage includes IST offer-date boundaries, API/listing validation, extraction of issue/financial/KPI/valuation/subscription/GMP values, path/redirect restrictions, and writing/re-reading JSON.
- **Live:** `npm run ipo:fetch` completed and returned four open mainboard issues for 17 Oct 2026. The latest inspected output is `data/daily/ipo-open-mainboard-2026-10-17_20-56-49-626_IST-7191844e.json`; it contains issue dates, price bands, lot amounts, issue-size splits, GMP and subscription as-of timestamps, financial periods, and source provenance.
- **Live-source status:** all four records had linked GMP and subscription as-of values in the latest snapshot. Some CAGRs remain unavailable because comparable positive full-year inputs were absent; sector is null because no explicit sector label was exposed.
- **n8n:** NOT RUN / NOT MODIFIED. The active flow is shared; command-node enablement and workflow changes remain separately approval-gated.
