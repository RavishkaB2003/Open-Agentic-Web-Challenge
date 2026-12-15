---
schema_version: 1
document_status: DRAFT
baseline_digest: null
---

# Incident Response — CareBasket Federated Ecosystem

## Severity and roles

| Severity | Impact Example | Ack Target | Comms Cadence | Roles |
|---|---|---|---|---|
| `SEV-1` | Confirmed PII/PHI leakage across egress/logs, secret exposure in client bundle, `/api/health/ready` down `> 5m`, or negative/corrupted inventory | `15 min` | Every `30 min` | Incident Commander (Tech Lead), Security/Privacy Lead, Ops Lead |
| `SEV-2` | Both Mozilla Otari & failover LLM providers failing (`502`), daily LLM budget exhausted (`429`), SSE saturation `>= 85%`, or sustained PIN lockout DoS | `30 min` | Every `60 min` | Incident Commander, AI Gateway / Backend Lead |
| `SEV-3` | Single upstream degradation (`NIH RxNorm` / `openFDA` / `RxGuard Commons` timeout running in degraded `SEEDED_FALLBACK` mode) | `4 hrs` | Daily | On-call Engineer |
| `SEV-4` | Non-blocking cosmetic UI defect, documentation typo, or single expired test hold | Next business day | On closure | Module Owner |

## Process

1. **Detect and validate:** Triage via structured JSON logs (`X-Correlation-Id`), `/api/health/ready`, or alert trigger (`docs/operations/SLO.md`).
2. **Declare severity and open timeline:** Assign Incident Commander and record UTC timestamps in an incident log (zero raw secrets, PINs, or PII in timeline).
3. **Contain safely:**
   - *Secret or `X-Pharmacist-Token` leak:* Immediately rotate compromised environment variable (`OTARI_API_KEY`, `BACKUP_LLM_API_KEY`, `EDGE_PROXY_SECRET`, `IP_HMAC_SALT_SECRET`, or `DEMO_PHARMACIST_TOKEN`) and redeploy immutable artifact.
   - *Malicious or compromised external peer (`RxGuard Commons`):* Remove origin from `allowed_peers` in `apps/carebasket-web/agent-manifest.json`, rebuild `.network.json`, and promote immutable CDN update (`< 5 min`).
   - *Denial-of-wallet LLM abuse:* Lower daily global token cap or temporarily disable publisher gateway (`429 text/plain` directs visitors cleanly to deterministic savings board + optional BYOK).
4. **Preserve evidence and privacy:** Snapshot redacted logs and offending request metadata (`ipHmac`, `correlationId`, `errorCode`) — never store unredacted visitor prompts or keys.
5. **Mitigate/rollback/fail over:** Roll back to prior immutable CDN deployment / API container digest or execute `docs/operations/BACKUP_RESTORE.md` if MongoDB state is impacted.
6. **Verify recovery against SLOs:** Confirm `GET /api/health/ready === 200`, `verify:agent-networks`, `check_partner.mjs`, and `reconcileReservedUnitsFromHolds`.
7. **Communicate status and closure:** Notify project stakeholders and update README/status banner if user-facing degradation occurred.
8. **Complete blameless postmortem and corrective actions:** Record root cause, affected requirement/control IDs (`FR-*`, `SEC-*`, `CTRL-*`), regression test ID (`FND-###`), owner, and due date within `48 hours` of `SEV-1`/`SEV-2` resolution.
