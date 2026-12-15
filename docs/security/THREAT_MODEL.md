---
schema_version: 1
document_status: DRAFT
baseline_digest: null
---

# Threat Model — CareBasket Federated Prescription Savings Ecosystem

## Scope

- **Source commit/baseline:** `carebasket-agentic-web` pre-implementation baseline (`URS.md`, `SYSRS.md`, `SRS.md`, `SYSTEM.md`, `TENANCY.md`, `DATABASE_DESIGN.md`).
- **Assets and security objectives:**
  1. Visitor private health & financial context (`household_income`, `household_size`, `insurance_tier`, `allergyClassTags`, ephemeral pasted notes) — **Confidentiality** (never leaves browser `sly_data` / `useState`).
  2. Visitor optional BYOK API keys — **Confidentiality** (isolated in origin storage, never sent to publisher gateway or peers).
  3. Publisher-funded LLM API keys (`OTARI_API_KEY`, `BACKUP_LLM_API_KEY`) & daily spending cap (`<= \$5/day`) — **Confidentiality & Availability**.
  4. GreenLeaf Pharmacy inventory integrity (`availableUnits`, `reservedUnits`, OCC `version`) & pickup claim codes (`GL-XXXXXXXX` + `scrypt` 4-digit PIN) — **Integrity & Anti-DoS**.
  5. Cross-origin Neuro SAN agent execution integrity — **Prompt-Injection Containment & User-Owned Writes**.
- **Actors and trust assumptions:** Anonymous patients/caregivers (trusted within their own browser tab), external peer agentic websites (`RxGuard Commons` — **untrusted instructions** per MVP Profile 0.3 §5), remote internet callers probing public API/SSE endpoints (untrusted), pharmacy counter operators (`X-Pharmacist-Token` trusted only server-side).
- **Trust boundaries and entry points:** Browser tab (`sly_data` vault ↔ JS Egress Firewall ↔ Consent Card), Cross-Origin hidden iframe bridge (`bridge/action-bridge.html`), Cross-Origin top-level popup (`write-window.js` `window.top === window`), Express API ingress (`GlobalCorsMiddleware`, `EdgeProxyIpResolver`, `RateLimitGuard`, `AuthHeaderGate`, Zod `.strict()`), and MongoDB Atlas M0 TLS connection.
- **Excluded systems:** Real HIPAA EHRs, payment networks, insurance adjudication clearinghouses.

## Abuse-case register

