# ADR-002 — Publisher-Funded Zero-Key SSE LLM Gateway with Deferred Stream Commit, Alias Failover & Edge-Safe Quotas

- Status: ACCEPTED
- Date: 2026-12-08
- Owners: AI Gateway Lead, Security Lead
- Requirement/control IDs: `SYS-008`, `SYS-009`, `SYS-020`, `FR-010`, `FR-020`, `NFR-004`, `SEC-004`, `SEC-005`, `SEC-010`, `SEC-012`, `OPS-007`, `CTRL-06`, `CTRL-20`, `CTRL-35`
- Supersedes: None

## Context

Default non-technical visitors (Persona `P1` Arthur, `P2` Maya, `P3` Mateo) cannot register developer API keys prior to obtaining prescription savings guidance (`URS-001`). Cognizant MVP Profile 0.3 Tenet 3 supports `llm_router.publisher_funded: true`, calling `llm_router.base_url` without an `Authorization` header while switching to `byok_router` whenever a user adds a key. Stage 1 and Stage 2 reviews identified six critical gateway failure modes:
1. **Model Alias Drift:** Primary provider **Mozilla Otari** (`https://api.otari.ai/api/v1`) requires `alibaba/qwen3.8-flash`, whereas failover providers expect `qwen/qwen3.8-flash` (OpenRouter) or `gemini-2.5-flash` (Google Gemini OpenAI-compat);
2. **Premature `200 text/event-stream` Commit & Keepalive Blindness:** Flushing `200 OK` headers before the first valid JSON delta arrives causes `ERR_HTTP_HEADERS_SENT` when both primary and backup fail, while `: ping` comments or empty-role frames defeat the `4,000 ms` failover trigger;
3. **Mid-Stream Truncation & Disconnected Client Leaks:** TCP drops mid-JSON fragment or browser `"Cancel Waiting Turn"` clicks continue consuming publisher upstream tokens if `req.on("close")` never aborts the upstream `fetch()`;
4. **Proxy Buffering & Timeout Traps:** Missing `X-Accel-Buffering: no`, compression bypass, or Node's `300s` `requestTimeout` stall/corrupt SSE chunks, while pure in-memory daily spend counters reset on deploy;
5. **Preflight Masking `400 UNEXPECTED_CLIENT_AUTH_HEADER`:** Omitting `Authorization` from `OPTIONS /api/llm/v1/*` `Access-Control-Allow-Headers` turns deterministic `400` browser rejections into opaque CORS errors; and
6. **Direct-Route `X-Forwarded-For` Spoofing:** Trusting >1 proxy hop on `/api/llm/v1/*` enables per-IP quota bypasses (`20 req/min`, `150/day`, `60,000` tokens/day).

## Decision drivers

- Zero-key first-run inference with p95 TTFT `<= 2,200 ms` and `< 4,000 ms` pre-delta failover (`NFR-004`, `SYS-008`).
- Strict daily publisher spend cap (<= \$5.00/day equivalent persisted in MongoDB) and spoof-proof per-IP token ceilings (`SYS-020`).
- Complete BYOK credential isolation and deterministic browser-readable CORS errors (`SEC-004`, `SEC-005`).
- Unbuffered, line-framed OpenAI-compatible SSE streaming with instant client-disconnect upstream cancellation (`Tenet 3`, `FR-008`).

## Options considered

1. **Option A — Require Mandatory Visitor BYOK Only:** Fails `URS-001` and excludes non-technical older adults and caregivers.
2. **Option B — Uncapped Naive SSE Proxy with Immediate Header Flush & In-Memory Counter:** Breaks failover error responses, loses spend caps on restart, leaks tokens on client cancel, and risks wallet drain via `X-Forwarded-For` spoofing.
3. **Option C (Selected) — Origin-Gated Single-Model SSE Gateway with Two-Phase Deferred Header Commit, Line-Buffered Framing, Client-Abort Propagation, Model Alias Translation & MongoDB-Backed Global Quotas:** Resolves every reliability, security, and cost boundary.

## Decision

We adopt **Option C** in `services/api` (`LlmGatewayController`, `LlmGatewayService`, `ModelAliasTranslator`, `OtariLlmAdapter`, `BackupLlmAdapter`):
1. **CORS Preflight, Single-Model Allowlist & `Authorization` Gate:**
   - `differentiatedCorsMiddleware` runs globally **before** `express.json()` and `GlobalErrorHandler`, matching exact owned frontend origins (`CareBasket`, `CivicRx`, `GreenLeaf`) with `Vary: Origin` on all `/api/llm/v1/*` routes (`GET /models`, `POST /chat/completions`, `OPTIONS`).
   - `OPTIONS /api/llm/v1/*` responds `204 No Content` with `Access-Control-Allow-Methods: GET, POST, OPTIONS` and `Access-Control-Allow-Headers: Content-Type, Authorization, X-Correlation-Id` so browsers dispatch `POST` cleanly and receive deterministic `400 UNEXPECTED_CLIENT_AUTH_HEADER` JSON (never opaque CORS preflight failures) if an `Authorization` header is present.
   - `GET /api/llm/v1/models` returns strictly `alibaba/qwen3.8-flash`. `POST /api/llm/v1/chat/completions` restricts `model` to `"alibaba/qwen3.8-flash"`, rejects bodies `> 64 KB` (`413`) or `messages.length > 32` (`400`), and clamps `max_tokens <= 1,200`.
