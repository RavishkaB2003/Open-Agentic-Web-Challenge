---
schema_version: 1
document_status: DRAFT
baseline_digest: null
---

# Service Levels and Observability — CareBasket Federated Ecosystem

| Journey/service | SLI | Target/window | Error budget | Source | Owner |
|---|---|---|---|---|---|
| Static 3-Origin CDN (`CareBasket`, `CivicRx`, `GreenLeaf` + public agent manifests/bridges) | HTTP 2xx availability & `< 200 ms` TTFB | `99.9%` / 30d | `43.2 min` / 30d | CDN edge probes & `check_partner.mjs` | Ops Lead |
| Express API (`services/api`: CivicRx REST, `/mcp`, Pharmacy OCC) | Successful non-5xx ratio & latency (`p95 <= 150 ms` CivicRx, `<= 300 ms` OCC hold) | `99.5%` / 30d | `3.6 hrs` / 30d | `/api/health/ready` & structured HTTP metrics | Backend Lead |
| Zero-Key LLM Streaming Gateway (`/api/llm/v1/chat/completions`) | Pre-commit TTFT (`<= 4,000 ms` Otari primary + failover success) | `99.0%` / 30d | `7.2 hrs` / 30d | `LlmGatewayService` failover/breaker counters | AI Gateway Lead |
| Live Pharmacist SSE Pickup Board (`/api/pharmacy/events`) | Post-commit SSE flush latency (`<= 150 ms` server flush; `< 500 ms` local / `<= 1,000 ms` WAN DOM) | `99.5%` / 30d | `3.6 hrs` / 30d | `SingleNodeSseBroker` metrics | Backend Lead |
| Deterministic Client Savings & Privacy Redactor | Local computation (`< 100 ms` savings, `< 50 ms` note redaction & local wipe) | `100%` offline parity | `0` PII egress tolerance | Playwright & `verify:unit` | Frontend Lead |

## Telemetry contract

- **Structured log schema & sensitive-field denylist:** Single-line JSON logs `{ timestamp, level, service, correlationId, route, statusCode, latencyMs, eventCode }` emitted to `stdout`. Strict denylist scrubs `authorization`, `pin`, `pinSalt`, `pinScryptHash`, `reservationCode`, `x-pharmacist-token`, `x-edge-proxy-secret`, `messages`, `prompt`, `content`, `apiKey`, and raw IP addresses (`CTRL-31`).
- **Correlation/trace propagation:** Incoming `X-Correlation-Id` (or generated UUID v4) attaches to all downstream MongoDB logs, upstream NIH/FDA/Otari calls, and error envelopes.
- **Metrics cardinality limits:** Metric labels strictly bounded to fixed enumerations (`routeTemplate`, `statusClass`, `upstreamProvider: otari|openrouter|gemini|rxnav|openfda`, `errorCode`); never label by `rxcui`, `reservationCode`, or `ipHmac`.
- **Trace & RUM sampling:** Zero client-side RUM or visitor tracking SDKs (`CTRL-16` `NOT_APPLICABLE`).
- **Release annotations:** Logs tag `appVersion` and `gitCommitSha` on boot.
- **Telemetry retention & access:** Aggregated logs retained `14` days on host platform, operator-only access.

## Alerts

| Alert | Severity | Threshold / Window | Owner | Runbook |
|---|---|---|---|---|
| API Readiness Failure | `SEV-1` | `/api/health/ready` non-200 for `2` consecutive 30s probes | Ops Lead | `docs/operations/INCIDENT_RESPONSE.md` |
| LLM Daily Budget Warning / Exhaustion | `SEV-2` | `llm:global:<UTC_DAY>` reaches `>= 80%` / `100%` of `\$5/day` cap | AI Gateway Lead | `docs/operations/INCIDENT_RESPONSE.md` |
| Otari Primary Circuit Breaker Open | `SEV-2` | Breaker open `> 5 min` (running on failover) | AI Gateway Lead | `docs/operations/INCIDENT_RESPONSE.md` |
| SSE Socket Saturation | `SEV-2` | Active SSE sockets `>= 170` (`85%` of `200` cap) for `2 min` | Backend Lead | `docs/operations/INCIDENT_RESPONSE.md` |
| PIN Lockout Spike Anomaly | `SEV-2` | `>= 20` `PIN_LOCKED_OUT` events in `5 min` | Security Lead | `docs/operations/INCIDENT_RESPONSE.md` |
| Sweeper Conservation Drift | `SEV-1` | Any `availableUnits < 0` or `reservedUnits != activeHoldsSum` on health audit | Data Lead | `docs/operations/BACKUP_RESTORE.md` |
