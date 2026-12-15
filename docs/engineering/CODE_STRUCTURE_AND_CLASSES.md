---
schema_version: 1
document_status: RECONCILED
document_id: CB-ENG-CLASSES-001
stage: stage-3
---

# Code Structure, OOP/Functional Classes & Module Architecture (`CB-ENG-CLASSES-001`)

## 1. Document Control & Upstream Invariant Alignment

| Field | Value |
|---|---|
| **Document ID** | `CB-ENG-CLASSES-001` |
| **Companion Reusability Spec** | [REUSABILITY_GUIDE.md](./REUSABILITY_GUIDE.md) (`CB-ENG-REUSE-001`) |
| **Target Ecosystem** | CareBasket Federated Prescription Savings Ecosystem (`carebasket-federated-ecosystem`) |
| **Upstream Reconciled Baselines** | [URS.md](../specifications/URS.md) (`CB-SPEC-URS-001`), [SYSRS.md](../specifications/SYSRS.md) (`CB-SPEC-SYSRS-001`), [SRS.md](../specifications/SRS.md) (`CB-SPEC-SRS-001`), [SYSTEM.md](../architecture/SYSTEM.md) (`CB-ARCH-SYS-001`), [DATA_MODEL.md](../architecture/DATA_MODEL.md), [DATABASE_DESIGN.md](../database/DATABASE_DESIGN.md) (`CB-DB-DESIGN-001`), [TENANCY.md](../architecture/TENANCY.md), [ADR-001](../architecture/adr/ADR-001-hybrid-cdn-mern-multi-origin-topology.md)–[ADR-004](../architecture/adr/ADR-004-cross-origin-write-window-occ-and-leased-idempotency.md), [DEBATE_LEDGER.md](../reviews/DEBATE_LEDGER.md) |
| **Normative Runtime Target** | Cognizant Worldwide Agentic Web MVP Profile 0.3 (`worldwide-agentic-web-mvp-0.3`) & `agentify-website` (`runtime/index.js` `boot` + `AssistantMount` + `action-bridge.html`) |
| **UI Boundary Configuration** | `.agents/project/ui-boundary.json` (`productionRoots`, `harnessRoots: ["ui-harness/"]`, zero forbidden markers/patterns) |
| **Dependency Injection Strategy** | Pure TypeScript constructor Dependency Injection across 4 modular sub-containers (`reflect-metadata`-free, zero IoC decorators) |

This finalized specification reconciles every Stage 1, Stage 2, and Stage 3 invariant into concrete monorepo directories, deterministic multi-entry Vite Rollup targets, strict 4-layer OOP Dependency Inversion classes in `services/api`, pure TypeScript/React 19 + vanilla Zustand + Cognizant `boot()`/`Engine` integration classes across the three web origins, and `<= 60–75 LOC` sub-decomposed modules engineered so every `/plan` vertical slice passes `git-pr-guard.mjs --strict` (`<= 100 LOC`, `<= 5` files including tests).

### 1.1 Reconciled Architectural Invariants Preserved

1. **Strict 4-Layer OOP Dependency Inversion & Pure Ports (`NFR-001`, `OPP-S2-012`, `OPP-S3-006`):** `Layer 1` (`http/`, `container/`) depends on `Layer 2` (`application/`) and `Layer 4` (`infrastructure/`) strictly for composition wiring; `Layer 2` depends strictly on pure `Layer 2` Port interfaces (`ITransactionManager` generic `<T>` over opaque `TxContext`, `ISseClientSink`/`ISseBroker` free of Express `req`/`res`, `ILlmProviderClient` returning `LlmStreamHandle` free of raw Web `Response`), `Layer 3` (`domain/`), and `@carebasket/contracts`; `Layer 3` imports zero runtime frameworks (`express`, `mongoose`, `mongodb`, `node:http`, `process.env`); `Layer 4` implements `Layer 2` Ports via explicit constructor parameters.
2. **Cognizant `boot()` Lifecycle, Dual-Path Write Window & Multi-Entry Vite Build (`OPP-S1-005`, `OPP-S2-004`, `OPP-S3-001`, `OPP-S3-003`):**
   - `site.ts` dynamically loads Cognizant's unmodified `runtime/index.js` (`boot("#agent-app", { originUrl, sandboxWorkerUrl })`) preserving OpenRouter/Otari OAuth PKCE callbacks, EU Otari routing (`otk_v1_eu_`), `onActionConfirm`, `setActionWindowPrompt`, and `[data-ns-slot="settings"]`, while exposing `AssistantMount` for `agentified.test.mjs`.
   - `GreenLeaf` supports both Cognizant's standard `bridge/action-bridge.html` agent path (`setActionWindowPrompt`) AND CareBasket's direct non-LLM human storefront launch (`public/bridge/reserve-popup.html` + `WriteWindowLauncher`), unified through `WriteWindow.start(args, context)`'s async state machine (`submitting` lock, `sessionStorage` `clientAttemptId`, pre-submit Cancel vs post-submit `unknown` -> *"Check Hold Status"*).
   - Vite Rollup sets `preserveEntrySignatures: "strict"`, excludes `@carebasket/*` from `optimizeDeps`, registers vanilla Zustand stores eagerly at module load, and runs `tsc -b -> vite build -> build_network.mjs -> build_network.mjs --check -> root ui-boundary-guard --artifact`.
3. **Pre-`alwaysAllowed` `requestConsent` Interception, Race-Free Guards & Segregated Note State (`OPP-S3-002`, `OPP-S3-005`, `OPP-S3-009`):**
   - `TransportEgressInterceptor` wraps `engine.requestConsent` **before** `Engine`'s internal `alwaysAllowed` cache check, plus scoped `window.fetch` (`/mcp` & peer manifests with `6,000 ms` timeout, bypassing `/api/llm/*` and `byok_router`) and scoped hidden bridge `<iframe>` `postMessage` channels (eliminating non-existent `engine.dispatchToolCall` and avoiding global `MessageChannel` hooks that collide with React 19).
   - `SpecialistWriteGuard` uses per-invocation execution tokens (never a shared mutable stack raced across parallel tool calls), `AgentWriteDiffGate` queues writes into `CareBasketStore.pendingDiffQueue[]` via FIFO mutex, `CruseFormSanitizer` validates against `@carebasket/contracts/cruse` with normalized identifier + `title`/`description`/`password` scanning, and `NoteRedactorPanel` keeps `ephemeralNotePreview` & transient redaction state strictly in React component-local `useState` (never in `SlyDataVault`).
4. **Backend Resilience, Middleware Ordering, Complete Errors & Sub-Decomposed `<= 75 LOC` Modules (`OPP-S3-006`, `OPP-S3-007`, `OPP-S3-008`, `OPP-S3-011`):**
   - `LlmGatewayService` separates `clientDisconnectSignal` (`req.on("close")`) from `upstreamTimeoutSignal` (`4,000 ms` pre-delta) so visitor cancellations never trip Otari's `CircuitBreaker`, and gives `FailoverSseAdapter` its own breaker.
   - `RateLimitGuard` executes **before** `AuthHeaderGate` on `/api/llm/v1/*`; `AuthHeaderGate.extractOptionalPharmacistVerification` evaluates `X-Pharmacist-Token` conditionally for `PHARMACIST_OVERRIDE` (supporting operator PIN lockout resets); `EdgeProxyIpResolver` injects `IClock`; `stageReadyWithOcc` runs transactionally with `tx: TxContext`; `domain-error.ts` adds `403 PIN_INVALID` and splits `401 PHARMACIST_TOKEN_MISSING` / `403 PHARMACIST_TOKEN_INVALID`; and `ErrorBoundaryMiddleware` maps `express.json()` `SyntaxError` (`400`) & `entity.too.large` (`413`).

---

## 2. Monorepo Workspace Layout & Build Pipeline

### 2.1 Complete Repository Directory Tree

All production UI files sit strictly inside declared `productionRoots` containing zero path segments matching `.agents/project/ui-boundary.json` `forbiddenInProductionPathPatterns` (`demo`, `demos`, `mock`, `mocks`, `__mocks__`, `fixture`, `fixtures`, `__fixtures__`, `harness`, `ui-harness`, `stories`, `playground`, `sandbox`), zero `forbiddenInProductionMarkers` (`@ui-harness`, `NON_PRODUCTION`, `data-demo`, `data-harness`), and zero `warnInProductionPatterns` literals (`John Doe`, `Jane Doe`, `@example.com`, `lorem ipsum`, `Acme Corp`). Seed datasets sit under `services/api/src/seeds/`, test doubles under `*/tests/doubles/`, and non-production UI galleries exclusively under `ui-harness/`.