| ID | Asset/flow | Threat | Preconditions | Impact | Prevent | Detect | Respond | Test |
|---|---|---|---|---|---|---|---|---|
| `THR-01` | Public SSE Board + Pickup PIN | Remote patient pickup lockout DoS via harvested `reservationCode` | Full code exposed on SSE board | Legitimate patient locked out at pharmacy counter | Broadcast only opaque `boardEntryId` + masked `GL-****XX`; scope 5-attempt 15m lockout to `(reservationCode, callerIpHmac)` + global ceiling `20`; non-destructive `stage-ready` separate | Alert on elevated `PIN_LOCKED_OUT` rate | Operator unlocks via `X-Pharmacist-Token` (`UNLOCK`) | `verify:api-matrix`, `ISO-06`, `ISO-07` |
| `THR-02` | External peer (`RxGuard`) → `CareBasket` | Indirect prompt injection silently mutating basket or forging CRUSE PII form | Unconfirmed `effect: "write"` or raw HTML CRUSE | Corrupted medication basket or phishing patient PII | `AgentWriteDiffGate` FIFO diff confirmation; `SpecialistWriteGuard` blocks specialist writes; `CruseFormSanitizer` strips PII fields & renders pure React JSX (`0` `dangerouslySetInnerHTML`) | Unit/E2E red-team payload tests | Refuse tool call `{ ok: false, errorCode }` | `verify:agent-networks`, `ISO-10`, `ISO-11` |
| `THR-03` | Outbound peer / MCP calls | Consent card `> 140`-char truncation hiding exfiltrated PII or `"Always allow"` bypassing firewall | Visitor clicks *Always Allow* or model emits verbose request | Silent PII exfiltration past preview | Dual-seam `EgressFirewallPolicy` wrapping `engine.requestConsent` pre-cache + `window.fetch` + bridge iframe `postMessage`; hard `<= 140`-char cap & pharmacology-safe PII/income scanner | `EGRESS_BLOCKED` structured browser alert | Fail closed before network contact | `verify:unit`, `verify:e2e`, `ISO-02`, `ISO-14` |
| `THR-04` | `/api/llm/v1/chat/completions` | Denial-of-wallet / `X-Forwarded-For` spoofing / BYOK key forwarding | Public gateway URL in `agent-manifest.json` | Publisher Otari budget exhausted or visitor key leaked | Model locked to `alibaba/qwen3.8-flash`; `TRUST_PROXY_HOPS=1`; `X-Edge-Proxy-Secret` only on `/mcp`; `<= 60,000` tokens/IP/day + global UTC cap; reject incoming `Authorization` (`400`) | Daily budget `>= 80%` alert | Return `429 text/plain` inviting optional BYOK; rotate keys if needed | `verify:http-integration`, `ISO-04`, `ISO-13` |
| `THR-05` | `write-window.js` popup | Clickjacking iframe embed or cross-origin caller hijacking reservation write | Missing `window.top` check or `callerOrigins: ["*"]` | Unauthorized reservation holds | Exact `callerOrigins: ["<CareBasket Origin>"]`; `window.top === window` guard; `COOP: unsafe-none` only on `/bridge/*` | Browser console & E2E framing tests | Fail closed with blank security notice | `verify:e2e`, `ISO-05`, `ISO-09` |
| `THR-06` | `POST /api/pharmacy/reservations` | Concurrent double-spend, deadlock, or `Idempotency-Key` cross-hold replay | Concurrent holds on same SKUs or replayed keys | Negative inventory or forged replay | Ascending `rxcui` lock order + explicit `3s` MongoDB tx OCC (`409`); `JCS({method, canonicalPath, ifMatchVersion, body})` `requestHash` + `leaseToken` fencing (`422` mismatch) | `OCC_VERSION_CONFLICT` metrics + conservation invariant check | Return `409` with fresh `currentResource` | `verify:http-integration`, `verify:integration` |
| `THR-07` | `scrypt` PIN verification & SSE | CPU/RAM threadpool exhaustion (`scrypt` 16MB/hash) or SSE socket exhaustion | Burst bad-PIN or idle SSE connections | API OOM or FD exhaustion | Check hold existence & lockout BEFORE bounded `BoundedSemaphore(4)` `scrypt`; cap SSE at `200` global / `5` per IP + `65_536` byte slow-socket eviction | SSE saturation `>= 85%` & `503` metrics | Shed excess with `503`/`429` | `verify:http-integration` |
| `THR-08` | `X-Pharmacist-Token` & Secrets | Secret leakage into Vite client bundle or server logs | Accidental `VITE_` prefix or raw request logging | Full counter override compromise | Never prefix server secrets with `VITE_`; static secret scan in CI + `verify:security`; strict log redaction denylist | CI bundle grep & `verify:security` | Immediate secret rotation (`INCIDENT_RESPONSE.md`) | `verify:security`, `ISO-08` |

## Risk treatment

| Threat ID | Likelihood | Impact | Owner | Treatment | Residual Risk | Review Date |
|---|---|---|---|---|---|---|
| `THR-01`..`THR-08` | Medium–High | High–Critical | Security Lead | Mitigated via deterministic code controls & automated CI tests above | Low (client-side XSS on same origin remains bounded by strict CSP + zero third-party scripts; accepted per MVP Profile 0.3 §4 threat boundary) | `2027-01-10` |
