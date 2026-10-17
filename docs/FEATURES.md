# Feature backlog

## IPODATA-1: Open mainboard IPO JSON

- **Priority:** high
- **Status:** implemented
- **Description:** Discover currently open mainboard IPOs and collect issue, subscription, unofficial GMP, business, financial, and valuation data with timestamps and provenance.
- **Acceptance:** Meets the schema and source requirements in [PRD](PRD.md) and [DATA_CONTRACT](DATA_CONTRACT.md); unavailable values remain explicit.
- **Dependencies:** none

## IPODATA-2: Manual VS Code generation

- **Priority:** high
- **Status:** implemented
- **Description:** Provide a documented command convenient to run manually from the VS Code terminal.
- **Acceptance:** One command creates a uniquely timestamped valid JSON file under `data/daily` and reports a clear failure if retrieval fails.
- **Dependencies:** IPODATA-1

## IPODATA-3: Existing n8n caller

- **Priority:** medium
- **Status:** blocked pending separate security/infrastructure approval
- **Description:** Let the existing scheduled IPO workflow call the same generator from its Docker runtime.
- **Acceptance:** Reviewed and approved Compose mounts, node policy, workflow structural diff, safe test, and rollback. Do not create a second schedule.
- **Dependencies:** IPODATA-1, IPODATA-2, explicit n8n/Docker approval

## IPODATA-4: Data correctness tests

- **Priority:** high
- **Status:** implemented
- **Description:** Deterministic tests cover filtering, normalization, unavailable values, file output, and failure behavior.
- **Acceptance:** Tests pass without live network dependency and live-source verification is separately recorded.
- **Dependencies:** IPODATA-1
