# ADR-004 — Cross-Origin Top-Level Write Window, Sorted-RxCUI OCC, Fenced-Lease Idempotency & Backpressure-Hardened Masked SSE

- Status: ACCEPTED
- Date: 2026-12-08
- Owners: Transactions Lead, Backend & Realtime Ops Squad
- Requirement/control IDs: `SYS-012`, `SYS-013`, `SYS-014`, `SYS-015`, `SYS-017`, `SYS-021`, `FR-017`, `FR-018`, `FR-022`, `FR-023`, `FR-024`, `SEC-002`, `SEC-003`, `PRIV-005`, `PRIV-007`, `CTRL-02`, `CTRL-12`, `CTRL-23`, `CTRL-39`, `CTRL-40`, `CTRL-41`
- Supersedes: None

## Context

Completing a cross-origin prescription reservation from `CareBasket` (Origin 1) on `GreenLeaf Community Pharmacy` (Origin 3) and synchronizing the live Pharmacist Pickup Board presents seven subtle distributed-systems and security hazards identified across Stage 1 and Stage 2 Opposition analyses:
1. Collecting PINs in `CareBasket`/chat leaks secrets to third-party origins/LLMs; default `COOP` or `/bridge/*` `frame-ancestors 'none'` breaks `window.opener` and hidden frames; and asking an LLM to pass `clientAttemptId` + 6 items (`expectedVersion`, prices) inside `<= 140` chars causes `EGRESS_TOO_LONG` overflow and LLM UUID collisions;
2. Dropping `postMessage` or hitting the 3-minute timeout produces an `"unknown"` outcome requiring zero automatic retries and safe capability recovery;
3. Concurrent multi-item holds across unsorted `rxcui` arrays trigger MongoDB WiredTiger AB/BA `WriteConflict` (`code 112`) errors;
4. Unfenced `15s` `IN_FLIGHT` idempotency leases allow a stalled Request 1 to delete Request 2's reclaimed lease or crash with `E11000` if `pickup_reservations` commits before `idempotency_records` updates outside the transaction; furthermore, `by-idempotency` returning `{ found: false }` while Request 1 is still `IN_FLIGHT` invites duplicate submissions;
5. Incrementing PIN lockout counters inside an aborted transaction rolls failed-attempt defenses back to zero, while unbounded `crypto.scrypt` (`~16 MB`/op) invites threadpool/RAM exhaustion DoS;
6. Reverse-proxy buffering, Express compression, Node's `300s` default `requestTimeout`, and slow half-open sockets corrupt or drop SSE `GET /api/pharmacy/events` streams; and
7. Non-browser `Origin` spoofing on `stage-ready` requires tight throttling and clear provenance metadata alongside full-code+PIN / operator boundaries.

## Decision drivers

- Zero-model-PII cross-origin pickup PIN capture with preserved `window.opener` (`COOP: unsafe-none`), `window.top === window`, and iOS synchronous `window.open()` (`PRIV-005`, `SYS-017`).
- Browser-minted CSPRNG `clientAttemptId` (`crypto.randomUUID()`) decoupled from LLM arguments and `<= 140`-char partner strings (`SYS-013`, `FR-024`).
- Deadlock-free ACID multi-item stock integrity, fenced `leaseToken` atomic idempotency, and non-rolled-back `scrypt`-bounded PIN defenses on MongoDB Atlas M0 (`SYS-014`, `SEC-003`).
- Unbuffered, timeout-exempt, backpressure-bounded masked SSE synchronization (`streamEpoch-seq`, `<= 150 ms` p95 flush, `< 500 ms` local DOM render, `SYS-015`).

## Options considered

