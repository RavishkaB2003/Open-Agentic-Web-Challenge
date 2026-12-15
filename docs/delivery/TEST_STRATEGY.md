---
schema_version: 1
document_status: DRAFT
baseline_digest: null
---

# Test Strategy — CareBasket Federated Prescription Savings Ecosystem

## Quality risks and profiles

| Risk/requirement | Test level | Environment | Data | Tool/script | Evidence | Owner |
|---|---|---|---|---|---|---|
| Privacy firewall (`<= 140c`, PII, pharmacology-safe) & JCS SHA-256 (`SEC-001`, `PRIV-006`) | Unit / property | Local / CI | Synthetic clinical strings | `pnpm verify:unit` (`node --test`) | `artifacts/<run>/unit.json` | Security Lead |
| Cognizant Neuro SAN networks, `CALL_BUDGET < 16k`, bridge CORS, Spec §6 (`SYS-001`..`009`) | Contract & interop | Local 3-host loopback / CI | Seeded synthetic catalog | `pnpm verify:agent-networks` (`build_network.mjs --check`, `check_partner.mjs`, `verify-spec-s6.mjs`) | `artifacts/<run>/agent-networks.json` | Agentic Lead |
| MongoDB `$jsonSchema`, ESR `IXSCAN`, OCC `409`, leased `Idempotency-Key` (`FR-022`..`024`) | Integration & concurrency | Ephemeral MongoDB 7 replica set | Deterministic 44-drug seeds | `pnpm verify:schema`, `pnpm verify:http-integration`, `pnpm verify:api-matrix` | `artifacts/<run>/http-integration.json` | Data Lead |
| Zero-Key LLM SSE deferred commit, alias failover, `400` auth reject, `429` budget (`FR-020`, `SEC-004`) | Real HTTP integration | Local / CI with stub LLM upstream | Synthetic non-PII turns | `pnpm verify:http-integration` | `artifacts/<run>/llm-gateway.json` | Backend Lead |
| Cross-origin `write-window.js`, masked SSE `< 500ms`, `375px` `200%` zoom, WCAG 2.2 AA (`FR-005`, `FR-017`..`018`) | E2E & accessibility | 3-origin loopback + Playwright + `axe-core` | Synthetic Care Packs | `pnpm verify:e2e`, `pnpm verify:ui-boundary` | `artifacts/<run>/e2e-report/` | QA / UI Lead |
| Header matrix (`COOP`/`CORP`/CSP3), zero bundled secrets, indirect prompt injection (`SEC-007`, `SEC-009`, `ISO-01`..`14`) | Security & abuse | Local / CI (`RULES_OF_ENGAGEMENT.md`) | Synthetic red-team payloads | `pnpm verify:security` (`verify-headers.mjs`, `pnpm audit`) | `artifacts/<run>/security.json` | Security Lead |
| Atlas M0 `mongodump` / `mongorestore` & inventory conservation (`CTRL-34`) | DR restore drill | Ephemeral MongoDB target | Seeded + active holds | `scripts/db-restore-drill.mjs` | `artifacts/<run>/dr-drill.json` | Ops Lead |

### Six-tier verification mapping

| Tier | Scope | Primary evaluator | Named check IDs |
|---|---|---|---|
| 1. Unit | Domain entities (`MoneyCents`, `RxCui`, `ClaimCode`), `EgressFirewallPolicy`, `CruseFormSanitizer`, isolated `@carebasket/ui-kit` components | QA Evaluator / Code Evaluator | `verify:unit`, `verify:type` |
| 2. Integration | Real HTTP boundary, ephemeral DB migrations, OCC (`409`), `Idempotency-Key`, contract compat, LLM deferred SSE failover | QA Evaluator | `verify:http-integration`, `verify:schema`, `verify:api-compat` |
| 3. System (E2E) | Full 3-origin journeys, `ui-harness/` vs. production UI parity, `write-window.js` popup -> live SSE masked pickup board & stale-state refresh | QA Evaluator / UI Evaluator | `verify:e2e`, `verify:ui-boundary`, `verify:agent-networks` |
| 4. Functional | `FR-001`..`FR-024` acceptance criteria, `R1`..`R6` role-permission default-deny, `ISO-01`..`ISO-14` cross-origin isolation | QA Evaluator | `verify:api-matrix` |
| 5. Non-Functional | Latency (`p95`), Atlas M0 `<= 100 ops/sec` bounds, SAST/dependency audit/secrets scan, `axe-core` WCAG 2.2 AA accessibility | Performance & Security Evaluators | `verify:security`, `verify:build` |
| 6. Regression | Downstream module compatibility, live NIH RxNav seed verification (`44/44`), and historical `FND-###` reproduction checks | QA Evaluator | `verify:unit`, `verify:http-integration`, `verify:e2e` |

## API operation coverage when applicable

Maintain a machine-readable inventory and test matrix (`services/api/tests/api-matrix.test.mjs`) covering every Express REST, SSE, and `/mcp` operation across:

`route/operation x method x role x tenant x resource state x input class x expected status/error x persisted side effect x returned data origin`

Map every declared operation to positive, unauthenticated, unauthorized, cross-origin/cross-tenant, Zod `.strict()` validation, not-found/OCC `409`/rate-limit `429`, dependency-failure (`NIH`/`FDA`/`Otari` down), concurrency/idempotency (`202 pending`, `422` payload mismatch, `E11000`), and cleanup cases. A single happy path or one method cannot satisfy an endpoint with multiple operations.

## Dependency fidelity and real boundaries

Evidence labels each dependency as real, emulator, fake, stub, or mock. When an API uses a database, integration evidence must exercise the real HTTP boundary against a migrated ephemeral database with synthetic data and a verified reset. Direct handler/function tests are useful unit/contract tests, but are not sole evidence for middleware, sessions, identity, authorization, schema, transactions, persistence, or wire serialization.

Use the named project checks in `.agents/project/STACK.md` for migration/schema validation, generated database/client type drift, operation-matrix reconciliation, and real-boundary integration. Exact vendor commands belong only in the approved project profile.

Inject timeout, dependency outage, authorization denial, schema mismatch, and null/empty-result cases. Prove production code returns the approved typed error or degraded contract, never fixture data, mock identity, or fabricated
success.

## Environment safety

Tests assert `NODE_ENV === "test"` and refuse any `MONGODB_URI` pointing to production Atlas before running mutations. Ephemeral databases are torn down after every integration run; live third-party origins (`RxGuard`, NIH, FDA, Otari) are never fuzz-tested (`docs/security/RULES_OF_ENGAGEMENT.md`).

## Coverage and reliability

- Critical-path coverage (`>= 90%` branch coverage on `@carebasket/privacy-firewall`, `ReservationHoldService`, `PinVerificationPolicy`, `LlmGatewayService`, and `IdempotencyLeaseCoordinator`; `>= 80%` overall domain/service coverage).
- Flake budget: `0` uninvestigated retries; maximum total CI verification duration `<= 8 minutes`. A retry cannot convert a flaky test into an unexplained PASS.

## Evidence

Every result records source commit, artifact digest, tool version, scenario, configuration, exit status, timestamp, and evidence path under `artifacts/<run-id>/`.
