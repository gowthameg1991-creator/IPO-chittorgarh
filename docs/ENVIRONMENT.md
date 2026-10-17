# Environment findings

Facts were collected read-only. Secret values and full workflow payloads were not inspected or recorded.

## Verified local project

- Windows project root: `C:\Users\gowth\Desktop\Playwright Automation\Projects\IPO-chittorgarh`
- Node.js project uses CommonJS; `package.json` includes `@playwright/test` as a dev dependency and has no scripts yet.
- Local Node.js was `v24.19.0`, npm `12.0.2` during implementation.
- The project uses `node-html-parser` for server HTML and a Playwright Test script for deterministic parsing/output tests.
- Playwright config targets the tests in `tests/`.
- The project directory is not a Git repository. `.gitignore` currently excludes `node_modules`, test results, Playwright reports, and auth/cache folders.
- No project README, source implementation, or data output folder existed at preflight.
- The standalone CLI is now available as `npm run ipo:fetch`; `npm run ipo:test` runs the focused suite. Successful JSON outputs are ignored by Git under `data/daily`.

## Verified n8n runtime

- Shared container: `n8n-automation`, image `docker.n8n.io/n8nio/n8n`, n8n version `2.40.7`, user `node`.
- Node.js in the container: `v26.7.0`.
- Container is port-published only to host loopback at `127.0.0.1:5678`.
- Existing bind mounts include a WhatsApp IPO output directory at `/files` and a separate dubbing data directory; the project root is not mounted. n8n's data is on a named volume.
- Playwright, Playwright Core, `@playwright/test`, Cheerio, and common browser executables were not present in the n8n container during preflight.
- The active workflow inventory contains `IPO Watch – Gowtham's Publisher`. Read-only published export showed one schedule trigger named `Daily 12:00 IST` and zero Execute Command nodes.
- The n8n REST workflow endpoint returned HTTP 401. Authenticated API access was not available; no workflow was changed or run.
- Docker Compose labels identify a shared Compose project under `C:\Users\gowth\Desktop\whatsAppIPO`; that Compose configuration has not been edited.
- n8n docs state Execute Command is blocked by default: [Block specific nodes](https://docs.n8n.io/deploy/host-n8n/configure-n8n/security/block-specific-nodes/).
- A direct public request to the mainboard route returned the page shell without listing tables. Playwright network inspection showed that the page loads its table from a public JSON endpoint on `webnodejs.chittorgarh.com`; a direct request returned 104 rows and the expected date/issue columns.
- The IPO detail page embeds live subscription status from `www.chittorgarh.net/documents/subscription/{issue-id}/details.html`.
- Each Chittorgarh IPO page links to the relevant unofficial GMP page on InvestorGain. The user explicitly approved fetching that linked public GMP source; capture its timestamp and provenance.

## Assumptions and unknowns

- **Assumption:** The active IPO workflow above is the intended future caller. This requires user confirmation before editing it.
- **Unknown:** Exact workflow graph connections, execution conditions, and its output contract were not included in the project baseline because no workflow modification was approved.
- **Unknown:** No project mount, npm parser dependency, or node-enablement setting has been configured in the shared n8n container.
