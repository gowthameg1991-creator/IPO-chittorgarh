# Product requirements: Mainboard IPO JSON snapshots

**Status:** approved; standalone generator implemented. n8n integration remains out of scope pending separate approval.

## Problem

The user wants a repeatable, structured source file for recreating a daily IPO Watch image with ChatGPT. Manually transcribing the live IPO website is error-prone and loses provenance and timestamps.

## Goal

Fetch currently open Indian mainboard IPOs from Chittorgarh and create a JSON snapshot suitable for manual review and later use as image-generation input.

## Users

- The project owner, running the generator manually from VS Code.
- The owner's existing n8n IPO workflow, after a separately approved integration.

## Functional requirements

1. Discover open mainboard IPOs dynamically from the mainboard listing. Do not hard-code issue names.
2. Include only issues open as of capture time in India Standard Time.
3. Collect available issue dates/status, issue price and band, unofficial GMP, issue size and fresh issue/OFS split, lot size and one-lot investment, subscription total and category split, company/sector summary, financial statements and source-backed valuation/fundamental data.
4. Keep reported periods, units, as-of times, source URLs, capture time, and the calculation basis for any derived ratios or CAGRs.
5. Represent unavailable fields as `null` with an availability note; do not infer or fabricate values.
6. Write a uniquely timestamped JSON file under `data/daily`, avoiding same-day overwrites.
7. Support an explicit CLI command for manual VS Code use and a static invocation suitable for a future n8n Execute Command node.
8. Cover normalization, open-window filtering, serialization, and missing-field behavior with deterministic tests that do not depend on the live site.

## Non-functional requirements

- Public-page collection only; no sign-in, credential use, form submissions, applications, or paid services.
- Bounded page navigation, request timeouts, and clear failure reporting. A source failure must not produce a success-shaped partial file.
- Preserve previous snapshots. Write a complete temporary file and rename it into place only after successful serialization.
- Keep generated snapshots local and out of source control by default.

## Acceptance criteria

- A manual VS Code workflow runs one documented command and produces valid JSON in `data/daily`.
- JSON identifies capture timestamp/timezone, source page(s), each issue's current status, and the source/as-of information for time-sensitive fields.
- Tests demonstrate that open, closed, and upcoming issues are classified correctly around the opening/closing boundaries and that unavailable values remain explicit.
- A current live run produces an inspectable initial snapshot with no fabricated fields.
- n8n integration instructions are exact for the verified container, and no shared Docker/workflow change occurs without separate approval.

## Out of scope

- Creating the infographic or sending/publishing it to Telegram, WhatsApp, ChatGPT, or another service.
- Investment recommendations or claims that GMP predicts listing performance.
- Activating, editing, or otherwise changing the existing n8n workflow or its Docker deployment in this project stage.
- Scheduling a separate Windows cron/Task Scheduler job; the owner wants the existing n8n schedule to be the trigger.