1. **Option A — LLM-Generated UUIDs, Unfenced Leases, Transactional PIN Counters & Unhardened Multi-Node SSE:** Suffers UUID collisions, `> 140`-char egress blocks, `E11000` split-brain crashes, rolled-back PIN lockouts, `300s` SSE drops, and multi-replica SSE split-brain.
2. **Option B — Blocking Single-Request Global Locks Outside MongoDB:** Fails Atlas M0 concurrency and introduces stale lock starvation.
3. **Option C (Selected) — Bridge-Injected `clientAttemptId` + Top-Level `write-window.js` (`COOP: unsafe-none`) + Sorted-`rxcui` OCC + `leaseToken`-Fenced Atomic-Tx Idempotency + Non-Transactional `scrypt`-Bounded PIN Lockout + Hardened Single-Active-Node SSE:** Resolves every concurrency, transport, and security flaw deterministically.

## Decision

We adopt **Option C**:
1. **Top-Level `write-window.js` (`COOP: unsafe-none`) & Bridge-Injected `clientAttemptId`:**
   - `CareBasket` (Origin 1) sends `COOP: same-origin-allow-popups`; `GreenLeaf`'s `/bridge/*` sends `COOP: unsafe-none`, `CORP: cross-origin`, zero `X-Frame-Options`, and an explicit replacement CSP excluding `frame-ancestors`.
   - `CareBasket` delegates to `greenleaf_pharmacy` strictly via compact `rxcui x qty` strings (`<= 140` chars even for 6 items) over Cognizant's `action-bridge.html` + `setActionWindowPrompt` (Path A), or directly via the Guided Visual UI *"Reserve at GreenLeaf"* button launching `public/bridge/reserve-popup.html` via `WriteWindowLauncher` (Path B). Before launching either path, `@carebasket/runtime-bridge` **always overwrites/mints `clientAttemptId = crypto.randomUUID()`** in browser JS and records it immediately in `unknownOutcomeSlice` (invoking synchronous zero-`await` `window.open()` inside the visitor's click handler).
   - `write-window.js` (with `write-window-client.ts`, `write-window-view.ts`, and static `public/bridge/write-window.css`) enforces `callerOrigins: ["<CareBasket Origin>"]` (never `"*"`) and `window.top === window`, validates `POST /api/pharmacy/quotes`, locks `submitting` before `await`, collects 4-digit PIN + optional initials solely on `GreenLeaf`, submits `Idempotency-Key: clientAttemptId`, differentiates pre-submit close (`cancelled`) from post-submit drops (`unknown`), and polls `202 pending: true` cleanly.
