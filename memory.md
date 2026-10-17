# Project memory

## Status

Standalone generator, test suite, and initial live snapshots implemented. Shared Docker configuration and the active n8n workflow are unchanged.

## Verified facts

- Project is a minimal Playwright Test starter at `C:\Users\gowth\Desktop\Playwright Automation\Projects\IPO-chittorgarh`.
- Chittorgarh mainboard listing and individual IPO pages expose the issue, financial, valuation, GMP, and subscription categories needed for the proposed JSON.
- The client-loaded mainboard table is backed by a public JSON endpoint on `webnodejs.chittorgarh.com`; the embedded subscription source is on `www.chittorgarh.net`. InvestorGain GMP pages are linked from the relevant Chittorgarh detail page, and the user approved fetching those linked public values.
- n8n 2.40.7 runs in the shared `n8n-automation` container with Node.js 26.7.0.
- The active `IPO Watch – Gowtham's Publisher` workflow already has a `Daily 12:00 IST` schedule trigger and no Execute Command node.
- The project folder is not currently mounted in n8n; Playwright packages and browser binaries are absent there.
- `npm run ipo:test` passes 12 focused tests; `npm run ipo:fetch` generated a snapshot with four open issues, source-backed subscription/GMP, and financial metrics.
- Latest inspected snapshot: `data/daily/ipo-open-mainboard-2026-10-17_20-56-49-626_IST-7191844e.json`; all four records include a GMP and subscription as-of value.
- n8n Execute Command is blocked by default according to official docs. The workflow REST endpoint returned HTTP 401 during preflight.

## Decisions requested

- Manual run from VS Code plus future n8n invocation; no new Windows scheduler.
- JSON output folder: `data/daily`.
- n8n integration preference: mount project and invoke via Execute Command.
- The required shared Compose/workflow changes remain separately approval-gated.

## Next action

Standalone generation is complete. If n8n integration is requested later, prepare the exact minimal Compose and workflow diff and wait for separate approval before changing shared configuration or enabling Execute Command.
