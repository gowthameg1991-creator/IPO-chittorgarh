# IPO-chittorgarh data fetcher

Project for collecting currently open Indian mainboard IPO facts from public Chittorgarh pages into JSON for later review and image creation.

**Status:** standalone generator and deterministic tests are implemented. The active n8n workflow has not been modified.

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

### n8n

The generator accepts the fixed `/ipo-output` directory for a future container invocation, but it is not yet connected to n8n. The existing IPO workflow is active and already has a daily 12:00 IST trigger. Wiring it requires a read-only source mount, separate writable output mount, enabling Execute Command (blocked by default), and changing the active workflow. Those shared changes are deferred until separately reviewed and approved.