2. **Sorted-`rxcui` ACID OCC & `leaseToken`-Fenced Atomic Idempotency:**
   - `IdempotencyLeaseCoordinator` acquires/reclaims an `IN_FLIGHT` record with a CSPRNG **`leaseToken` (UUID v4)**, resource-scoped `requestHash` (`method + canonicalPath + ifMatchVersion + body`), and `leaseExpiresAt = now + 15,000 ms` (verifying `requestHash` during expired-lease takeover). On **all** post-lease `4xx`/`5xx` errors across both Protocol 1 and Protocol 2, `releaseLeaseOnFailure` predicates `{ scopedKey, state: "IN_FLIGHT", leaseToken }` so retries never wedge for 15s.
   - `MongoSessionTransactionManager.withTransaction` drives an explicit `session.startTransaction` / `commitTransaction` / `abortTransaction` loop (`maxConflictRetries = 2` within `3,000 ms`, banning `session.withTransaction()`'s 120s driver loop), throwing `TransactionConflictExhaustedError` on exhausted transient conflicts (`code 112`) so Layer 2 use cases populate fresh post-abort `currentResource` snapshots in `409 OCC_VERSION_CONFLICT`.
   - `HoldTransactionRunner` rejects duplicate `rxcui` lines (`400`), locks `pharmacy_inventory` in ascending `rxcui` order inside explicit transaction, persists `requestHash` on `pickup_reservations` (allowing `24h–96h` post-TTL replay verification), updates `idempotency_records` `IN_FLIGHT -> COMPLETED` **atomically inside the same transaction**, and discriminates `E11000` by `err.keyPattern` (re-minting `ClaimCode` on code collision vs releasing lease and replaying/`422` on `clientAttemptId`). Likewise, `StageBoardReadyUseCase` updates `pickup_reservations` via `stageReadyWithOcc(..., tx)` and completes `idempotency_records` atomically inside explicit transaction (`[DATABASE_DESIGN.md](../../database/DATABASE_DESIGN.md)`).
   - `GET /api/pharmacy/reservations/by-idempotency/:clientAttemptId` checks `idempotency_records` on miss and returns `202 Accepted` `{ found: false, pending: true, status: "IN_FLIGHT", retryAfterMs: 2000 }` ONLY while `leaseExpiresAt > now`.
3. **3-Tier CAS Expiry Sweep, Bounded `scrypt` Semaphore & Non-Rolled-Back PIN Lockouts:**
   - `ReservationExpirySweeper` restores expired holds (`RESERVED|READY_FOR_PICKUP -> EXPIRED`) at boot, every `60 seconds`, and lazily on read/patch (`purgeAt = expiresAt + 72h`), emitting post-commit `reservation.updated` & `inventory.updated` SSE events.
   - `UpdateHoldStatusUseCase` enforces unconditional lazy expiry (`now >= expiresAt` even for `CANCELLED`) before running `crypto.scrypt` (`N=16384, r=8, p=1`), bounds `scrypt` behind a max-`4`-concurrency async semaphore, persists failed PIN counts via **non-transactional atomic aggregation-pipeline `findOneAndUpdate`** (explicitly preserving active `lockedUntil > now` windows under concurrency and returning `PinAttemptOutcome`), and prunes/caps `pinLockoutsByIp` at `<= 100` active entries per document.
   - `PATCH /api/pharmacy/board/:boardEntryId/stage-ready` remains strictly non-destructive (`RESERVED -> READY_FOR_PICKUP` only), enforces `Idempotency-Key`, `If-Match`, and `10 req/min` IP HMAC throttling, and tags `stagedBy: "BOARD_VIEWER" | "PHARMACIST_OPERATOR"`.
4. **Hardened Single-Active-Replica Masked SSE (`streamEpoch-seq`):**
   - `GET /api/pharmacy/events` emits `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`, bypasses compression, calls `res.flushHeaders()` immediately, sets `req.setTimeout(0)` / `res.setTimeout(0)`, sends `15s` heartbeats, tracks `streamEpoch-seq` in a 5-min ring buffer (forcing `event: snapshot` on miss), cleans listeners on `req.on("close")` / `res.on("error")`, caps sockets (`5` per IP HMAC, `200` global), and drops slow sockets (`res.writableLength > 65_536`).

## Security, privacy, reliability, cost, and portability consequences

- **Security & Privacy:** Eliminates LLM UUID collisions, PIN lockout rollback/DoS vulnerabilities, `scrypt` threadpool exhaustion, and public code exposure (`GL-****XX` only on board/SSE).
- **Reliability:** Eliminates `IN_FLIGHT` split-brain crashes, duplicate-attempt races on `by-idempotency`, AB/BA deadlocks, proxy SSE buffering, and `300s` Node idle disconnects.
- **Cost & Portability:** Fits comfortably inside single-active-replica Node 22 + MongoDB Atlas M0 (`maxPoolSize: 10`, `< 150 MB`) using standard Web/MongoDB primitives.

## Validation and rollback/revisit trigger

- **Validation:** Concurrency tests firing inverted `[A, B]` vs `[B, A]` parallel reservations (`201` + `409 OCC_VERSION_CONFLICT`), fenced `leaseToken` reclaim & atomic `IN_FLIGHT -> COMPLETED` tx tests, `202 pending: true` `by-idempotency` race test, non-rolled-back PIN lockout + max-`4` `scrypt` semaphore test, 3-tier CAS expiry sweep test, dual-browser `< 500 ms` SSE + `300s+` socket keepalive + slow-socket drop tests, `ISO-05`–`ISO-08`, and `UAC-014`/`UAC-016`.
- **Rollback / Revisit Trigger:** Enable MongoDB Change Streams (`watch()`) or Redis Pub/Sub plus distributed MongoDB sweeper leasing prior to scaling `services/api` beyond `replicas: 1`.