```text
carebasket-federated-ecosystem/
|-- package.json                          # Root pnpm scripts (build, verify:*, dev, seed)
|-- pnpm-workspace.yaml                   # packages/*, apps/*, services/*
|-- tsconfig.base.json                    # strict: true, noImplicitAny: true, NodeNext / Bundler defaults
|-- .env.example                          # Empty placeholders (MONGODB_URI, OTARI_API_KEY, BACKUP_LLM_API_KEY, IP_HASH_PEPPER, EDGE_PROXY_SECRET, DEMO_PHARMACIST_TOKEN)
|-- .gitignore                            # Ignores .agentic-dev-cache/, dist/, node_modules/
|-- .agents/                              # Control plane & ui-boundary.json
|-- packages/
|   |-- contracts/                        # @carebasket/contracts (Strict Zod .strict() schemas + static RxCUI enums)
|   |   |-- package.json
|   |   |-- tsconfig.json
|   |   `-- src/
|   |       |-- index.ts
|   |       |-- common.ts                 # ErrorEnvelope, ErrorCode, UuidV4, SEEDED_CATALOG_RXCUIS, SEEDED_INVENTORY_RXCUIS
|   |       |-- drugs.ts                  # FplBracket, InsuranceTier, AllergyClassTag, DrugCatalogItem, Subsidy DTOs
|   |       |-- pharmacy.ts               # Quote, Reservation, PublicBoardEntry, IdempotencyLookupResponse, SSE DTOs
|   |       |-- llm.ts                    # LlmChatCompletionRequest, ModelAliasMap
|   |       |-- mcp.ts                    # JsonRpcRequest/Response, CivicRx MCP tool schemas
|   |       |-- agent-actions.ts          # website_* / bridge action schemas, PendingDiffProposal, WebsiteActionResult
|   |       |-- cruse.ts                  # Choice, Report, Table, Form, SanitizedCrusePresentation schemas (OPP-S3-009)
|   |       `-- receipt.ts                # PrivacyLedgerEntry, SignedPrivacyReceipt, ConsentDecision
|   |-- privacy-firewall/                 # @carebasket/privacy-firewall (dependencies: {} — ZERO runtime deps!)
|   |   |-- package.json                  # dependencies: {}; @carebasket/contracts in devDependencies ONLY
|   |   |-- tsconfig.json
|   |   |-- src/
|   |   |   |-- index.ts
|   |   |   |-- pii-pattern-scanner.ts    # <=65 LOC: Dosage/botanical masks, street/SSN/MRN/DOB/email/phone, span check
|   |   |   |-- compact-query-formatter.ts# <=45 LOC: Canonical <=140c templates (RXGUARD, CIVICRX, GREENLEAF)
|   |   |   |-- egress-firewall-policy.ts # <=65 LOC: <=140c gate, JSON AST contextJsonKeys RxCUI exemption
|   |   |   |-- clinical-note-redactor.ts # <=65 LOC: Transient <=50ms redactor + extracted spans (0 bytes persisted)
|   |   |   |-- fpl-bracket-normalizer.ts # <=40 LOC: Local income+size -> 5 coarse FPL brackets
|   |   |   `-- jcs-receipt-signer.ts     # <=65 LOC: RFC 8785 (JCS) canonicalizer + Web Crypto SHA-256
|   |   `-- tests/
|   |       |-- privacy-firewall.test.mjs
|   |       `-- contract-parity.test.mjs  # Proves structural type parity against @carebasket/contracts
|   |-- runtime-bridge/                   # @carebasket/runtime-bridge (Drives unmodified /runtime/index.js)
|   |   |-- package.json                  # Exports "." AND lightweight "./action-adapter" (OPP-S3-010)
|   |   |-- tsconfig.json
|   |   |-- src/
|   |   |   |-- index.ts
|   |   |   |-- action-adapter.ts         # Lightweight subpath: re-exports StoreBridgeRegistry, zustand-action-adapter, specialist-guard
|   |   |   |-- store-bridge-registry.ts  # <=35 LOC: Single named vanilla Zustand store registry
|   |   |   |-- zustand-action-adapter.ts # <=60 LOC: Sync store.getState() + non-throwing refusal wrapper
|   |   |   |-- engine-boot-adapter.ts    # <=60 LOC: Dynamic import(originUrl/runtime/index.js) boot, OAuth/settings, setActionWindowPrompt
|   |   |   |-- runtime-session-controller.ts # <=65 LOC: Turn lifecycle, per-invocation agent binding, cancel, destroy
|   |   |   |-- transport-egress-interceptor.ts # <=70 LOC: Pre-alwaysAllowed requestConsent + scoped fetch & bridge iframe hooks (0 MessageChannel patch!)
|   |   |   |-- agent-write-diff-gate.ts  # <=65 LOC: Async FIFO promise-chain mutex queuing pendingDiffQueue[]
|   |   |   |-- specialist-write-guard.ts # <=40 LOC: Per-invocation agent guard returning non-throwing { ok: false }
|   |   |   |-- cruse-form-sanitizer.ts   # <=70 LOC: Normalized key + title/description/password scan + bundled irreversible block
|   |   |   `-- write-window-launcher.ts  # <=70 LOC: Sync window.open -> reserve-popup.html + CSPRNG clientAttemptId + 202 polling
|   |   `-- tests/
|   |       |-- doubles/                  # Synthetic Engine/Iframe/Storage test doubles
|   |       `-- runtime-bridge.test.mjs
|   `-- ui-kit/                           # @carebasket/ui-kit (WCAG 2.2 AA React 19 primitives; 0 warnInProductionPatterns)
|       |-- package.json
|       |-- tsconfig.json
|       |-- src/
|       |   |-- index.ts
|       |   |-- tokens.css                # Semantic CSS vars mapped to DESIGN.md & --ns-* slots
|       |   |-- accessibility-mode-provider.tsx # Standard vs Large-Type (>=20px, >=48px) + reduced motion
|       |   |-- stacked-card-reflow.tsx   # <768px / Large-Type / >=150% zoom responsive card reflow
|       |   |-- consent-card-modal.tsx    # Plain-English <=140c full request modal + smart focus guard
|       |   |-- write-diff-review-card.tsx# Visitor "Apply Changes to My Basket" / "Discard" + queue count badge
|       |   |-- privacy-shield-badge.tsx  # Local sly_data badge + 1-click wipe trigger
|       |   `-- printable-action-packet-shell.tsx # @media print Letter/A4 + JCS seal check shell
|       `-- tests/
|           `-- ui-kit.test.mjs
|-- services/
|   `-- api/                              # @carebasket/api (Node 22 LTS + Express + TS 4-Layer OOP)
|       |-- package.json
|       |-- tsconfig.json
|       |-- src/
|       |   |-- main.ts                   # <=50 LOC: EnvConfig, MongoClient, ApiContainer, Server, Sweeper
|       |   |-- container.ts              # <=45 LOC: Thin composition root delegating to container/*.ts
|       |   |-- container/
|       |   |   |-- core.ts               # <=55 LOC: Clock, IdGen, MongoTx, EdgeProxyIpResolver, CORS, RateLimit, ErrorBoundary
|       |   |   |-- civicrx.ts            # <=55 LOC: CivicRx & MCP repos, NIH/openFDA adapters, services, controllers
|       |   |   |-- pharmacy.ts           # <=65 LOC: Pharmacy repos, PinHasher, SSE broker, hold/lifecycle services, controllers
|       |   |   `-- llm.ts                # <=45 LOC: Otari/Failover adapters + dual CircuitBreakers, LlmGatewayService, controller
|       |   |-- config/
|       |   |   `-- env-config.ts         # Startup Zod validation (env secrets + TRUST_PROXY_HOPS)
|       |   |-- domain/                   # LAYER 3: Zero external framework imports
|       |   |   |-- errors/
|       |   |   |   `-- domain-error.ts   # Typed DomainError hierarchy (incl. 403 PIN_INVALID, split 401/403 token errors)
|       |   |   |-- entities/
|       |   |   |   |-- drug-catalog-item.ts
|       |   |   |   |-- generic-group.ts
|       |   |   |   |-- assistance-program.ts
|       |   |   |   |-- pharmacy-inventory-stock.ts
|       |   |   |   `-- pickup-reservation-aggregate.ts
|       |   |   |-- value-objects/
|       |   |   |   |-- money-cents.ts
|       |   |   |   |-- rx-cui.ts         # Validates + deterministic ascending lexicographical sorter
|       |   |   |   `-- claim-code.ts     # 40-bit Crockford Base32 GL-XXXXXXXX + GL-****XX masker
|       |   |   `-- policies/
|       |   |       |-- fpl-bracket-policy.ts
|       |   |       |-- pin-verification-policy.ts # 5/IP 15m + 20 global + <=100 IP entry pruning
|       |   |       `-- bounded-semaphore.ts # Max-4 async semaphore utility
|       |   |-- application/              # LAYER 2: Pure Ports & <=70 LOC Single-Responsibility Collaborators
|       |   |   |-- ports/
|       |   |   |   |-- repositories.ts   # stageReadyWithOcc(..., tx: TxContext), resetPinLockoutNonTx(...)
|       |   |   |   |-- transaction-manager.ts # TxContext opaque token + ITransactionManager.withTransaction<T>(...)
|       |   |   |   |-- external-clients.ts # IRxNormClient, IOpenFdaClient, ILlmProviderClient (-> LlmStreamHandle)
|       |   |   |   `-- runtime-ports.ts  # ISseClientSink, ISseBroker, IPinHasher, IClock, IIdGenerator
|       |   |   `-- services/
|       |   |       |-- civicrx/
|       |   |       |   |-- drug-catalog.service.ts
|       |   |       |   |-- subsidy-matcher.service.ts
|       |   |       |   |-- pharmacy-inventory.service.ts
|       |   |       |   |-- idempotency-lease-coordinator.ts
|       |   |       |   `-- mcp-json-rpc.service.ts
|       |   |       |-- llm/
|       |   |       |   |-- model-alias-translator.ts # <=40 LOC
|       |   |       |   |-- sse-line-framer.ts        # <=55 LOC: UTF-8 \n framer, : ping filter, delta detector
|       |   |       |   `-- llm-gateway.service.ts    # <=70 LOC: Separate abort signals, dual breakers, deferred commit
|       |   |       `-- reservation/
|       |   |           |-- hold-transaction-runner.ts    # <=65 LOC: Sorted-RxCUI lock, insert, tx complete, E11000 replay
|       |   |           |-- reservation-hold.service.ts   # <=65 LOC: Dedupe, lease, external scrypt, post-commit SSE
|       |   |           |-- reservation-query.service.ts  # <=65 LOC: listPublicBoard, lookupByIdempotency, lookupByFullCode
|       |   |           |-- stage-board-ready.usecase.ts  # <=60 LOC: Transactional stageReadyWithOcc + lease complete + SSE
|       |   |           |-- update-hold-status.usecase.ts # <=70 LOC: Lazy expiry, PIN/Override + unlock dispatch, tx, SSE
|       |   |           |-- pin-lockout.service.ts        # <=60 LOC: IP/global lockout check, scrypt verify, non-tx inc, reset
|       |   |           `-- reservation-expiry-sweeper.ts # <=65 LOC: 3-tier CAS sweep via injected IClock
|       |   |-- http/                     # LAYER 1: Express Middleware & Controllers
|       |   |   |-- middleware/
|       |   |   |   |-- correlation-id.middleware.ts
|       |   |   |   |-- helmet-security.middleware.ts
|       |   |   |   |-- global-cors.middleware.ts        # 4-tier route policy factory (mounted before express.json)
|       |   |   |   |-- edge-proxy-ip-resolver.ts        # Injected IClock + dual-mode TRUST_PROXY_HOPS / EDGE_PROXY_SECRET
|       |   |   |   |-- auth-header-gate.ts              # Mounted AFTER RateLimitGuard; conditional pharmacist token check
|       |   |   |   |-- nosql-guard.middleware.ts        # Strips/rejects $, ., __proto__, constructor, prototype
|       |   |   |   |-- rate-limit.guard.ts              # Tiered 60/30/10 rpm + daily LLM MongoDB quota
|       |   |   |   `-- error-boundary.middleware.ts     # Maps DomainError, ZodError, SyntaxError (400), entity.too.large (413)
|       |   |   `-- controllers/
|       |   |       |-- health.controller.ts
|       |   |       |-- civicrx.controller.ts
|       |   |       |-- mcp.controller.ts
|       |   |       |-- pharmacy.controller.ts
|       |   |       |-- pharmacy-sse.controller.ts       # Owns req/res headers, compression bypass, req.timeout=0, ISseClientSink adapter
|       |   |       `-- llm-gateway.controller.ts
|       |   |-- persistence/
|       |   |   |-- mongo-schema-bootstrap.ts    # <=55 LOC: 7-collection strict $jsonSchema + 22-index bootstrap
|       |   |   |-- validators/                  # <=80 LOC per collection (git-pr-guard --strict safe!)
|       |   |   |   |-- index.ts
|       |   |   |   |-- drugs-nadac.validator.ts
|       |   |   |   |-- rx-lookup-cache.validator.ts
|       |   |   |   |-- assistance-programs.validator.ts
|       |   |   |   |-- pharmacy-inventory.validator.ts
|       |   |   |   |-- pickup-reservation-items.validator.ts
|       |   |   |   |-- pickup-reservations.validator.ts
|       |   |   |   |-- idempotency-records.validator.ts
|       |   |   |   `-- rate-limit-buckets.validator.ts
|       |   |   `-- indexes/
|       |   |       |-- catalog.indexes.ts
|       |   |       |-- pharmacy.indexes.ts
|       |   |       `-- ops.indexes.ts
|       |   |-- infrastructure/           # LAYER 4: MongoDB Repositories & External Adapters
|       |   |   |-- mongo/
|       |   |   |   |-- mongo-session-tx-manager.ts    # Explicit start/commit/abort (<=2 retries, 3s cap); throws TransactionConflictExhaustedError
|       |   |   |   |-- mongo-drug.repository.ts
|       |   |   |   |-- mongo-rx-cache.repository.ts
|       |   |   |   |-- mongo-assistance.repository.ts
|       |   |   |   |-- mongo-inventory.repository.ts
|       |   |   |   |-- mongo-reservation.repository.ts
|       |   |   |   |-- mongo-idempotency.repository.ts
|       |   |   |   `-- mongo-rate-limit.repository.ts
|       |   |   |-- security/
|       |   |   |   `-- scrypt-pin-hasher.adapter.ts
|       |   |   |-- external/
|       |   |   |   |-- circuit-breaker.ts
|       |   |   |   |-- nih-rxnorm.adapter.ts
|       |   |   |   |-- open-fda.adapter.ts
|       |   |   |   |-- otari-sse.adapter.ts             # Owns CircuitBreaker; returns LlmStreamHandle
|       |   |   |   `-- failover-sse.adapter.ts          # Owns dedicated CircuitBreaker; returns LlmStreamHandle
|       |   |   `-- sse/
|       |   |       `-- single-node-sse-broker.ts      # Pure ISseClientSink ring buffer & slow-socket drop
|       |   `-- seeds/
|       |       |-- seed-runner.ts                 # <=75 LOC: bootstrap -> orphan/ndc cleanup -> bulk upserts
|       |       `-- packs/                         # <=75 LOC per pack (git-pr-guard --strict safe!)
|       |           |-- seed-helpers.seed.ts
|       |           |-- diabetes-pack.seed.ts
|       |           |-- cardio-pack.seed.ts
|       |           |-- respiratory-pack.seed.ts
|       |           |-- senior-safety-pack.seed.ts
|       |           |-- assistance-lis-spap.seed.ts
|       |           |-- assistance-pap.seed.ts
|       |           `-- greenleaf-inventory.seed.ts
|       `-- tests/
|           |-- doubles/
|           |-- unit/
|           `-- integration/
|-- apps/
|   |-- carebasket-web/                   # ORIGIN 1 (dev localhost:5173 | prod carebasket.<domain>)
|   |   |-- package.json
|   |   |-- tsconfig.json
|   |   |-- vite.config.ts                # Multi-entry: main, site, site-actions (preserveEntrySignatures: "strict")
|   |   |-- index.html
|   |   |-- vercel.json
|   |   |-- public/
|   |   |   |-- _headers
|   |   |   |-- agent-manifest.json       # publisher_funded: true, byok_router, allow_sly_data: []
|   |   |   |-- carebasket_desk.hocon     # 2 agents: carebasket_concierge + assistance_navigator
|   |   |   |-- links.json
|   |   |   `-- runtime/                  # Verbatim Cognizant runtime/* (dynamically imported via originUrl)
|   |   |-- src/
|   |   |   |-- main.tsx
|   |   |   |-- App.tsx
|   |   |   |-- store/
|   |   |   |   |-- carebasket.store.ts     # Eager StoreBridgeRegistry.register("carebasket", store) at module load!
|   |   |   |   `-- carebasket-slices.ts  # basketSlice, slyDataSlice (0 notes!), comparisonSlice, pendingDiffQueue[], unknownOutcomeSlice
|   |   |   |-- components/
|   |   |   |   |-- CarePackSelector.tsx
|   |   |   |   |-- MedicationSearchBox.tsx
|   |   |   |   |-- NoteRedactorPanel.tsx # Local useState ephemeralNotePreview + volatile span buffer (OPP-S3-005)
|   |   |   |   |-- HouseholdProfileDrawer.tsx
|   |   |   |   |-- SavingsComparisonBoard.tsx
|   |   |   |   |-- CopilotCrusePanel.tsx # Pure React 19 JSX CRUSE renderer (0 dangerouslySetInnerHTML)
|   |   |   |   |-- UnknownOutcomeRecoveryCard.tsx
|   |   |   |   `-- DoctorActionPacketView.tsx
|   |   |   `-- agent/
|   |   |       |-- site.ts               # Dynamic boot() + AssistantMount + headless session hook
|   |   |       `-- site-actions.ts       # Imports @carebasket/runtime-bridge/action-adapter & carebasket.store
|   |   `-- tests/
|   |       |-- doubles/
|   |       `-- agentified.test.mjs
|   |-- civicrx-web/                      # ORIGIN 2 (dev 127.0.0.1:5174 | prod civicrx.<domain>)
|   |   |-- package.json
|   |   |-- tsconfig.json
|   |   |-- vite.config.ts                # Multi-entry: main, site, site-actions, bridge/bridge-actions
|   |   |-- index.html
|   |   |-- vercel.json
|   |   |-- api/
|   |   |   `-- mcp-proxy.ts
|   |   |-- public/
|   |   |   |-- _headers
|   |   |   |-- agent-manifest.json
|   |   |   |-- civicrx_commons.hocon
|   |   |   |-- links.json
|   |   |   `-- runtime/
|   |   |-- src/
|   |   |   |-- main.tsx
|   |   |   |-- App.tsx
|   |   |   |-- store/
|   |   |   |   `-- civicrx.store.ts      # Eager StoreBridgeRegistry.register("civicrx", store) at module load!
|   |   |   |-- components/
|   |   |   |   |-- DrugExplorerTable.tsx
|   |   |   |   |-- EquivalenceDrawer.tsx
|   |   |   |   `-- SubsidyRuleExplorer.tsx
|   |   |   |-- agent/
|   |   |   |   |-- site.ts
|   |   |   |   `-- site-actions.ts
|   |   |   `-- bridge/
|   |   |       `-- bridge-actions.ts     # Imports @carebasket/runtime-bridge/action-adapter (<=15 KB gzip!)
|   |   `-- tests/
|   |       `-- agentified.test.mjs
|   `-- greenleaf-web/                    # ORIGIN 3 (dev [::1]:5175 | prod greenleaf.<domain>)
|       |-- package.json
|       |-- tsconfig.json
|       |-- vite.config.ts                # Multi-entry: main, site, site-actions, bridge/bridge-actions, bridge/write-window
|       |-- index.html
|       |-- vercel.json
|       |-- public/
|       |   |-- _headers
|       |   |-- agent-manifest.json
|       |   |-- greenleaf_pharmacy.hocon
|       |   |-- links.json
|       |   |-- bridge/
|       |   |   |-- reserve-popup.html    # Dedicated static popup HTML for CareBasket Guided UI Path B (OPP-S3-001)
|       |   |   `-- write-window.css      # Unhashed static CSS directly copied to dist/bridge/write-window.css (OPP-S3-003)
|       |   `-- runtime/
|       |-- src/
|       |   |-- main.tsx
|       |   |-- App.tsx
|       |   |-- store/
|       |   |   `-- greenleaf.store.ts    # Eager StoreBridgeRegistry.register("greenleaf", store) at module load!
|       |   |-- components/
|       |   |   |-- PharmacyCatalogView.tsx
|       |   |   |-- PickupBoardLiveView.tsx
|       |   |   `-- PharmacistCounterActions.tsx
|       |   |-- agent/
|       |   |   |-- site.ts
|       |   |   `-- site-actions.ts
|       |   `-- bridge/
|       |       |-- bridge-actions.ts     # Lightweight adapter + WriteWindow.definition() (<=15 KB gzip!)
|       |       |-- write-window-client.ts# <=65 LOC: /quotes, /reservations, /by-idempotency polling, sessionStorage
|       |       |-- write-window-view.ts  # <=75 LOC: Safe DOM element construction (0 innerHTML), focus, recovery panel
|       |       `-- write-window.ts       # <=75 LOC: Dual-path Path A (action-bridge) + Path B (reserve-popup) coordinator
|       `-- tests/
|           `-- agentified.test.mjs
|-- scripts/
|   |-- vite-agentic-plugin.mjs           # preserveEntrySignatures: "strict", optimizeDeps.exclude, HTTP URL rewrite
|   |-- build-all-networks.mjs            # Runs Cognizant build_network.mjs on dist/ & verifies --check
|   |-- verify-spec-s6.mjs                # Runs all 7 Cognizant MVP Profile 0.3 §6 interoperability checks
|   |-- verify-headers.mjs                # Asserts Security Header Matrix + non-SPA 404 across built apps
|   `-- dev-multi-origin.mjs              # Pre-builds .agentic-dev-cache/ & boots API + 3 loopback dev servers
`-- ui-harness/
    |-- README.md
    `-- carebasket/
        `-- StateGallery.tsx              # Header carries /* @ui-harness */
```