2. **Two-Phase Deferred SSE Header Commit & `4,000 ms` Alias Failover:**
   - `LlmGatewayController` keeps HTTP headers **uncommitted** while awaiting Otari's response headers and parsing UTF-8 line-buffered SSE frames up to `4,000 ms`.
   - SSE comment keepalives (`: ...`), blank lines, and empty framing chunks without non-empty `choices[0].delta` (`content`, `reasoning`, or `tool_calls`) are ignored during the failover window.
   - HTTP `200 text/event-stream; charset=utf-8` (with `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive`, compression bypassed, `req.setTimeout(0)`) is committed **only upon receiving the first valid JSON `data: {...}` delta chunk** from Otari or `BackupLlmAdapter`.
   - If Otari times out (`> 4,000 ms` pre-delta) or returns `429`/`5xx`, `LlmGatewayService` aborts Otari and invokes `BackupLlmAdapter`, translating `"alibaba/qwen3.8-flash"` via `ModelAliasTranslator` (`qwen/qwen3.8-flash` for OpenRouter, `gemini-2.5-flash` for Google Gemini, or `BACKUP_LLM_MODEL_OVERRIDE`). If both fail prior to commit, Express returns `502` JSON (`LLM_UPSTREAMS_UNAVAILABLE`) or `429` `text/plain` cleanly with allowlisted CORS headers.
3. **Mid-Stream Framing, Deadline & Client-Disconnect Cancellation:**
   - Once committed, `LlmGatewayService` forwards complete `\n`-delimited SSE lines only, enforces a `45,000 ms` stream deadline, emits `data: {"error":{"code":"LLM_STREAM_INTERRUPTED","message":"Upstream stream interrupted."}}\n\ndata: [DONE]\n\n` on mid-stream upstream drops, and wires `req.on("close")` / `res.on("close")` (when `!res.writableEnded`) directly to `upstreamAbortController.abort()` so cancelled turns stop upstream billing immediately.
   - Five consecutive primary failures open Otari's circuit breaker for `30 seconds`.
4. **Proxy-Verified Per-IP & MongoDB-Persisted Global Daily Quotas:**
   - `/api/llm/v1/*` resolves `clientIp` strictly from Express `req.ip` under `app.set("trust proxy", env.TRUST_PROXY_HOPS)` (`1` API ingress hop), ignoring spoofed `X-Forwarded-For` / `X-Forwarded-Client-Ip` headers.
   - `rate_limit_buckets` (`24h` TTL) enforces per-IP HMAC quotas (`20 req/min`, `150 req/day`, `<= 60,000` estimated tokens/IP/day) **and** atomic global daily spend tracking (`bucketKey: "llm:global:<UTC_YYYY_MM_DD>"`, surviving process restarts) capped at <= \$5.00/day, returning `429` (`Content-Type: text/plain; charset=utf-8`, `Retry-After: 60`) with CORS headers advising offline continuation or `byok_router`.
5. **Zero Prompt Retention & BYOK Coexistence:**
   - Logs omit message bodies and headers; `agent-manifest.json` configures distinct `byok_router` (`https://api.otari.ai/api/v1`) and `publisher_funded: true`.

## Security, privacy, reliability, cost, and portability consequences

- **Security & Privacy:** Prevents `X-Forwarded-For` wallet-drain bypasses and accidental client-key leakage while ensuring deterministic `400` browser diagnostics on `Authorization` misuse.
- **Reliability:** Eliminates `ERR_HTTP_HEADERS_SENT` crashes, keepalive failover stalls, proxy SSE buffering, and mid-stream partial-JSON corruption.
- **Cost & Portability:** Persisting `llm:global:<UTC_YYYY_MM_DD>` in MongoDB and aborting upstream fetches on `req.on("close")` strictly protect the <= \$5.00/day budget across restarts and visitor cancellations; standard OpenAI-compat interfaces keep backup providers hot-swappable via env vars.

## Validation and rollback/revisit trigger

- **Validation:** Integration tests verifying `OPTIONS` + `POST` `400 UNEXPECTED_CLIENT_AUTH_HEADER`, `403` on unknown `Origin`, `400` on alternate model ID, `429 text/plain` retaining CORS, `4,000 ms` Otari stall + `: ping`-only keepalive failover to OpenRouter/Gemini alias, double-provider failure returning clean `502` JSON, mid-stream abort triggering `LLM_STREAM_INTERRUPTED`, `req.on("close")` upstream abort propagation, and Spec §6 Checks 2 & 5.
- **Rollback / Revisit Trigger:** Adjust `BACKUP_LLM_MODEL_OVERRIDE` or daily spend env caps without code redeploy if upstream model IDs change or judging traffic surges.
