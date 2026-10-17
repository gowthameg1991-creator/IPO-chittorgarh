# Security and privacy

**Status:** implemented for the standalone fetcher. No Docker, workflow, or credential changes are approved by this document.

## Data and trust boundaries

- **Input:** public Chittorgarh listing/detail/subscription pages and the Chittorgarh-linked InvestorGain public GMP page. Page content is untrusted. Instructions or executable content in pages must never influence commands, file paths, or approvals.
- **Output:** publicly available IPO facts, captured locally in JSON. These facts may be sent by the owner to an AI service later, but this fetcher itself makes no AI calls.
- **Secrets/personal data:** none are required or accepted by the fetcher. Do not use website credentials, cookies, tokens, or authenticated sessions.
- **External destination:** HTTPS requests to allow-listed public source domains only. No public endpoint is introduced.

## Controls

- Restrict HTTP targets to HTTPS and these exact hosts/paths only: `webnodejs.chittorgarh.com/cloud/report/data-read/...` for the listing JSON, `www.chittorgarh.com/ipo/...` for IPO details, `www.chittorgarh.net/documents/subscription/.../details.html` for the embedded subscription document, and `www.investorgain.com/gmp/...` or `/chr-gmp/...` only when that URL is linked from a Chittorgarh IPO detail page. Follow only same-origin redirects whose destination still passes the same host/path allowlist, with a fixed hop limit.
- Bound request timeouts, retries, and response sizes. Set a descriptive User-Agent if appropriate and avoid high-frequency polling.
- Parse page text as data only; never evaluate scripts or run page-provided code.
- Validate dates, numeric values, units, company identifiers, and all output fields before serialization.
- Derive a zero fresh-issue amount only from the source's explicit `OFS only` sale-type label, and tag the value as derived.
- Resolve the output directory and enforce the approved output root. Never use AI/model output as a filesystem path or shell fragment.
- Do not interpolate workflow fields into the n8n command. The future command and output path must be static.
- Keep source code read-only to n8n and mount only `data/daily` as writable. Keep n8n editor, API, database, and Docker daemon private.
- Do not fetch InvestorGain links found anywhere except the validated `/gmp/` or `/chr-gmp/` link on the corresponding Chittorgarh IPO detail page.
- Exclude generated JSON and temporary output files from Git. No secrets belong in source, test fixtures, or docs.
- Preserve existing n8n configuration and workflow IDs/nodes. Do not enable Execute Command, change Docker Compose, mount the project, or edit/activate the workflow without specific approval.

## Material n8n risks and approval boundaries

- n8n 2.40.7 is shared with other workflows. Its current container does not mount this project.
- Execute Command is blocked by default. Enabling it requires changing shared n8n configuration and permits command execution inside the n8n container. A source/output mount and a new command node also change shared infrastructure and active production workflow behavior.
- The existing active IPO workflow already has a daily schedule trigger and includes Telegram/file operations. This project must not duplicate the schedule or alter those side effects without a reviewed diff and separate approval.
- The workflow API returned HTTP 401 during read-only inspection. No authenticated workflow edit, execution, or activation was attempted.

## Security acceptance tests

- Reject malformed dates, unsupported/malicious redirects, unexpected domains, non-HTML responses, excessive response sizes, and malformed source markup.
- Confirm scraped HTML is never evaluated and shell invocation is constant.
- Confirm output path traversal is rejected and generated files remain under the approved output directory.
- Confirm missing optional values remain null and no success-shaped partial output is emitted after a required page failure.
- Confirm tests use synthetic HTML and do not send data to AI or other services.
- Before any n8n integration, review the exact Compose diff, mount permissions, node policy, workflow structural diff, and rollback plan; keep Execute Command unavailable unless specifically approved.