#### Target `.agents/project/ui-boundary.json` Alignment

Once `/start` initializes the baseline, `.agents/project/ui-boundary.json` registers:
- `productionRoots`: `["apps/carebasket-web/src", "apps/civicrx-web/src", "apps/greenleaf-web/src", "packages/ui-kit/src", "packages/runtime-bridge/src", "packages/privacy-firewall/src", "packages/contracts/src"]`
- `builtArtifactRoots`: `["apps/carebasket-web/dist", "apps/civicrx-web/dist", "apps/greenleaf-web/dist"]`
- `harnessRoots`: `["ui-harness/"]`

### 2.2 Multi-Entry Vite Rollup Configuration & Unified Build Pipeline (`OPP-S3-003`, `OPP-S3-010`, `OPP-S3-011`)

Every app's `vite.config.ts` delegates to `createAgenticViteConfig(options)` inside `scripts/vite-agentic-plugin.mjs` so entry exports stay intact, dev and prod use identical module graphs, and unbundled Cognizant `/runtime/*` resolves reliably across root paths, subpaths, and Node 22 tests:

| Vite / Rollup Setting | Exact Normative Behavior | Defect Eliminated |
|---|---|---|
| `build.rollupOptions.preserveEntrySignatures` | Explicitly **`"strict"`**. | Prevents Rollup from stripping `export const registerActions` or `export class AssistantMount` when `"index.html"` shares the build graph (`OPP-S3-003`). |
| `build.rollupOptions.input` | Always `{ main: "index.html", site: "src/agent/site.ts", "site-actions": "src/agent/site-actions.ts" }`. Conditionally adds `"bridge/bridge-actions"` (`CivicRx`, `GreenLeaf`) and `"bridge/write-window"` (`GreenLeaf`). **Zero** `"bridge/write-window-css"` dummy JS entry. | Compiles TypeScript + `@carebasket/*` cleanly without orphan JS chunks or mismatched `write-window-css.css` filenames. |
| Dynamic Runtime Loading (Zero Static `/runtime/*` Import) | `packages/runtime-bridge` contains **zero** static `import "/runtime/..."` statements. `site.ts` computes `new URL("./runtime/index.js", originUrl).href` dynamically at runtime (injectable via `runtimeLoader` in Node 22 tests), and `apps/greenleaf-web/public/bridge/write-window.css` copies verbatim as a static asset into `dist/bridge/write-window.css`. | Eliminates `/assets/runtime/*` 404s, subpath breakage, and Node 22 `ERR_MODULE_NOT_FOUND` on `/runtime/*` (`OPP-S3-003`). |
| `optimizeDeps.exclude` | `["@carebasket/contracts", "@carebasket/privacy-firewall", "@carebasket/runtime-bridge", "@carebasket/ui-kit"]`. | Prevents Vite dev pre-bundling from splitting `StoreBridgeRegistry` into two isolated `Map` instances across `/node_modules/.vite/deps/` vs `src/` (`OPP-S3-003`). |
| `devEntryRewritePlugin` (Serve mode only) | Pure Vite HTTP middleware URL rewrite (`if (req.url === "/site.js") req.url = "/src/agent/site.ts"; next()`, and equivalently for `/site-actions.js`, `/bridge/bridge-actions.js`, `/bridge/write-window.js`), plus serving generated `.network.json` & `bridge/action-bridge.html` from gitignored `.agentic-dev-cache/`. Never calls `ssrLoadModule`. | Guarantees browser `React` + `site-actions.ts` load the exact same single ESM module graph in dev (`StoreBridgeRegistry` shared cleanly!). |
| `output.entryFileNames` & `assetFileNames` | Entries named `"site"`, `"site-actions"`, `"bridge/bridge-actions"`, or `"bridge/write-window"` emit `"[name].js"`; all other SPA chunks emit `"assets/[name]-[hash].js"`. | Preserves deterministic Cognizant unhashed entry URLs while cache-busting React SPA bundles. |

#### Unified 3-Stage Build & Verification Pipeline (`pnpm build`, Harmonized with `ADR-001` & `SYSTEM.md`)

