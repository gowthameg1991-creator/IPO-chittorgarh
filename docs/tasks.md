# Implementation tasks

Status values: `proposed`, `in progress`, `done`, `blocked`.

| ID | Feature | Task | Depends on | Status | Verification |
|---|---|---|---|---|---|
| T-1 | IPODATA-1 | Implement public-source parsing, open-date filtering, and JSON contract | Documentation pack approval | done | Synthetic fixtures and live JSON inspection |
| T-2 | IPODATA-2 | Add VS Code-friendly generator command and timestamped output under `data/daily` | T-1 | done | `npm run ipo:fetch` produced snapshots |
| T-3 | IPODATA-4 | Add deterministic parser, date-boundary, schema, and failure tests | T-1, T-2 | done | `npm run ipo:test`: 12 passed |
| T-4 | IPODATA-1 | Fetch and inspect an initial live snapshot | T-1, T-2 | done | Four open mainboard issues; source timestamps/JSON checked |
| T-5 | IPODATA-3 | Review and obtain separate approval for n8n mounts, Execute Command enablement, and workflow edit | T-1 through T-4 | blocked | Exact diff, negative tests, rollback |

No task changes the active workflow or shared Docker Compose without specific approval.
