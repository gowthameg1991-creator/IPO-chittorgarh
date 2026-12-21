# IPO-chittorgarh data fetcher

Collects open Indian mainboard IPO data from Chittorgarh and prepares IPO Watch image reports for n8n.

## Project documents

- [Product requirements](docs/PRD.md)
- [Technical architecture](docs/TECHNICAL_ARCHITECTURE.md)
- [Security rules and approval boundaries](docs/SECURITY.md)
- [JSON data contract](docs/DATA_CONTRACT.md)
- [Environment findings](docs/ENVIRONMENT.md)
- [Workflow baseline and integration boundary](docs/WORKFLOW_SPEC.md)
- [Test plan](docs/TEST_PLAN.md)
- [Features](docs/FEATURES.md) and [implementation tasks](docs/tasks.md)
- [Agent rules](docs/AGENTS.md)
- [Project state](memory.md)

## Intended operation

### Run manually from VS Code

1. Open this folder in VS Code.
2. In the integrated terminal, run `npm install` once (or after dependency changes).
3. Run `npm run ipo:fetch`.

Alternatively, open the Command Palette (`Ctrl+Shift+P`), choose **Tasks: Run Task**, then **Generate open mainboard IPO JSON**. Each successful run writes a new timestamped `.json` file in [data/daily](data/daily); previous snapshots are preserved.

Run the deterministic checks with `npm run ipo:test`.

### IPO Watch publisher

The [publisher sidecar](integration/src/report-server.js) serves `/report` and `/render` to n8n. A Mainboard IPO qualifies when it closes on the report date in India, has at least three InvestorGain flames and has total subscription above 5×. Gotenberg turns the rendered HTML into a 1080 × 1350 PNG.

From the repository root, start a local copy in PowerShell:

```powershell
$env:SCRAPER_ROOT = (Get-Location).Path
$env:HOST = '127.0.0.1'
node integration/src/report-server.js
```

Run the publisher tests with `node --test integration/tests/*.test.js`. The production container mounts the workspace's sibling `integration` directory. Keep the versioned publisher files aligned with that deployment source.

[HTML sample](design/IPO-Watch-Gowthamora-HTML-Sample.html) · [PNG sample](design/IPO-Watch-Gowthamora-Bright-Sample.png)