1. **Stage A (`tsc -b` + `vite build`):** Compiles workspace packages (`contracts`, `privacy-firewall` -> `ui-kit` -> `runtime-bridge`), builds all 3 Vite apps (`dist/site.js`, `dist/site-actions.js`, `dist/bridge/bridge-actions.js`, `dist/bridge/write-window.js`, and SPA chunks), and copies `public/` static files (`.hocon`, `agent-manifest.json`, `links.json`, `_headers`, `runtime/*`, `bridge/reserve-popup.html`, `bridge/write-window.css`) into `apps/<app>/dist/`.
2. **Stage B (`build_network.mjs` against `dist/`):** Executes `node <agentify>/scripts/build_network.mjs apps/<app>/dist/<network>.hocon --manifest apps/<app>/dist/agent-manifest.json` emitting `<network>.network.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `bridge/action-bridge.html`, and `bridge/agent-manifest.json` directly into `dist/` (keeping `public/` spotless in Git!). *(For `vite dev`, `scripts/dev-multi-origin.mjs` builds those generated files into gitignored `.agentic-dev-cache/<app>/` served by `devEntryRewritePlugin`.)*
3. **Stage C (`--check` + Budgets + Workspace Root `--artifact` Scan):** After all 3 apps finish Stages A & B, CI executes:
   - `build_network.mjs ... --check` per `dist/`;
   - Bundle ceilings: `<= 220 KB` gzipped critical app entry (`NFR-005`) AND **`<= 15 KB` gzipped** on `dist/bridge/bridge-actions.js` + transitive static imports (`OPP-S3-010`);
   - Root `node .agents/scripts/ui-boundary-guard.mjs --source --artifact` (run once at workspace root after all 3 `builtArtifactRoots` exist, preventing premature `BUILD_ARTIFACT_MISSING`, `OPP-S3-011`); and
   - `scripts/verify-headers.mjs` asserting non-SPA `404` exclusions and exact Security Header Matrix compliance.

---

## 3. Backend 4-Layer OOP Clean Architecture (`services/api`)

`services/api` executes as a single active Node.js 22 LTS + Express container (`replicas: 1` for coherent SSE ring buffering and `60s` expiry sweeps on MVP) enforcing strict **Dependency Inversion Principle (DIP)** across 4 logical layers, with every module sized `<= 60–75 LOC` so `git-pr-guard.mjs --strict` passes effortlessly.

### 3.1 Layer 3 — Domain Entities, Value Objects, Pure Policies & Error Taxonomy

Layer 3 (`services/api/src/domain/`) imports **zero** runtime frameworks (`express`, `mongoose`, `mongodb`, `node:http`, `process.env`).

```mermaid
classDiagram
  class DrugCatalogItem {
    <<entity>>
    +readonly rxcui: RxCui
    +readonly displayName: string
    +readonly activeIngredient: string
    +readonly brandExamples: ReadonlyArray~string~
    +readonly isGeneric: boolean
    +readonly orangeBookRating: string
    +readonly equivalenceGroupId: string
    +readonly allergyClassTags: ReadonlyArray~string~
    +readonly unitNadacCents: MoneyCents
    +readonly typicalRetailBrandMonthCents: MoneyCents
    +readonly nadacEffectiveDate: string
    +matchesAllergyTags(tags: ReadonlyArray~string~) ReadonlyArray~string~
  }

  class GenericGroup {
    <<entity>>
    +readonly equivalenceGroupId: string
    +readonly activeIngredient: string
    +readonly referenceBrandRxcui: RxCui
    +readonly abGenerics: ReadonlyArray~DrugCatalogItem~
    +computeMonthlySavings(brand: DrugCatalogItem, generic: DrugCatalogItem, quantity: number) MoneyCents
  }

  class AssistanceProgram {
    <<entity>>
    +readonly programId: string
    +readonly programName: string
    +readonly programType: string
    +readonly eligibleFplBrackets: ReadonlyArray~string~
    +readonly eligibleInsuranceTiers: ReadonlyArray~string~
    +readonly coveredRxcuis: ReadonlyArray~string~
    +readonly estimatedMonthlyCopayCapCents: MoneyCents
    +readonly checklistSteps: ReadonlyArray~string~
    +readonly officialProgramUrl: string
    +readonly ruleVersion: string
    +matches(rxcui: RxCui, fplBracket: string, insuranceTier: string) boolean
  }

  class PharmacyInventoryStock {
    <<entity>>
    +readonly rxcui: RxCui
    +readonly displayName: string
    +readonly availableUnits: number
    +readonly unitNadacCents: MoneyCents
    +readonly dispensingFeeCents: MoneyCents
    +readonly version: number
    +readonly updatedAt: Date
    +assertHoldable(quantity: number, expectedVersion: number, quotedNadacCents: number) void
    +computeLineTotalCents(quantity: number) MoneyCents
  }

  class PickupReservationAggregate {
    <<entity>>
    +readonly boardEntryId: string
    +readonly claimCode: ClaimCode
    +readonly idempotencyKey: string
    +readonly status: HoldStatus
    +readonly stagedBy: StagedByRole
    +readonly version: number
    +readonly counterInitials: string
    +readonly pinHashHex: string
    +readonly pinSaltHex: string
    +readonly pinLockoutsByIp: ReadonlyArray~IpLockoutEntry~
    +readonly globalFailedPinCount: number
    +readonly pinGlobalLockedUntil: Date
    +readonly lockedTotalCents: MoneyCents
    +readonly lineItems: ReadonlyArray~HoldLineItem~
    +readonly createdAt: Date
    +readonly expiresAt: Date
    +readonly purgeAt: Date
    +toPublicBoardProjection() PublicBoardEntry
    +assertValidForCompletion(now: Date) void
    +assertStageReadyValid(expectedVersion: number, now: Date) void
    +assertTransitionAllowed(targetStatus: HoldStatus, expectedVersion: number, now: Date) void
  }

  class MoneyCents {
    <<valueObject>>
    +readonly cents: number
    +of(cents: number)$ MoneyCents
    +add(other: MoneyCents) MoneyCents
    +subtractFloorZero(other: MoneyCents) MoneyCents
    +multiply(factor: number) MoneyCents
    +toUsdString() string
  }

  class RxCui {
    <<valueObject>>
    +readonly value: string
    +parse(raw: string)$ RxCui
    +sortAndDeduplicateItems(items: ReadonlyArray~HoldRequestItem~)$ ReadonlyArray~HoldRequestItem~
  }

  class ClaimCode {
    <<valueObject>>
    +readonly fullCode: string
    +readonly maskedCode: string
    +mint(randomBytes: Uint8Array)$ ClaimCode
    +parse(raw: string)$ ClaimCode
    +mask(fullCode: string)$ string
  }

  class FplBracketPolicy {
    <<policy>>
    +validateBracketAndTier(fplBracket: string, insuranceTier: string) void
    +rankPrograms(programs: ReadonlyArray~AssistanceProgram~) ReadonlyArray~AssistanceProgram~
  }

  class PinVerificationPolicy {
    <<policy>>
    +readonly maxIpFailures: number
    +readonly ipLockoutMs: number
    +readonly maxGlobalFailures: number
    +readonly maxLockoutEntries: number
    +assertNotLockedOut(aggregate: PickupReservationAggregate, callerIpHmac: string, now: Date) void
    +evaluatePostAttemptOutcome(outcome: PinAttemptOutcome, now: Date) DomainError
  }

  class BoundedSemaphore {
    <<policy>>
    +readonly maxConcurrency: number
    +activeCount() number
    +queuedCount() number
    +runWithPermit~T~(fn: () => Promise~T~) Promise~T~
  }

  DrugCatalogItem --> RxCui : identifies
  DrugCatalogItem --> MoneyCents : prices
  GenericGroup o-- DrugCatalogItem : groups
  AssistanceProgram --> MoneyCents : caps
  PharmacyInventoryStock --> RxCui : stocks
  PharmacyInventoryStock --> MoneyCents : fees
  PickupReservationAggregate *-- ClaimCode : owns
  PickupReservationAggregate --> MoneyCents : locks
  PickupReservationAggregate ..> PinVerificationPolicy : enforced by
