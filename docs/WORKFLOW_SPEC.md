# Workflow specification and integration boundary

## Deployed workflow baseline (read-only)

- **Name:** IPO Watch – Gowtham's Publisher
- **Status:** active at preflight.
- **Relevant trigger:** `Daily 12:00 IST` (`n8n-nodes-base.scheduleTrigger`).
- **Execute Command nodes:** none in the published workflow at preflight.
- **Access evidence:** read-only `n8n list:workflow` and a published export through the local container CLI. The authenticated REST endpoint returned HTTP 401.
- **Change status:** no node, connection, workflow, credential, or activation state has been changed by this project.

This is a limited integration baseline, not a full node-by-node deployed workflow specification. Workflow connections and node parameters are intentionally not replicated here because the approved work is a standalone data fetcher and no workflow edit has been approved. For deployed behavior, the live workflow remains authoritative.

## Proposed future interaction (not deployed)

After separate approval, the existing schedule could invoke the static JSON generator using an Execute Command node. This requires a narrow read-only source mount, a separate writable output mount, an available parser dependency in the container, and enabling a node that n8n blocks by default. The active workflow would also need a reviewed structural diff. No such changes are authorized by this document pack.
