# Technical architecture

**Status:** standalone Node CLI implemented; n8n invocation is not wired.

## Components and flow

1. A Node.js CLI runs locally from VS Code. It uses Node's built-in HTTPS `fetch` and a small pure-JavaScript HTML parser, rather than launching a browser. The mainboard table is client-loaded, so the CLI reads the public Chittorgarh-owned JSON endpoint used by that page.
2. The CLI fetches the mainboard listing JSON from `webnodejs.chittorgarh.com`, then the currently open mainboard IPO detail pages from `www.chittorgarh.com`. It uses the embedded public subscription detail document from `www.chittorgarh.net` and follows only each Chittorgarh IPO page's linked InvestorGain GMP URL on `www.investorgain.com` (the site currently uses both `/gmp/...` and `/chr-gmp/...` paths). These host/path allowlists are fixed; scraped arbitrary links are not followed.
3. It parses all source content as untrusted data, checks offer dates in Asia/Kolkata, then normalizes issue, subscription, company, financial, and valuation fields.
4. After all required pages have been read and normalized, the CLI writes a uniquely timestamped JSON snapshot to `data/daily`. The output path for a future container invocation must be a fixed, explicitly mounted output directory, not data supplied by a model or webhook.
5. The owner reviews the JSON and may choose fields for a separate image-generation workflow. This project does not transmit data to an AI service.

## Invocation

- Manual: run `npm run ipo:fetch` in the VS Code terminal, or use the **Generate open mainboard IPO JSON** VS Code task.
- n8n: an Execute Command node could run the same CLI from a read-only project bind mount and write to a separate writable output bind mount. The existing active IPO workflow currently has a daily schedule trigger but no Execute Command node.
- The n8n container currently has Node.js, but does not have Playwright packages or browser binaries. The implemented built-in-fetch/parser CLI avoids adding a browser runtime.
- The Chittorgarh page currently requests the mainboard rows from a public JSON endpoint. The endpoint is a website implementation detail rather than a documented public API; schema or path changes must fail clearly and be revisited.
- InvestorGain GMP is unofficial market commentary. Capture its current value, source timestamp, and link; do not interpret it as an exchange quote or guaranteed listing price.

## Failure behavior

- Fail explicitly on non-2xx responses, navigation timeouts, malformed source structure, or a required listing-page extraction failure.
- Missing optional metrics remain `null` with a reason and source metadata.
- Do not overwrite or publish partial output. Write to a temporary file and rename after validation.
- Do not silently retry indefinitely; use bounded retries for transient HTTP failures and return a non-zero process exit code on failure.

## Deployment and trade-offs

- The project directory is not currently mounted in n8n. Proposed mount: source read-only, generated-data folder writable as a separate, narrowly scoped mount.
- The existing n8n container is shared and hosts other workflows. Execute Command is blocked by default in n8n; enabling it requires shared configuration changes and broadens command-execution capability. No such change is included or approved here.
- The active workflow graph is production state. Inserting a command node changes that graph and is separately approval-gated.
- The initial project output folder is `data/daily`; n8n would use a fixed path mapped to that host directory.
- Successful output names include the India-local capture date/time and a random suffix to avoid overwriting snapshots from repeated runs.