```

#### Domain Error Taxonomy & Canonical HTTP Mapping (`services/api/src/domain/errors/domain-error.ts`)

Every expected failure inside Layers 1–4 subclasses `DomainError` (adding `PinInvalidError`, splitting `401` vs `403` pharmacist token errors, and mapping Express `SyntaxError`/`413` cleanly per `OPP-S3-007` & `OPP-S3-011`):

| DomainError Subclass | HTTP Status | Canonical `error.code` | Extra Response Behavior | Primary Triggering Layer / Use Case |
|---|---|---|---|---|
| `ValidationError` | `400` | `VALIDATION_ERROR` | `details.issues[]` Zod paths | Middleware (`NoSqlGuard`, `express.json()` `SyntaxError` `entity.parse.failed`), Controllers, `RxCui.sortAndDeduplicateItems`, `SubsidyMatcherService` |
| `UnexpectedAuthHeaderError` | `400` | `UNEXPECTED_CLIENT_AUTH_HEADER` | Allowlisted CORS intact | `AuthHeaderGate.rejectUnexpectedAuthOnLlm` (executes **after** `RateLimitGuard`) |
| `PharmacistAuthMissingError` | `401` | `PHARMACIST_TOKEN_MISSING` | Never echoes expected token | `AuthHeaderGate.extractOptionalPharmacistVerification` when `verificationMode === "PHARMACIST_OVERRIDE"` lacks `X-Pharmacist-Token` |
| `PharmacistTokenInvalidError` | `403` | `PHARMACIST_TOKEN_INVALID` | Constant-time `timingSafeEqual` | `AuthHeaderGate.extractOptionalPharmacistVerification` / `PinLockoutService` when `X-Pharmacist-Token` mismatches |
| `PinInvalidError` | `403` | `PIN_INVALID` | Never reveals remaining global attempts | `PinLockoutService` when `scrypt` verification fails on attempt `1..4` (`OPP-S3-007`) |
| `OriginDeniedError` | `403` | `ORIGIN_NOT_ALLOWED` | Rejects unlisted exact `Origin` | `GlobalCorsMiddleware` on `/api/llm/*` and `/api/pharmacy/reservations*` |
| `ResourceNotFoundError` | `404` | `RESOURCE_NOT_FOUND` | Returned on unknown `:rxcui`/`:code` | `DrugCatalogService`, `ReservationQueryService` |
| `OccVersionConflictError` | `409` | `OCC_VERSION_CONFLICT` | Mandatory post-abort `currentResource` | `PharmacyInventoryStock.assertHoldable`, Layer 2 catch of `TransactionConflictExhaustedError`, `StageBoardReadyUseCase` |
| `InsufficientStockError` | `409` | `INSUFFICIENT_STOCK` | Populates `currentResource` (`availableUnits`) | `PharmacyInventoryStock.assertHoldable` |
| `QuotedPriceMismatchError` | `409` | `QUOTED_PRICE_MISMATCH` | Populates `currentResource` (`unitNadacCents`, `totalCents`) | `ReservationHoldService` (`unitNadacCents !== quotedUnitNadacCents`) |
| `ReservationExpiredError` | `409` | `RESERVATION_EXPIRED` | Lazy CAS expiry committed before throw | `UpdateHoldStatusUseCase` when `now >= expiresAt` |
| `IdempotencyInFlightError` | `409` | `IDEMPOTENCY_IN_FLIGHT` | Active `15s` lease holds duplicate | `IdempotencyLeaseCoordinator.acquireLease` |
| `PayloadTooLargeError` | `413` | `PAYLOAD_TOO_LARGE` | Rejects `> 64 KB` JSON (`entity.too.large`) | `express.json()` / `ErrorBoundaryMiddleware` |
| `IdempotencyPayloadMismatchError` | `422` | `IDEMPOTENCY_PAYLOAD_MISMATCH` | Same `Idempotency-Key`, different SHA-256 body | `IdempotencyLeaseCoordinator.acquireLease` |
| `PinLockedOutError` | `429` | `PIN_LOCKED_OUT` | Sets `Retry-After`; persisted non-tx | `PinLockoutService` (`5` IP failures / `15 min` OR `20` global ceiling) |
| `RateLimitExceededError` | `429` | `RATE_LIMIT_EXCEEDED` | Sets `Retry-After: 60`; **`text/plain`** on `/api/llm/v1/chat/completions`, JSON elsewhere | `RateLimitGuard` / `LlmGatewayService` (`llm:global:<UTC_YYYY_MM_DD>`) |
| `LlmUpstreamsUnavailableError` | `502` | `LLM_UPSTREAMS_UNAVAILABLE` | Pre-commit only (never mid-stream) | `LlmGatewayService` when primary + backup fail before first valid delta |
| `DependencyNotReadyError` | `503` | `DEPENDENCY_NOT_READY` | Reports probe (`mongodb` / `seed` / `llm`) | `HealthController.ready` |

### 3.2 Layer 2 — Pure Port Interfaces & Sub-Decomposed Use-Case Collaborators (`<= 70 LOC` each)

Layer 2 (`services/api/src/application/`) defines pure ports with **zero** Express `Request`/`Response`, raw Web `Response`, or Mongo `ClientSession` imports (`OPP-S3-006`).

```mermaid
classDiagram
  class ITransactionManager {
    <<interface>>
    +withTransaction~T~(work: (tx: TxContext) => Promise~T~, maxConflictRetries?: number) Promise~T~
  }

  class IReservationRepository {
    <<interface>>
    +insert(aggregate: PickupReservationAggregate, tx: TxContext) Promise~void~
    +findPublicBoard() Promise~PublicBoardEntryList~
    +findByFullCode(fullCode: string) Promise~PickupReservationAggregate~
    +findByBoardEntryId(boardEntryId: string) Promise~PickupReservationAggregate~
    +findByIdempotencyKey(idempotencyKey: string) Promise~PickupReservationAggregate~
    +findExpiredIds(now: Date, limit: number) Promise~StringList~
    +markExpiredCas(boardEntryId: string, now: Date, tx: TxContext) Promise~PickupReservationAggregate~
    +stageReadyWithOcc(boardEntryId: string, expectedVersion: number, stagedBy: StagedByRole, now: Date, tx: TxContext) Promise~PickupReservationAggregate~
    +updateStatusWithOcc(fullCode: string, expectedVersion: number, nextStatus: HoldStatus, stagedBy: StagedByRole, tx: TxContext) Promise~PickupReservationAggregate~
    +recordFailedPinAttemptNonTx(fullCode: string, callerIpHmac: string, attemptedAt: Date) Promise~PinAttemptOutcome~
    +resetPinLockoutNonTx(fullCode: string) Promise~void~
  }

  class ISseClientSink {
    <<interface>>
    +readonly clientId: string
    +writeFrame(chunk: string) boolean
    +getBufferedBytes() number
    +onClientDisconnect(cb: () => void) void
    +end() void
  }

  class ISseBroker {
    <<interface>>
    +subscribe(sink: ISseClientSink, callerIpHmac: string, lastEventId: string) void
    +publish(eventName: string, payload: unknown) void
    +getActiveClientCount() number
    +closeAll() void
  }

  class ILlmProviderClient {
    <<interface>>
    +readonly providerName: string
    +isCircuitOpen(now: Date) boolean
    +recordSuccess() void
    +recordUpstreamFailure(now: Date) void
    +openCompletionStream(request: NormalizedLlmRequest, upstreamModel: string, signal: AbortSignal) Promise~LlmStreamHandle~
  }

  class SseLineFramer {
    <<service>>
    +readLines(bodyStream: AsyncIterable~Uint8Array~) AsyncIterable~ParsedSseLine~
    +hasValidDelta(jsonData: string) boolean
  }

  class ModelAliasTranslator {
    <<service>>
    +translate(canonicalModel: string) string
  }

  class LlmGatewayService {
    <<service>>
    -primaryClient: ILlmProviderClient
    -backupClient: ILlmProviderClient
    -aliasTranslator: ModelAliasTranslator
    -lineFramer: SseLineFramer
    -rateLimitRepo: IRateLimitRepository
    -clock: IClock
    +streamChatCompletions(input: GatewayStreamRequest, writer: SseStreamWriter, clientDisconnectSignal: AbortSignal) Promise~void~
  }

  class HoldTransactionRunner {
    <<service>>
    -txManager: ITransactionManager
    -inventoryRepo: IInventoryRepository
    -reservationRepo: IReservationRepository
    -leaseCoordinator: IdempotencyLeaseCoordinator
    +executeCreateHoldTx(params: HoldTxParams) Promise~CreateHoldTxResult~
  }

  class ReservationHoldService {
    <<service>>
    -txRunner: HoldTransactionRunner
    -leaseCoordinator: IdempotencyLeaseCoordinator
    -pinHasher: IPinHasher
    -sseBroker: ISseBroker
    +createHold(idempotencyKey: string, input: CreateReservationRequestDto, now: Date) Promise~CreateHoldResult~
  }

  class ReservationQueryService {
    <<service>>
    -reservationRepo: IReservationRepository
    -idempotencyRepo: IIdempotencyRepository
    +listPublicBoard() Promise~PublicBoardEntryList~
    +lookupByIdempotency(clientAttemptId: string) Promise~IdempotencyLookupResponse~
    +lookupByFullCode(code: string) Promise~ReservationReceiptDto~
  }

  class StageBoardReadyUseCase {
    <<service>>
    -txManager: ITransactionManager
    -reservationRepo: IReservationRepository
    -leaseCoordinator: IdempotencyLeaseCoordinator
    -expirySweeper: ReservationExpirySweeper
    -sseBroker: ISseBroker
    +stageReady(boardEntryId: string, idempotencyKey: string, expectedVersion: number, stagedBy: StagedByRole, now: Date) Promise~PublicBoardEntryDto~
  }

  class PinLockoutService {
    <<service>>
    -reservationRepo: IReservationRepository
    -pinHasher: IPinHasher
    -pinPolicy: PinVerificationPolicy
    +verifyPinOrThrow(aggregate: PickupReservationAggregate, pin: string, callerIpHmac: string, now: Date) Promise~void~
    +resetLockoutByOperator(aggregate: PickupReservationAggregate, operatorVerified: boolean) Promise~void~
  }

  class UpdateHoldStatusUseCase {
    <<service>>
    -txManager: ITransactionManager
    -inventoryRepo: IInventoryRepository
    -reservationRepo: IReservationRepository
    -leaseCoordinator: IdempotencyLeaseCoordinator
    -expirySweeper: ReservationExpirySweeper
    -pinLockoutService: PinLockoutService
    -sseBroker: ISseBroker
    +execute(cmd: UpdateHoldStatusCommand) Promise~PublicBoardEntryDto~
  }

  LlmGatewayService --> ILlmProviderClient
  LlmGatewayService --> SseLineFramer
  LlmGatewayService --> ModelAliasTranslator
  ReservationHoldService --> HoldTransactionRunner
  ReservationHoldService --> IdempotencyLeaseCoordinator
  ReservationHoldService --> IPinHasher
  ReservationHoldService --> ISseBroker
  StageBoardReadyUseCase --> ITransactionManager
  StageBoardReadyUseCase --> IReservationRepository
  StageBoardReadyUseCase --> IdempotencyLeaseCoordinator
  UpdateHoldStatusUseCase --> ITransactionManager
  UpdateHoldStatusUseCase --> PinLockoutService
  UpdateHoldStatusUseCase --> IdempotencyLeaseCoordinator
  PinLockoutService --> IReservationRepository
  PinLockoutService --> IPinHasher
  ISseBroker ..> ISseClientSink : writes frames to
```

*(Note: Remaining pure port interfaces in `ports/repositories.ts` & `ports/external-clients.ts` — `IDrugRepository`, `IRxCacheRepository`, `IAssistanceRepository`, `IInventoryRepository`, `IIdempotencyRepository`, `IRateLimitRepository`, `IRxNormClient`, `IOpenFdaClient`, `IClock`, `IIdGenerator` — preserve identical contracts from §3.1 while accepting `tx: TxContext` instead of raw `ClientSession`.)*

#### Critical Application Service Behavioral Invariants

1. **`LlmGatewayService.streamChatCompletions` (`OPP-S2-003`, `OPP-S3-006`):**
   - **Independent Abort Signals:** Maintains `clientDisconnectSignal` (`req.on("close")`) separately from `upstreamTimeoutController` (`4,000 ms` pre-delta timer). On `clientDisconnectSignal.abort()`, upstream fetches abort immediately without calling `recordUpstreamFailure()`, preventing user cancellations from tripping Otari's `CircuitBreaker`.
   - **Pre-Commit Phase & Keepalive Filtering:** Uses `SseLineFramer` to decode UTF-8 `\n`-delimited lines, ignoring SSE `: ...` comments and chunks lacking non-empty `choices[0].delta`. Only on the **first valid delta chunk** does `LlmGatewayService` clear the `4s` timer, invoke `activeClient.recordSuccess()`, and flush `writer.commitHeaders(200)` (`X-Accel-Buffering: no`, `no-transform`, compression excluded).
   - **Pre-Commit Failover & Dual Breakers:** If Otari emits HTTP `429`/`5xx`, TCP errors, or stalls `> 4,000 ms` pre-delta (including `: ping`-only stalls!), `LlmGatewayService` calls `primaryClient.recordUpstreamFailure(clock.now())`, translates `"alibaba/qwen3.8-flash"` via `ModelAliasTranslator`, and opens `backupClient.openCompletionStream(...)` (protected by `FailoverSseAdapter`'s own `CircuitBreaker`).
2. **`ReservationHoldService` + `HoldTransactionRunner` (`OPP-S1-007`, `OPP-S2-008`, `OPP-S3-008`, `OPP-S4-003`):**
   - `ReservationHoldService.createHold` deduplicates/sorts `items` via `RxCui.sortAndDeduplicateItems`, computes resource-scoped `requestHash = SHA-256(JCS({ method, canonicalPath, ifMatchVersion, body }))`, acquires a CSPRNG `leaseToken` (`15,000 ms`, verifying `requestHash` on expired-lease reclaim and inserting `IN_FLIGHT` with explicit `null` response fields), runs a pre-`scrypt` `24h–96h` check against `reservationRepo.findByIdempotencyKey` (releasing lease before `422` / replay), hashes `pickupPin` via `IPinHasher.hashPin` (`scrypt` max-4 semaphore) **outside** transactions, delegates to `HoldTransactionRunner.executeCreateHoldTx` (using explicit `startTransaction`/`commitTransaction`/`abortTransaction`, discriminating `E11000` by `err.keyPattern` to re-mint `ClaimCode` on code collision vs release/replay on `clientAttemptId`, catching `TransactionConflictExhaustedError` for post-abort `currentResource`), releases `leaseToken` on **all** post-lease `4xx`/`5xx`, and emits masked SSE post-commit.
3. **`StageBoardReadyUseCase` + `UpdateHoldStatusUseCase` + `PinLockoutService` (`OPP-S3-006`, `OPP-S3-007`, `OPP-S4-002`, `OPP-S4-004`, `OPP-S4-010`):**
   - Both `StageBoardReadyUseCase` and `UpdateHoldStatusUseCase` bind `requestHash` to `{ method, canonicalPath, ifMatchVersion, body }` and wrap all post-lease execution in `try/catch` invoking `leaseCoordinator.releaseLeaseOnFailure(lease)` on **every** `4xx`/`5xx` outcome (`401`/`403`/`404`/`409`/`429`/`5xx`).
   - `StageBoardReadyUseCase.stageReady` runs lazy expiry (`409 RESERVATION_EXPIRED`), runs `reservationRepo.stageReadyWithOcc(..., tx)` AND `leaseCoordinator.completeInTx(..., tx)` atomically inside `txManager.withTransaction<PublicBoardEntryDto>`, and emits masked SSE post-commit.
   - `UpdateHoldStatusUseCase.execute` enforces **unconditional** lazy expiry (`now >= expiresAt` even for `CANCELLED`) before running `scrypt`, branches cleanly on `verificationMode`:
     - `"PICKUP_PIN"`: calls `PinLockoutService.verifyPinOrThrow` (**before** transaction; on mismatch calls atomic non-tx pipeline `recordFailedPinAttemptNonTx(fullCode, callerIpHmac, now)` preserving active `lockedUntil > now` windows and inspecting returned `PinAttemptOutcome` via `PinVerificationPolicy.evaluatePostAttemptOutcome` to throw `403 PIN_INVALID` vs `429 PIN_LOCKED_OUT`).
     - `"PHARMACIST_OVERRIDE"`: requires `cmd.operatorVerified === true` (`401`/`403` otherwise); if `cmd.action === "UNLOCK_PIN_LOCKOUT"`, calls `PinLockoutService.resetLockoutByOperator` and completes idempotency without altering status (`SRS.md` §7.2.8).
     - Otherwise transitions status (`COMPLETED` / `CANCELLED`, classifying post-`null` `EXPIRED` vs `OCC_VERSION_CONFLICT`), completes idempotency inside explicit transaction, and emits masked SSE post-commit.
4. **`ReservationExpirySweeper` (`OPP-S4-010`) & `ReservationQueryService`:**
   - `ReservationExpirySweeper` collects `{ claimedHold, updatedInventory }` from each committed CAS sweep transaction and publishes post-commit `reservation.updated` (`EXPIRED`, masked `GL-****XX`) and `inventory.updated` SSE frames plus `expirySweepReleasedUnits`. `ReservationQueryService.lookupByIdempotency` emits `202 pending: true` strictly when `record.state === "IN_FLIGHT" && record.leaseExpiresAt > now`.

### 3.3 Layer 1 (`http/`, `container/`) & Layer 4 (`infrastructure/`)

```mermaid
classDiagram
  class GlobalCorsMiddleware {
    <<middleware>>
    +forPolicy(policy: "WILDCARD" | "OWNED_ORIGINS" | "GREENLEAF_ONLY" | "CAREBASKET_AND_GREENLEAF") RequestHandler
  }

  class EdgeProxyIpResolver {
    <<middleware>>
    -edgeProxySecret: string
    -ipHashPepper: string
    -clock: IClock
    +resolve(routeScope: string) RequestHandler
  }

  class AuthHeaderGate {
    <<middleware>>
    -pharmacistToken: string
    +rejectUnexpectedAuthOnLlm() RequestHandler
    +extractOptionalPharmacistVerification() RequestHandler
  }

  class RateLimitGuard {
    <<middleware>>
    -rateLimitRepo: IRateLimitRepository
    +limitRoute(tier: string, maxReq: number, windowMs: number) RequestHandler
    +limitLlmGateway() RequestHandler
  }

  class ErrorBoundaryMiddleware {
    <<middleware>>
    -logger: StructuredSafeLogger
    +handle(err: unknown, req: Request, res: Response, next: NextFunction) void
  }

  class PharmacySseController {
    <<controller>>
    -sseBroker: ISseBroker
    +streamEvents(req: Request, res: Response) void
  }

  class ApiContainer {
    <<service>>
    +readonly app: ExpressApplication
    +readonly sweeper: ReservationExpirySweeper
    +create(env: EnvConfig, mongoClient: MongoClient)$ ApiContainer
    +dispose() Promise~void~
  }

  class MongoSessionTransactionManager {
    <<adapter>>
    -client: MongoClient
    +withTransaction~T~(work: (tx: TxContext) => Promise~T~, maxConflictRetries?: number) Promise~T~
  }

  class OtariSseAdapter {
    <<adapter>>
    -apiKey: string
    -breaker: CircuitBreaker
    +isCircuitOpen(now: Date) boolean
    +recordSuccess() void
    +recordUpstreamFailure(now: Date) void
    +openCompletionStream(request: NormalizedLlmRequest, upstreamModel: string, signal: AbortSignal) Promise~LlmStreamHandle~
  }

  class FailoverSseAdapter {
    <<adapter>>
    -baseUrl: string
    -apiKey: string
    -breaker: CircuitBreaker
    +isCircuitOpen(now: Date) boolean
    +recordSuccess() void
    +recordUpstreamFailure(now: Date) void
    +openCompletionStream(request: NormalizedLlmRequest, upstreamModel: string, signal: AbortSignal) Promise~LlmStreamHandle~
  }

  class SingleNodeSseBroker {
    <<adapter>>
    -streamEpoch: string
    -seqCounter: number
    -ringBuffer: Array~SseFrame~
    -sinks: Set~ISseClientSink~
    +subscribe(sink: ISseClientSink, callerIpHmac: string, lastEventId: string) void
    +publish(eventName: string, payload: unknown) void
    +getActiveClientCount() number
    +closeAll() void
  }

  ApiContainer --> GlobalCorsMiddleware : wires
  ApiContainer --> PharmacySseController : wires
  ApiContainer --> ErrorBoundaryMiddleware : wires
  MongoSessionTransactionManager ..|> ITransactionManager
  OtariSseAdapter ..|> ILlmProviderClient
  FailoverSseAdapter ..|> ILlmProviderClient
  SingleNodeSseBroker ..|> ISseBroker
```

*(Note: `CorrelationIdMiddleware`, `HelmetSecurityMiddleware`, `NoSqlGuardMiddleware`, `CivicRxController`, `McpController`, `PharmacyController`, `LlmGatewayController`, `HealthController`, `ScryptPinHasherAdapter`, `NihRxNormAdapter`, `OpenFdaAdapter`, and all 7 `Mongo*Repository` classes wire cleanly through `container/{core,civicrx,pharmacy,llm}.ts`.)*

#### Exact Ordered Middleware & Route Pipeline (`container.ts` + `container/*.ts`)

1. `app.set("trust proxy", env.TRUST_PROXY_HOPS)` (`1` API ingress hop).
2. `CorrelationIdMiddleware` — assigns/propagates `X-Correlation-Id`.
3. `HelmetSecurityMiddleware` — `crossOriginOpenerPolicy: false`, `xFrameOptions: false`, `contentSecurityPolicy: false`, `crossOriginResourcePolicy: { policy: "cross-origin" }`, HSTS, `nosniff`.
4. **Route-Scoped `GlobalCorsMiddleware` Mounted Before `express.json()`** (`OPP-S3-007` — ensuring every `400`/`403`/`413`/`429`/`502` emits exact route CORS headers + `Vary: Origin`):
   - `WILDCARD`: `/api/health/*`, `/mcp`, `/api/civicrx/*`, `GET /api/pharmacy/inventory`, `POST /api/pharmacy/quotes` (`*`)
   - `OWNED_ORIGINS`: `/api/llm/v1/*` (`OPTIONS` returns `204` allowing `Content-Type, Authorization, X-Correlation-Id`)
   - `CAREBASKET_AND_GREENLEAF`: `GET /api/pharmacy/reservations/by-idempotency/:clientAttemptId`
   - `GREENLEAF_ONLY`: `POST /api/pharmacy/reservations`, `GET /api/pharmacy/reservations`, `GET /api/pharmacy/reservations/:code`, `PATCH /api/pharmacy/board/:boardEntryId/stage-ready`, `PATCH /api/pharmacy/reservations/:code/status`, `GET /api/pharmacy/events`
5. `BodySizeAndNoSqlGuard` (`express.json({ limit: "64kb" })` + deep recursive check rejecting `$`, `.`, `__proto__`, `constructor`, `prototype`, exempting raw SSE GET).
6. **Route-Level Middleware Execution Order (`OPP-S3-007`):**
   - `/api/llm/v1/*`: `EdgeProxyIpResolver.resolve("llm")` -> **`RateLimitGuard.limitLlmGateway()`** -> **`AuthHeaderGate.rejectUnexpectedAuthOnLlm()`** -> `LlmGatewayController`. *(Throttles `Authorization` floods prior to `400 UNEXPECTED_CLIENT_AUTH_HEADER` rejection!)*
   - `/mcp`: `EdgeProxyIpResolver.resolve("mcp")` *(accepts `X-Forwarded-Client-Ip` ONLY with `timingSafeEqual(X-Edge-Proxy-Secret, env.EDGE_PROXY_SECRET)` + `net.isIP`)* -> `RateLimitGuard.limitRoute("civicrx", 60, 60_000)` -> `McpController`.
   - `/api/civicrx/*`: `EdgeProxyIpResolver.resolve("civicrx")` -> `RateLimitGuard.limitRoute("civicrx", 60, 60_000)` -> `CivicRxController`.
   - `/api/pharmacy/events`: `EdgeProxyIpResolver.resolve("pharmacy_sse")` -> `PharmacySseController` *(no compression, `req.setTimeout(0)`, `X-Accel-Buffering: no`, `no-cache, no-transform`, adapts `res` into `ISseClientSink`)*.
   - **Tiered `/api/pharmacy/*` REST Routes (`30 req/min` Reads vs `10 req/min` Writes):**
     - `GET /inventory`, `POST /quotes`, `GET /reservations`, `GET /reservations/by-idempotency/:clientAttemptId`, `GET /reservations/:code`: `EdgeProxyIpResolver.resolve("pharmacy_read")` -> `RateLimitGuard.limitRoute("pharmacy_read", 30, 60_000)` -> `PharmacyController`.
     - `POST /reservations` & `PATCH /board/:boardEntryId/stage-ready`: `EdgeProxyIpResolver.resolve("pharmacy_write")` -> `RateLimitGuard.limitRoute("pharmacy_write", 10, 60_000)` -> `PharmacyController`.
     - `PATCH /reservations/:code/status`: `EdgeProxyIpResolver.resolve("pharmacy_write")` -> `RateLimitGuard.limitRoute("pharmacy_write", 10, 60_000)` -> `AuthHeaderGate.extractOptionalPharmacistVerification()` *(checks `X-Pharmacist-Token` only on `PHARMACIST_OVERRIDE` or header presence, setting `req.operatorVerified` without blocking `PICKUP_PIN`!)* -> `PharmacyController`.
7. `ErrorBoundaryMiddleware` — maps `DomainError`, `ZodError` (`400`), `SyntaxError` (`type === "entity.parse.failed"` -> `400 VALIDATION_ERROR`), and `entity.too.large` (`413 PAYLOAD_TOO_LARGE`) into canonical JSON (or `text/plain` for `/api/llm/v1/chat/completions` `429`), retaining route CORS headers and logging strictly `{ timestamp, level, correlationId, route, method, statusCode, durationMs, errorCode }`.

---

## 4. Frontend Functional React 19, Vanilla Zustand & Cognizant Runtime Architecture

All three frontends use functional React 19 components (`0` class components, `0` `dangerouslySetInnerHTML`, `0` `warnInProductionPatterns` literals) wired to vanilla Zustand stores registered **eagerly at module load** (`StoreBridgeRegistry.register(...)` inside `src/store/*.store.ts`) and driven via Cognizant's official `runtime/index.js` `boot()` + `AssistantMount`.

### 4.1 Frontend Store, Guard & Dual-Path Bridge Class Architecture

```mermaid
classDiagram
  class StoreBridgeRegistry {
    <<service>>
    -stores: Map~OriginKey, VanillaStoreHandle~
    +register~TState~(originKey: OriginKey, store: VanillaStoreHandle~TState~)$ void
    +get~TState~(originKey: OriginKey)$ VanillaStoreHandle~TState~
  }

  class CareBasketStore {
    <<service>>
    +basketVersion: number
    +basketItems: ReadonlyArray~BasketItem~
    +slyVault: SlyDataVault
    +comparisonResults: ComparisonSnapshot
    +pendingDiffQueue: ReadonlyArray~PendingDiffProposal~
    +unknownOutcomeSlice: UnknownHoldAttemptState
    +privacyLedger: ReadonlyArray~PrivacyLedgerEntry~
    +accessibilityMode: AccessibilityMode
    +setSlyProfile(patch: Partial~SlyDataVault~) void
    +setAccessibilityMode(mode: AccessibilityMode) void
    +clearComparison() void
    +applyBasketOperations(ops: ReadonlyArray~BasketOp~) BasketMutationResult
    +enqueueDiffProposal(proposal: PendingDiffProposal) Promise~DiffDecision~
    +commitPendingDiff(diffId: string) void
    +discardPendingDiff(diffId: string) void
    +recordUnknownAttempt(attempt: UnknownHoldAttemptState) void
    +hydrateResolvedHold(receipt: ReservationReceiptDto) void
    +appendPrivacyLedgerEntry(entry: PrivacyLedgerEntry) void
    +wipeAllLocalData() void
  }

  class SlyDataVault {
    <<entity>>
    +householdIncomeUsd: number
    +householdSize: number
    +insuranceTier: InsuranceTier
    +allergies: ReadonlyArray~string~
    +deriveAnonymizedFplBracket() FplBracket
  }

  class NoteRedactorPanel {
    <<component>>
    -ephemeralNotePreview: string
    -transientRedactedPiiSpans: ReadonlyArray~string~
    +handlePasteOrRedact(rawText: string) void
    +confirmMatchedPill(rxcui: string) void
    +clearLocalPanelState() void
  }

  class CivicRxStore {
    <<service>>
    +searchQuery: string
    +searchResults: ReadonlyArray~DrugCatalogItemDto~
    +selectedEquivalence: EquivalenceResponseDto
    +subsidyMatches: ReadonlyArray~SubsidyProgramDto~
    +sourceMode: string
    +setSearchQuery(query: string) void
    +setSearchResults(items: ReadonlyArray~DrugCatalogItemDto~) void
    +setSelectedEquivalence(eq: EquivalenceResponseDto) void
    +setSubsidyMatches(matches: ReadonlyArray~SubsidyProgramDto~) void
    +setSourceMode(mode: string) void
    +getPageFacts() CivicRxPageFactsDto
  }

  class GreenLeafStore {
    <<service>>
    +inventoryByRxcui: InventoryMap
    +publicBoardEntries: ReadonlyArray~PublicBoardEntryDto~
    +streamStatus: string
    +lastStreamEventId: string
    +syncSnapshot(entries: ReadonlyArray~PublicBoardEntryDto~) void
    +applySseDelta(eventName: string, entry: PublicBoardEntryDto) void
  }

  class EngineBootAdapter {
    <<service>>
    +boot(config: HeadlessAgentSessionConfig) Promise~unknown~
    +bindLifecycleHandlers(engine: unknown, config: HeadlessAgentSessionConfig) () => void
    +resolveInvocationAgentName(turnEvent: unknown, frontAgentName: string) string
  }

  class RuntimeSessionController {
    <<service>>
    -bootAdapter: EngineBootAdapter
    -cruseSanitizer: CruseFormSanitizer
    +boot() Promise~void~
    +submitTurn(promptText: string) Promise~SanitizedTurnOutcome~
    +cancelActiveTurn() void
    +getCurrentInvocationAgent() string
    +destroy() void
  }

  class TransportEgressInterceptor {
    <<policy>>
    +wrapEngineRequestConsent(engine: unknown, onUiConsent: UiConsentPromptFn) () => void
    +installScopedTransportHooks(peerGetTimeoutMs: number) () => void
  }

  class AgentWriteDiffGate {
    <<policy>>
    -storeHandle: VanillaStoreHandle~CareBasketDiffStoreBridge~
    -queueChain: Promise~unknown~
    +requestApproval(proposal: PendingDiffProposal) Promise~DiffDecision~
  }

  class SpecialistWriteGuard {
    <<policy>>
    -frontAgentName: string
    -getInvocationAgent: () => string
    +checkWriteAllowed(actionName: string) GuardCheckResult
  }

  class CruseFormSanitizer {
    <<policy>>
    +sanitize(rawCruse: unknown) SanitizedCrusePresentation
  }

  class WriteWindowLauncher {
    <<service>>
    -storeHandle: VanillaStoreHandle~CareBasketDiffStoreBridge~
    +launchSync(params: WriteWindowLaunchParams) Promise~WriteWindowOutcome~
    +pollIdempotencyStatus(apiBaseUrl: string, clientAttemptId: string) Promise~IdempotencyLookupResponse~
  }

  class WriteWindow {
    <<bridge>>
    +definition()$ BridgeActionDefinition
    +start(args: ReserveBasketArgs, context: BridgeContext)$ Promise~ReserveActionOutcome~
  }

  StoreBridgeRegistry o-- CareBasketStore : registers eagerly
  StoreBridgeRegistry o-- CivicRxStore : registers eagerly
  StoreBridgeRegistry o-- GreenLeafStore : registers eagerly
  CareBasketStore *-- SlyDataVault : isolates zero-note sly_data
  NoteRedactorPanel ..> CareBasketStore : confirmed pills only
  RuntimeSessionController --> EngineBootAdapter : boots runtime/index.js
  RuntimeSessionController --> TransportEgressInterceptor : pre-alwaysAllowed & scoped hooks
  RuntimeSessionController --> SpecialistWriteGuard : per-invocation token
  RuntimeSessionController --> AgentWriteDiffGate : FIFO queue mutex
  RuntimeSessionController --> CruseFormSanitizer : normalized PII filter
  AgentWriteDiffGate --> CareBasketStore : queues pendingDiffQueue
  WriteWindowLauncher --> CareBasketStore : injects clientAttemptId
  WriteWindowLauncher ..> WriteWindow : Path B reserve-popup.html
```

### 4.2 End-to-End Runtime, Guard, Note Isolation & Dual-Path Write-Window Flow

1. **Zero Notes & Zero Raw PII Spans in `SlyDataVault` (`PRIV-008`, `OPP-S3-005`):**
   - `SlyDataVault` strictly holds `{ householdIncomeUsd, householdSize, insuranceTier, allergies }` and computes `deriveAnonymizedFplBracket()`.
   - `NoteRedactorPanel.tsx` processes pasted notes via `ClinicalNoteRedactor.redactTransient` (`<= 50 ms`), holding `ephemeralNotePreview` strictly inside React component-local `useState<string>("")` and registering `transientRedactedPiiSpans` in a volatile session callback ref wiped on unmount and `wipeAllLocalData()` (`0` bytes in `SlyDataVault`, `Engine` `sly_data`, `sessionStorage`, or `localStorage`).
2. **Cognizant `boot()` + `AssistantMount` + React Coexistence (`OPP-S3-001`, `OPP-S3-003`):**
   - `src/agent/site.ts` exports `AssistantMount` (`GREETING`, `DIALOGS`, `review`, `reviewDetails`, `consent`, `focusConsentCard`, `keepFocusInChat`) matching `templates/site.js` & `tests/agentified.test.mjs`, dynamically importing `new URL("./runtime/index.js", siteBase).href` inside `if (typeof window !== "undefined")`.
   - `EngineBootAdapter` runs `boot("#agent-app", { originUrl, sandboxWorkerUrl })` so OpenRouter/Otari OAuth PKCE callbacks, EU Otari (`otk_v1_eu_`), `publisher_funded` key handling, `[data-ns-slot="settings"]`, `onActionConfirm` (`compile_doctor_subsidy_packet`), and `setActionWindowPrompt` execute identically to Cognizant's runtime specification, while `CopilotCrusePanel.tsx` renders `CruseFormSanitizer.sanitize(rawCruse)` via pure React 19 JSX (`0` `dangerouslySetInnerHTML`).
   - Both `src/agent/site-actions.ts` and `src/bridge/bridge-actions.ts` import **only** `@carebasket/runtime-bridge/action-adapter` (`<= 15 KB` gzipped transitive chunk cap, `OPP-S3-010`) and static `SEEDED_*_RXCUIS` constants from `@carebasket/contracts/common` (`OPP-S3-003`), finding `StoreBridgeRegistry.get(...)` populated synchronously regardless of React mount timing.
3. **Pre-`alwaysAllowed` `requestConsent` + Scoped Fetch/Bridge Hooks (`OPP-S3-002`):**
   - `TransportEgressInterceptor.wrapEngineRequestConsent` intercepts `engine.requestConsent` **before** `engine`'s internal `alwaysAllowed` shortcut; `installScopedTransportHooks` wraps `window.fetch` (adding `6,000 ms` `AbortController` peer GET timeouts and inspecting `/mcp` POST JSON-RPC bodies, bypassing `llm_router.base_url`/`byok_router`) and scoped hidden bridge `<iframe>` `postMessage` targets (**zero** global `MessageChannel` wrapping).
4. **Race-Free `SpecialistWriteGuard` & FIFO `AgentWriteDiffGate` (`OPP-S3-002`, `OPP-S3-005`):**
   - Local `website_*` write adapters serialize through an async FIFO execution context capturing immutable `invocationAgentName` per tool call (`carebasket_concierge` vs `assistance_navigator`), guaranteeing concurrent tool calls in one LLM turn never overwrite each other's identity (`SPECIALIST_WRITE_FORBIDDEN` returned non-throwing).
   - `AgentWriteDiffGate` serializes concurrent write proposals via an internal FIFO promise chain (`queueChain`) pushing/resolving inside `CareBasketStore.pendingDiffQueue[]`.
5. **Dual-Path `GreenLeaf` Write Window (`WriteWindow` + `WriteWindowLauncher`, `OPP-S3-001`, `OPP-S3-008`):**
   - **Path A (LLM Agent via `bridge/action-bridge.html` + `setActionWindowPrompt`):** `reserve_pickup_basket` passes `@carebasket/runtime-bridge`-injected CSPRNG `clientAttemptId`, opens `action-bridge.html` via Cognizant's `onActionWindowPrompt` synchronous gesture trigger, and executes `WriteWindow.start(args, context)`.
   - **Path B (Direct Guided Visual UI via `public/bridge/reserve-popup.html` + `WriteWindowLauncher.launchSync`):** Synchronous zero-`await` `window.open()` opens `/bridge/reserve-popup.html` (`COOP: unsafe-none`, loading `/bridge/write-window.js` + static `/bridge/write-window.css`), runs an origin-verified `"BRIDGE_READY"` -> `"BRIDGE_INIT"` `postMessage` handshake with `clientAttemptId`, and invokes the shared `WriteWindow.start` engine.
   - Inside `WriteWindow` (`write-window.ts`, `write-window-client.ts`, `write-window-view.ts`, `<= 75 LOC` each): verifies `window.top === window` & exact `callerOrigins`, pre-validates via `POST /api/pharmacy/quotes` (`PREVALIDATING`), locks `state.submitting = true` before `await fetch(POST /api/pharmacy/reservations)` (`SUBMITTING`), tracks `clientAttemptId` in GreenLeaf `sessionStorage`, treats pre-submit window `X`-close / Cancel as `{ ok: false, cancelled: true }`, and keeps post-submit socket drops open (`POLLING_UNKNOWN`) with *"Check Hold Status"* polling `GET /by-idempotency/:clientAttemptId` (`202 pending: true` aware).

---

## 5. Module Boundaries, Crosswalk Traceability & `git-pr-guard.mjs` Slicing

### 5.1 Static Boundary Enforcement Rules

| Rule ID | Scope Enforced | Mechanism | Failure Condition |
|---|---|---|---|
| `BND-01` | `services/api/src/domain/**` | TypeScript path check + ESLint `no-restricted-imports` | Any import from `express`, `mongoose`, `mongodb`, `node:http`, `application/`, `infrastructure/`, or `http/`. |
| `BND-02` | `services/api/src/application/**` | ESLint `no-restricted-imports` | Any import from `infrastructure/`, `http/`, or Express/Mongo driver packages. |
| `BND-03` | `apps/*/src/**` & `packages/*/src/**` | Package `"exports"` + `no-restricted-imports` | Deep internal imports (`@carebasket/*/src/*`), cross-app imports, `react` inside `site-actions.ts`/`bridge-actions.ts`, or runtime `dependencies` in `packages/privacy-firewall`. |
| `BND-04` | All React/TSX & `write-window*` files | ESLint `react/no-danger` + grep gate | Any `dangerouslySetInnerHTML`, `innerHTML`, or `eval` fails CI (`write-window-view.ts` builds DOM strictly via `document.createElement` + `textContent`). |
| `BND-05` | Production UI Roots (`ui-boundary.json`) | Root `node .agents/scripts/ui-boundary-guard.mjs --source --artifact` | Forbidden path patterns, harness markers (`@ui-harness`), `ui-harness/` imports, OR `warnInProductionPatterns` literals (`John Doe`, `@example.com`, `lorem ipsum`, `Acme Corp`) even inside placeholders (`OPP-S3-011`). |
| `BND-06` | `<= 100 LOC` Vertical Slice Cap | `node .agents/scripts/git-pr-guard.mjs --strict` | Every PR / commit slice touches `<= 5` non-exempt files and `<= 100` net LOC **including tests**. |

### 5.2 `SRS.md` §1.2 & `SYSTEM.md` -> Stage 3 Class Crosswalk (`OPP-S3-004`, `OPP-S3-008`)

| Stage 1/2 Name (`SRS.md` §1.2 / `SYSTEM.md`) | Stage 3 Reconciled Class / Collaborator Module(s) | Package / Layer | Target LOC Ceiling (Excl. Tests) |
|---|---|---|---|
| `ClinicalNoteRedactor` (`<= 80 LOC`) | `ClinicalNoteRedactor` (`clinical-note-redactor.ts`) | `@carebasket/privacy-firewall` | `<= 65 LOC` |
| `EgressFirewallPolicy` (`<= 90 LOC`) | `EgressFirewallPolicy` (`egress-firewall-policy.ts`) + `PiiPatternScanner` + `CompactQueryFormatter` | `@carebasket/privacy-firewall` | `<= 65 LOC` / `<= 65 LOC` / `<= 45 LOC` |
| `Rfc8785Canonicalizer` (`<= 70 LOC`) | `JcsReceiptSigner` (`jcs-receipt-signer.ts`) | `@carebasket/privacy-firewall` | `<= 65 LOC` |
| `FplBracketAnonymizer` | `FplBracketNormalizer` (`fpl-bracket-normalizer.ts`) | `@carebasket/privacy-firewall` | `<= 40 LOC` |
| `AgentWriteDiffGate` (`<= 85 LOC`) | `AgentWriteDiffGate` (`agent-write-diff-gate.ts`, FIFO mutex) | `@carebasket/runtime-bridge` | `<= 65 LOC` |
| `CruseFormSanitizer` (`<= 75 LOC`) | `CruseFormSanitizer` (`cruse-form-sanitizer.ts`, normalized PII scan) | `@carebasket/runtime-bridge` | `<= 70 LOC` |
| `RuntimeSessionController` | `RuntimeSessionController` + `EngineBootAdapter` + `TransportEgressInterceptor` | `@carebasket/runtime-bridge` | `<= 65` / `<= 60` / `<= 70 LOC` |
| `McpJsonRpcController` (`<= 90 LOC`) | `McpController` (`Layer 1`) + `McpJsonRpcService` (`Layer 2`) | `services/api` | `<= 45 LOC` / `<= 65 LOC` |
| `CivicRxQueryService` / `FederalEnrichmentAdapter` | `DrugCatalogService` + `SubsidyMatcherService` + `NihRxNormAdapter` + `OpenFdaAdapter` | `services/api` | `<= 65` / `<= 55` / `<= 60` / `<= 60 LOC` |
| `LlmGatewayService` (`<= 95 LOC`) + `ModelAliasTranslator` | `LlmGatewayService` + `SseLineFramer` + `ModelAliasTranslator` + `OtariSseAdapter` + `FailoverSseAdapter` | `services/api` | `<= 70` / `<= 55` / `<= 40` / `<= 65` / `<= 65 LOC` |
| `InventoryQueryUseCase` & `QuoteCalculationUseCase` | `PharmacyInventoryService` (`listInventory`, `computeQuote`) | `services/api` | `<= 65 LOC` |
| `CreatePickupHoldTransactionUseCase` (`<= 95 LOC`) | `ReservationHoldService` + `HoldTransactionRunner` | `services/api` | `<= 65 LOC` / `<= 65 LOC` |
| `StageBoardUseCase` & `UpdateHoldStatusUseCase` | `ReservationQueryService` + `StageBoardReadyUseCase` + `UpdateHoldStatusUseCase` + `PinLockoutService` | `services/api` | `<= 65` / `<= 60` / `<= 70` / `<= 60 LOC` |
| `ExpirySweepUseCase` (`<= 85 LOC`) | `ReservationExpirySweeper` (`reservation-expiry-sweeper.ts`, uses `IClock`) | `services/api` | `<= 65 LOC` |
| `PharmacySseBroadcaster` (`<= 90 LOC`) | `PharmacySseController` (`Layer 1` headers/sink) + `SingleNodeSseBroker` (`Layer 4`) | `services/api` | `<= 50 LOC` / `<= 70 LOC` |
| `WriteWindow` (`bridge/write-window.ts`) | `WriteWindow` (`write-window.ts`) + `WriteWindowClient` (`write-window-client.ts`) + `WriteWindowView` (`write-window-view.ts`) | `apps/greenleaf-web` | `<= 75` / `<= 65` / `<= 75 LOC` |
| `MongoSchemaBootstrap` & `SeedPacks` (`DATABASE_DESIGN.md` §4 & §7.2) | `mongo-schema-bootstrap.ts`, `persistence/validators/*.validator.ts`, `persistence/indexes/*.indexes.ts`, `seeds/packs/*.seed.ts`, `seed-runner.ts` | `services/api` | `<= 30–75 LOC` per file |
| `ApiContainer` (`container.ts`) | `ApiContainer` (`container.ts`) + `container/{core,civicrx,pharmacy,llm}.ts` | `services/api` | `<= 45` / `<= 55` / `<= 55` / `<= 65` / `<= 45 LOC` |

> **Atomic PR Slicing Guidance (`git-pr-guard.mjs --strict`, `OPP-S4-009`):** Because `git-pr-guard.mjs` counts implementation + test LOC together against `100 LOC` and `5` files (and does **not** exempt `persistence/` or `seeds/`), `/plan` places each `<= 60–75 LOC` collaborator or `<= 80 LOC` validator/index/seed-pack slice alongside a focused `<= 25–30 LOC` smoke/contract test in one PR OR pairs a `<= 75 LOC` module PR followed immediately by a stacked `<= 95 LOC` test PR (`test(<module>): verify ...`). Note `RateLimitGuard` executes 60-second sliding-window per-IP throttles in-memory (`replicas: 1` MVP, `<= 10k` bounded ring) while reserving `MongoRateLimitRepository` for UTC daily quotas (`DATABASE_DESIGN.md` §4.8).

### 5.3 Complete Requirement-to-Class & Module Traceability Matrix

| Requirement ID | Owning Package / App / Layer | Implementing Classes / Modules / Functions |
|---|---|---|
| `FR-001` | `apps/carebasket-web` | `CarePackSelector`, `MedicationSearchBox`, `CareBasketStore.applyBasketOperations` |
| `FR-002` | `@carebasket/privacy-firewall`, `apps/carebasket-web` | `ClinicalNoteRedactor.redactTransient`, `NoteRedactorPanel` (local `useState` preview + volatile span ref; `0` bytes in `SlyDataVault`) |
| `FR-003` | `@carebasket/privacy-firewall`, `apps/carebasket-web` | `SlyDataVault`, `FplBracketNormalizer.computeFplBracket`, `CareBasketStore.setSlyProfile`, `CareBasketStore.wipeAllLocalData` |
| `FR-004` | `apps/carebasket-web`, `services/api` | `SavingsComparisonBoard`, `DrugCatalogItem.matchesAllergyTags`, `DrugCatalogService`, `SubsidyMatcherService` |
| `FR-005` | `@carebasket/ui-kit` | `AccessibilityModeProvider`, `StackedCardReflow` |
| `FR-006` | `@carebasket/runtime-bridge`, `apps/carebasket-web` | `site-actions.ts` (`./action-adapter`), `AgentWriteDiffGate` (`pendingDiffQueue[]`), `WriteDiffReviewCard` |
| `FR-007` | `apps/carebasket-web`, `@carebasket/runtime-bridge` | `carebasket_desk.hocon`, `EngineBootAdapter`, `RuntimeSessionController`, `SpecialistWriteGuard`, `CruseFormSanitizer`, `CopilotCrusePanel` |
| `FR-008` | `@carebasket/ui-kit`, `@carebasket/runtime-bridge` | `ConsentCardModal`, `TransportEgressInterceptor` (pre-`alwaysAllowed` `requestConsent`), `RuntimeSessionController.cancelActiveTurn` |
| `FR-009` | `@carebasket/privacy-firewall`, `@carebasket/ui-kit`, `apps/carebasket-web` | `JcsReceiptSigner`, `PrintableActionPacketShell`, `DoctorActionPacketView` |
| `FR-010` | `apps/*`, `public/runtime/index.js` | `agent-manifest.json` (`byok_router`), `EngineBootAdapter.boot` mounting `[data-ns-slot="settings"]` + OAuth PKCE |
| `FR-011` | `apps/civicrx-web` | `CivicRxStore`, `DrugExplorerTable`, `EquivalenceDrawer`, `SubsidyRuleExplorer` |
| `FR-012` | `apps/civicrx-web` | `civicrx_commons.hocon`, `agent-manifest.json` (`allowed_peers` self-origin), `site-actions.ts`, `bridge/bridge-actions.ts` (`./action-adapter`) |
| `FR-013` | `services/api`, `apps/civicrx-web` | `McpController`, `McpJsonRpcService`, `apps/civicrx-web/api/mcp-proxy.ts` |
| `FR-014` | `services/api` (`Layer 2` & `Layer 4`) | `DrugCatalogService`, `NihRxNormAdapter`, `OpenFdaAdapter`, `CircuitBreaker`, `MongoRxCacheRepository` |
| `FR-015` | `apps/greenleaf-web`, `services/api` | `PharmacyCatalogView`, `PharmacyInventoryStock.computeLineTotalCents`, `PharmacyInventoryService` |
| `FR-016` | `apps/greenleaf-web` | `greenleaf_pharmacy.hocon`, `site-actions.ts`, `bridge/bridge-actions.ts` (`./action-adapter`) |
| `FR-017` | `apps/greenleaf-web`, `@carebasket/runtime-bridge` | `WriteWindow` (`write-window.ts`, `write-window-client.ts`, `write-window-view.ts`), `public/bridge/reserve-popup.html`, `public/bridge/write-window.css`, `WriteWindowLauncher` |
| `FR-018` | `apps/greenleaf-web`, `services/api` | `PickupBoardLiveView`, `GreenLeafStore`, `PharmacySseController`, `SingleNodeSseBroker`, `ReservationQueryService`, `StageBoardReadyUseCase`, `UpdateHoldStatusUseCase` |
| `FR-019` | `apps/carebasket-web`, `@carebasket/runtime-bridge` | `carebasket_desk.hocon` (`rxguard_commons`), `TransportEgressInterceptor` (`6,000 ms` GET timeout) |
| `FR-020` | `services/api` (`Layer 1`, `Layer 2`, `Layer 4`) | `LlmGatewayController`, `LlmGatewayService`, `SseLineFramer`, `ModelAliasTranslator`, `OtariSseAdapter` (+breaker), `FailoverSseAdapter` (+breaker) |
| `FR-021` | `services/api` | `CivicRxController`, `DrugCatalogService`, `SubsidyMatcherService`, `MongoDrugRepository`, `MongoAssistanceRepository` |
| `FR-022` | `services/api` (`Layer 2`, `Layer 3`, `Layer 4`) | `PharmacyController`, `ReservationHoldService`, `HoldTransactionRunner`, `StageBoardReadyUseCase`, `UpdateHoldStatusUseCase`, `PinLockoutService`, `ReservationExpirySweeper`, `RxCui`, `MongoSessionTransactionManager` |
| `FR-023` | `services/api` (`Layer 2`, `Layer 4`) | `IdempotencyLeaseCoordinator`, `StageBoardReadyUseCase` (`tx: TxContext`), `MongoIdempotencyRepository` |
| `FR-024` | `@carebasket/runtime-bridge`, `apps/greenleaf-web`, `services/api` | `WriteWindowLauncher`, `UnknownOutcomeRecoveryCard`, `ReservationQueryService.lookupByIdempotency` (`202 pending: true`) |
| `NFR-001`..`NFR-011` | Workspace-wide | `tsconfig.base.json`, `scripts/vite-agentic-plugin.mjs`, `container/*`, `AccessibilityModeProvider`, `StackedCardReflow`, `persistence/indexes/*`, `mongo-schema-bootstrap.ts`, `CircuitBreaker`, `build-all-networks.mjs` |
| `SEC-001`..`SEC-012` | `@carebasket/privacy-firewall`, `@carebasket/runtime-bridge`, `services/api`, `vercel.json` | `EgressFirewallPolicy`, `PiiPatternScanner`, `TransportEgressInterceptor`, `CruseFormSanitizer`, `SpecialistWriteGuard`, `AgentWriteDiffGate`, `ScryptPinHasherAdapter`, `PinLockoutService`, `PinInvalidError`, `EdgeProxyIpResolver`, `AuthHeaderGate` (post-rate-limit), `GlobalCorsMiddleware`, `HelmetSecurityMiddleware`, `RateLimitGuard`, `BodySizeAndNoSqlGuard` |
| `PRIV-001`..`PRIV-008` | `@carebasket/privacy-firewall`, `apps/carebasket-web`, `services/api` | `SlyDataVault`, `FplBracketNormalizer`, `ClinicalNoteRedactor`, `NoteRedactorPanel` (zero-storage), `JcsReceiptSigner`, `PickupReservationAggregate.toPublicBoardProjection`, `ReservationExpirySweeper`, `website_get_workspace_state` |
| `OPS-001`..`OPS-008` | `services/api`, `scripts/`, `apps/*` | `ErrorBoundaryMiddleware`, `HealthController`, `persistence/validators/*`, `persistence/indexes/*`, `persistence/mongo-schema-bootstrap.ts`, `seeds/packs/*`, `seed-runner.ts`, `verify-spec-s6.mjs`, `verify-headers.mjs`, `ui-boundary-guard.mjs`, `dev-multi-origin.mjs` |
