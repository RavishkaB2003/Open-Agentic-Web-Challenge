# Software Requirements Specification (SRS) — CareBasket Federated Prescription Savings Ecosystem

## 1. Document Control, Software Decomposition, Slices & Access Control

| Field | Value |
|---|---|
| **Document ID** | `CB-SPEC-SRS-001` |
| **Standard Alignment** | ISO/IEC/IEEE 29148:2018 (Software Requirements Specification) |
| **Upstream Baselines** | [URS.md](./URS.md) (`URS-001`..`URS-018`), [SYSRS.md](./SYSRS.md) (`SYS-001`..`SYS-022`) |
| **Companion Persistence & Architecture** | [DATA_MODEL.md](../architecture/DATA_MODEL.md), [DATABASE_DESIGN.md](../database/DATABASE_DESIGN.md) (`CB-DB-DESIGN-001`), [DEBATE_LEDGER.md](../reviews/DEBATE_LEDGER.md) (`CB-DEBATE-LEDGER-001`) |
| **Normative Runtime Spec** | Cognizant Worldwide Agentic Web MVP Profile 0.3 (`worldwide-agentic-web-mvp-0.3`) |
| **Version** | `1.2.0` (Stages 1–4 Reconciled Canonical Baseline) |
| **Status** | Stage 4 Harmonized (`PROPOSITION -> OPPOSITION -> FINALIZER`) |
| **Requirement ID Governance** | Requirement IDs (`FR-001`..`FR-024`, `NFR-001`..`NFR-011`, `SEC-001`..`SEC-012`, `PRIV-001`..`PRIV-008`, `OPS-001`..`OPS-008`) are immutable and never renumbered once baselined |

### 1.1 Monorepo Software Architecture & Dependency DAG
The software system is organized as a TypeScript workspace monorepo enforcing a strict Directed Acyclic Graph (DAG) of public module boundaries:

1. **Shared Workspace Libraries (`packages/*`):**
   - `@carebasket/contracts`: Zero-runtime-side-effect TypeScript DTOs, strict Zod `.strict()` validation schemas, standardized error envelopes (`403 PIN_INVALID`, split `401`/`403` pharmacist token errors), CMS NADAC / RxNorm / PAP / `allergyClassTags` domain types, CRUSE schemas (`./cruse`), static catalog RxCUIs, and MCP JSON-RPC 2.0 message schemas.
   - `@carebasket/privacy-firewall`: Strictly zero-runtime-dependency (`dependencies: {}`) deterministic browser JavaScript module implementing (a) transient in-memory clinical-note PII redaction, (b) `sly_data` + token-boundary PII + `<= 140`-character outbound egress firewall inspection (`EgressFirewallPolicy`, `PiiPatternScanner`, `CompactQueryFormatter`), (c) local income-to-FPL bracket k-anonymizer (`FplBracketNormalizer`), and (d) RFC 8785 (JCS) canonical JSON `SHA-256` receipt sealing & verification via Web Crypto API (`JcsReceiptSigner`).
   - `@carebasket/runtime-bridge`: Reusable adapter driving Cognizant's unmodified `public/runtime/index.js` (`boot()` + `AssistantMount` + `onActionConfirm` + `setActionWindowPrompt`) alongside `site-actions.ts`, `bridge-actions.ts` (`./action-adapter` `<= 15 KB` cap), and `write-window.ts` synchronously against React 19 + vanilla Zustand stores (`StoreBridgeRegistry`), enforcing pre-`alwaysAllowed` `engine.requestConsent` + scoped `fetch`/bridge iframe transport inspection (zero global `MessageChannel` monkeypatching), FIFO queued `pendingDiffQueue[]` confirmation (`AgentWriteDiffGate`), race-free per-invocation specialist write prohibition (`SpecialistWriteGuard`), normalized identifier/title CRUSE `form` sanitization (`CruseFormSanitizer`), scoped `6,000 ms` `AbortController` peer GET timeouts, and CSPRNG `clientAttemptId` injection (`WriteWindowLauncher`).
   - `@carebasket/ui-kit`: Shared WCAG 2.2 AA React 19 design-token primitives, 1-click *Large-Type & Plain-English* adaptive provider with automatic stacked vertical card reflow (`< 768px`, Large-Type, or `>= 150%` zoom), `prefers-reduced-motion` utilities, accessible Consent Card modal primitives, and `@media print` clinical packet layout components.
2. **Owned Frontend Applications (`apps/*`):**
   - `apps/carebasket-web` (*Origin 1*, dev `http://localhost:5173`): Patient & Caregiver Savings Desk + `carebasket_desk` 2-agent Neuro SAN bundle.
   - `apps/civicrx-web` (*Origin 2*, dev `http://127.0.0.1:5174` + same-origin `/mcp` route/proxy): Public Generic Equivalence & Co-Pay Subsidy Authority + `civicrx_commons` network & open read bridge.
   - `apps/greenleaf-web` (*Origin 3*, dev `http://[::1]:5175`): Independent Local Pharmacy Storefront + `greenleaf_pharmacy` network, stock read bridge, top-level `write-window.js` popup, and live masked SSE Pharmacist Pickup Board.
3. **Backend Application Service (`services/api`, dev `http://127.0.0.1:8787`):**
   - Node.js 22+ LTS + Express + TypeScript + Mongoose/MongoDB Driver + Helmet + Zod, structured under **4-Layer OOP Clean Architecture** (`Layer 1 Controllers` -> `Layer 2 Application Services` -> `Layer 2/3 Port Interfaces` & `Domain Entities & Policy Guards` <- `Layer 4 Repositories & External Adapters`) wired via constructor Dependency Injection (`replicas: 1` single active MVP instance).

```mermaid
flowchart TD
  subgraph Apps["Frontend Applications & Backend Service"]
    CBApp["apps/carebasket-web (Origin 1 localhost:5173 React 19 + Zustand + carebasket_desk)"]
    CRXApp["apps/civicrx-web (Origin 2 127.0.0.1:5174 React 19 + civicrx_commons + /mcp proxy)"]
    GLApp["apps/greenleaf-web (Origin 3 ::1:5175 React 19 + greenleaf_pharmacy + SSE Board)"]
    APISvc["services/api (Node.js 22 Express OOP Clean Architecture)"]
  end

  subgraph SharedPackages["Reusable Workspace Packages (Unidirectional DAG)"]
    UIKit["@carebasket/ui-kit (WCAG 2.2 AA Tokens, Large-Type, Card Reflow, Print)"]
    BridgePkg["@carebasket/runtime-bridge (Diff Gate, Specialist Guard, CRUSE Sanitizer, Timeout)"]
    FWPkg["@carebasket/privacy-firewall (Transient Redactor, 140-Char Firewall, RFC 8785 JCS)"]
    Contracts["@carebasket/contracts (Strict Zod Schemas, DTOs, Error & MCP Types)"]
  end

  CBApp --> UIKit
  CBApp --> BridgePkg
  CBApp --> FWPkg
  CBApp --> Contracts

  CRXApp --> UIKit
  CRXApp --> BridgePkg
  CRXApp --> Contracts

  GLApp --> UIKit
  GLApp --> BridgePkg
  GLApp --> Contracts

  APISvc --> Contracts
  UIKit --> Contracts
  BridgePkg --> Contracts
  BridgePkg --> FWPkg
  FWPkg --> Contracts
```

### 1.2 Vertical Slice & Clean Architecture Use-Case Decomposition (`<= 100 LOC` Planning Map)
To satisfy `AGENTS.md` §12 (`<= 100 LOC` vertical implementation slices) without renumbering immutable `FR-001`..`FR-024` IDs, coarse requirements decompose into bounded single-responsibility classes and handlers:

| Parent Requirement | Decomposed Vertical Slice / Use-Case Component | Target Layer / Module | Estimated Size & Single Responsibility |
|---|---|---|---|
| `FR-002` + `SEC-001` | `ClinicalNoteRedactor` (`<= 65 LOC`), `EgressFirewallPolicy` (`<= 65 LOC`), `PiiPatternScanner` (`<= 65 LOC`), `CompactQueryFormatter` (`<= 45 LOC`) | `packages/privacy-firewall` | Transient clipboard PII stripping + pharmacology-safe 140-char egress inspection |
| `FR-006` + `FR-007` | `AgentWriteDiffGate` (`<= 65 LOC`) + `CruseFormSanitizer` (`<= 70 LOC`) + `EngineBootAdapter` (`<= 60 LOC`) | `packages/runtime-bridge` | FIFO `pendingDiffQueue[]` write confirmation + normalized PII CRUSE filter + `boot()` adapter |
| `FR-009` + `PRIV-006` | `JcsReceiptSigner` (`<= 65 LOC`) + `DoctorActionPacketView` (`<= 95 LOC`) | `packages/privacy-firewall` & `apps/carebasket-web` | Deterministic JCS SHA-256 ledger sealing + `@media print` action packet |
| `FR-013` + `FR-014` | `McpController` (`<= 45 LOC`) + `McpJsonRpcService` (`<= 65 LOC`) + `NihRxNormAdapter` / `OpenFdaAdapter` (`<= 60 LOC` each) | `services/api` | Stateless JSON-RPC 2.0 `/mcp` router + `3,500 ms` NIH/openFDA cached adapters |
| `FR-020` | `LlmGatewayService` (`<= 70 LOC`) + `SseLineFramer` (`<= 55 LOC`) + `ModelAliasTranslator` (`<= 40 LOC`) | `services/api` | Otari streaming proxy + `4,000 ms` failover + OpenRouter/Gemini model map |
| `FR-022a` (`FR-022`) | `PharmacyInventoryService` (`listInventory` & `computeQuote`, `<= 65 LOC`) | `services/api` | Read-only shelf stock queries + `NADAC * qty + USD 4.00/item` quote computation |
| `FR-022b` (`FR-022`) | `ReservationHoldService` (`<= 65 LOC`) + `HoldTransactionRunner` (`<= 65 LOC`) | `services/api` | Sorted-`rxcui` ACID `withTransaction`, OCC `version`, external `scrypt` PIN, 40-bit claim code |
| `FR-022c` (`FR-022`) | `StageBoardReadyUseCase` (`<= 60 LOC`), `UpdateHoldStatusUseCase` (`<= 70 LOC`), `PinLockoutService` (`<= 60 LOC`), `ReservationQueryService` (`<= 65 LOC`) | `services/api` | Masked `boardEntryId` tx staging + PIN (`403 PIN_INVALID`)/operator completion, lockout reset & stock restore |
| `FR-022d` (`FR-022`) | `ReservationExpirySweeper` (`<= 65 LOC`) | `services/api` | Boot / `60s` / lazy CAS transactional restoration (`RESERVED/READY -> EXPIRED`) |
| `FR-018` + `FR-022e` | `PharmacySseController` (`<= 50 LOC`) + `SingleNodeSseBroker` (`<= 70 LOC`) | `services/api` | Masked `GL-****XX` SSE stream (`ISseClientSink`), `streamEpoch-seq` IDs, 5-min ring buffer & snapshot fallback |
| `FR-023` | `IdempotencyLeaseCoordinator` (`<= 85 LOC`) | `services/api` | Pre-transaction `15,000 ms` `IN_FLIGHT` lease acquire, replay, and transient error cleanup |

### 1.3 Named Roles, Action-Resource Permission Matrix, Session & Tenant Model (`AGENTS.md` §4)

| Role / Caller Identity | Resource Scope | Create | Read | Update | Delete | Export | Admin / Special Action | Auth / Boundary Authority |
|---|---|---|---|---|---|---|---|---|
| **Anonymous Patient / Caregiver** (*Origin 1 Tab*) | Local `sly_data`, CareBasket Basket, Staged Diffs, Doctor Action Packet | Yes (Local) | Yes (Local + CivicRx/GreenLeaf Reads) | Yes (Explicit UI or Diff Confirm) | Yes (1-Click Local Wipe) | Yes (Print / Offline HTML + JCS Receipt) | Consent Card `Allow/Always/Decline` | Browser origin `carebasket` (`localhost:5173`); deny-by-default `sly_data` |
| **Peer Agentic Caller (`*`)** | Public Manifests, `.network.json`, `.well-known/*`, `CivicRx` Bridge & `/mcp`, `GreenLeaf` Stock Read Bridge | No | Yes | No | No | No | No | `Access-Control-Allow-Origin: *` read-only; zero `sly_data` or visitor state |
| **Allowlisted `CareBasket` Write-Window Caller** | `GreenLeaf` `reserve_pickup_basket` (`write-window.js`) | Yes (Via Top-Level Popup Only) | Yes | No | No | Receipt Only (`GL-XXXXXXXX`, Total, Expiry) | No | Exact `callerOrigins` (`carebasket` origin only, never `*`) + `window.top === window` |
| **Public Pharmacist Board Viewer** (*Origin 3 UI*) | `GreenLeaf` Inventory & Live SSE Pickup Board (`boardEntryId`, `GL-****XX`) | No | Yes (Masked Board Only) | `stage-ready` Only (`RESERVED -> READY_FOR_PICKUP`) | No | No | No | Owned `GreenLeaf` origin; full `GL-XXXXXXXX` codes masked (`GL-****XX`) |
| **PIN-Holder Pickup Claimant** | Own `GreenLeaf` Hold (`:code` = `GL-XXXXXXXX` + 4-digit PIN) | No | Capability Lookup via 128-bit `clientAttemptId` | `COMPLETED` or `CANCELLED` (via Valid Full Code + PIN) | No | No | No | 40-bit `GL-XXXXXXXX` + `scrypt` PIN; 5-attempt lockout scoped per `(code, callerIpHmac)` |
| **Pharmacist Operator** (*Optional Counter Override*) | Any `GreenLeaf` Hold & Locked-Out PIN Reset | No | Yes | `READY_FOR_PICKUP`, `COMPLETED`, `CANCELLED` | No | No | Unlock 20-attempt Global PIN Lockout | Server-only `X-Pharmacist-Token` matching `DEMO_PHARMACIST_TOKEN` (entered manually, never in Vite JS) |

- **Default-Deny, Separation & Reauthentication Baseline:** All non-public mutating endpoints reject requests lacking an allowlisted `Origin` (`403`), valid `Idempotency-Key` (`400`), valid `If-Match` version (`400`/`409`), or strict Zod payload conformance (`400`). There are no persistent user accounts, sessions, or cookies; `sly_data` is scoped strictly per browser origin tab (isolated across `localhost`, `127.0.0.1`, and `[::1]` locally), while shared pharmacy stock uses single-storefront public inventory with capability-isolated `GL-XXXXXXXX` / `clientAttemptId` hold ownership (zero cross-tenant leakage).
- **Data Classification Summary:** *Public Civic Data* (`drugs_nadac`, `assistance_programs`, `pharmacy_inventory`), *Pseudonymous Operational Hold Data* (`pickup_reservations` containing masked `GL-****XX` public labels + `scrypt` PIN hashes + zero PII), and *Ephemeral Client-Only Private Context* (`sly_data` household income/tier/allergies + transient unpersisted clipboard paste text).

---

## 2. Functional Requirements (`FR-001` – `FR-024`)

### 2.1 Origin 1 — `CareBasket` Frontend, `sly_data` Vault & 2-Agent Network

- **`FR-001` — Common Care Packs & Debounced Medication Autocomplete UI:**
  `apps/carebasket-web` SHALL render 4 curated 1-click Common Care Packs (*Type 2 Diabetes Starter*, *Heart & Blood Pressure*, *Asthma & Daily Allergy*, *Senior Monthly Maintenance*, up to `6` items each for single-turn AI federation) and a debounced (`200 ms`) medication search combobox (`GET /api/civicrx/drugs/search`) allowing visitors to add, update quantity (`30`, `60`, or `90` units), or remove medications in the Zustand basket slice while incrementing integer `basketVersion` (`1, 2, ...`) on every mutation.

- **`FR-002` — Transient In-Memory Prescription Note Redactor & Allowlist Pill Bridge:**
  `apps/carebasket-web` SHALL process pasted prescription or discharge text strictly inside a transient function scope in browser memory using `@carebasket/privacy-firewall`, replacing labeled headers (`Patient:`, `Name:`, `Caregiver:`, `Provider:`, `Dr.`), greeting salutations and signature names (`Hi|Hello|Dear <Capitalized Name>`), dates of birth, phone numbers, email addresses, street addresses, SSNs, and MRNs with deterministic `[REDACTED_<TYPE>]` markers in `<= 50 ms`. The raw clipboard string SHALL be dropped immediately after redaction (`0` bytes written to `sly_data`, `sessionStorage`, or `localStorage`); only an ephemeral in-memory `redactedNotePreview`, an explicit best-effort redaction notice, and allowlist-matched catalog drug pills SHALL be displayed, transferring **only** visitor-confirmed pills into the basket.

- **`FR-003` — Browser-Local `sly_data` Household Profile Vault & Instant Wipe:**
  `apps/carebasket-web` SHALL maintain `household_income` (integer USD `0`..`150000`), `household_size` (integer `1`..`8`), `insurance_tier` (`"UNINSURED_CASH" | "MEDICARE_PART_D" | "COMMERCIAL_HIGH_DEDUCTIBLE" | "MEDICAID_STATE"`), and `allergies` (`string[]` bound to curated pharmacological class chips and active-ingredient names) inside an isolated Zustand `slyDataSlice` bound strictly to the Neuro SAN runtime's local `sly_data` store (excluding raw clinical notes completely), deriving an anonymized `fplBracket` (`"FPL_UNDER_135" | "FPL_135_150" | "FPL_150_250" | "FPL_250_400" | "FPL_OVER_400"`) locally and providing a 1-click *"Clear All My Data"* wipe action.

- **`FR-004` — Deterministic Pre-AI Savings, AB-Generic & Class-Allergy Comparison Engine:**
  Whenever basket items or derived `fplBracket` / `insurance_tier` / `allergies` change, `apps/carebasket-web` SHALL deterministically fetch and compute AB-rated generic alternatives, CMS NADAC unit benchmarks, estimated monthly savings versus retail brand baselines, local ingredient AND `allergyClassTags` cross-reactivity flags (for example, flagging `Amoxicillin` when `Penicillin` is active, accompanied by the mandatory disclaimer *"Ingredient/Class Match Only — Always verify allergies with your pharmacist"*), and preliminary LIS/PAP subsidy matches without invoking any LLM endpoint.

- **`FR-005` — 1-Click Large-Type & Plain-English Caregiver Mode with Card Reflow:**
  `@carebasket/ui-kit` SHALL expose an `AccessibilityModeProvider` toggled by a single header button on `CareBasket` (and available across sibling apps) that switches root CSS custom properties to Large-Type scale (`>= 20px` body copy, `1.6` line-height, `>= 48x48 CSS px` interactive controls, `>= 7:1` contrast), automatically reflows multi-column medication comparison and CRUSE `table` grids into stacked vertical cards on viewports `< 768px` or when Large-Type / `>= 150%` zoom is active, and renders sixth-grade plain-English explanations for all clinical and subsidy terms.

- **`FR-006` — CareBasket Local `website_*` Site Actions & `@carebasket/runtime-bridge` Staged Diff Gate:**
  `apps/carebasket-web/src/agent/site-actions.ts` (compiled via multi-entry Vite Rollup to unhashed `dist/site-actions.js`) SHALL register four local site actions (`availability: "local"`, listed in `agent-manifest.json` `actions.agentTools`) bound synchronously to Zustand via `@carebasket/runtime-bridge`: `get_workspace_state` (`effect: "read"`, returning masked `GL-****XX` only to LLMs), `upsert_medication_basket` (`effect: "write"`), `apply_savings_plan` (`effect: "write"`), and `compile_doctor_subsidy_packet` (`effect: "irreversible"`, reading full `GL-XXXXXXXX` locally from Zustand and requiring fresh same-turn `expectedVersion` and `quotedTotalCents`). Because Cognizant's unmodified `runtime/` executes `effect: "write"` immediately without a prompt, `@carebasket/runtime-bridge` SHALL intercept agent-initiated `upsert_medication_basket` and `apply_savings_plan` calls behind an explicit visitor-confirmed staged diff card (*"Apply Changes to My Basket"* / *"Discard"*, returning `{ ok: false, errorCode: "VISITOR_DECLINED_CHANGE" }` cleanly without throwing on decline) prior to mutating canonical basket state. `CareBasket` SHALL omit `bridge/bridge-actions.js` so `bridge/action-bridge.html` exports zero tools externally.

- **`FR-007` — CareBasket 2-Agent Network (`carebasket_desk`), `boot()` Lifecycle Guards, Compact Templates & Normalized CRUSE Sanitizer:**
  `apps/carebasket-web` SHALL publish `carebasket_desk.hocon` compiled to `carebasket_desk.network.json` (`linking.imports: []`, full partner URLs in `tools` and `link_labels`) booted via Cognizant's `runtime/index.js` (`boot` + `AssistantMount` + `onActionConfirm` + `setActionWindowPrompt` + `[data-ns-slot="settings"]`) with React 19 JSX UI rendering:
  1. `carebasket_concierge` (*front agent*): invoked by *"Find My Lowest-Cost Safe Plan"* or chat; owns local `website_*` tools, sanitized React-rendered CRUSE UI proposals (`choice`, `report`, `table`), and compact `<= 140`-char delegation to `GreenLeaf` (`rxcui x qty` strings) and `RxGuard` (capping single-turn federated AI baskets at `maxItems: 6`); and
  2. `assistance_navigator` (*internal specialist agent*): invoked via plain `request` string delegation; queries `CivicRx Commons` (`civicrx_commons`, which calls same-origin `/mcp` with **1** Consent Card total) using compact `rxcui x qty` + `fplBracket` + `insurance_tier` tokens (`<= 140` chars).
  Both `.hocon` instructions and `@carebasket/runtime-bridge` per-invocation agent tracking SHALL block `assistance_navigator` from executing any `website_*` write or irreversible tool by returning `{ ok: false, errorCode: "SPECIALIST_WRITE_FORBIDDEN" }` (never throwing), `AgentWriteDiffGate` SHALL queue concurrent writes in `pendingDiffQueue[]` via FIFO mutex, and `CruseFormSanitizer` SHALL validate against `@carebasket/contracts/cruse` while scanning normalized keys (`toLowerCase().replace(/[^a-z0-9]/g, "")`) plus `form.title`, `field.title`, `description`, `autocomplete`, `format: "password"`, and `x-ui.enumLabels` for PII/PIN fields or bundled `irreversible` actions prior to React rendering.

- **`FR-008` — Plain-English Cross-Origin Consent Card, Focus Manager & Cancel Escape Hatch:**
  `apps/carebasket-web` SHALL bind `engine.onConsent` to an accessible Consent Card component that: (a) opens strictly after `SEC-001` egress firewall validation passes, (b) displays partner brand label, destination origin host, purpose of contact, and the complete un-truncated outbound request (`<= 140` chars), (c) focuses the Consent Card heading (unless the visitor is typing inside an outside page form) and restores focus on resolution, (d) supports `allow`, `always` (session-scoped to that host), and `decline` (graceful partial-plan continuation), and (e) pairs with a prominent *"Cancel Waiting Turn"* button to abort stalled remote turns cleanly.

- **`FR-009` — Printable & Mobile-Ready Doctor Action Packet with Verifiable RFC 8785 SHA-256 Receipt:**
  Upon visitor confirmation of `compile_doctor_subsidy_packet`, `apps/carebasket-web` SHALL render a dedicated Doctor Action Packet view and `@media print` document containing: current vs proposed AB-rated generic medications, matched LIS/PAP steps, `RxGuard` & local class-allergy alerts, `GreenLeaf` full private pickup claim code (`GL-XXXXXXXX`) + locked total + expiration (when reserved), a human-readable contacted-origins table, the 64-hex `SHA-256` receipt digest, the exact **RFC 8785 (JCS)** canonical JSON preimage (inspectable on screen, downloadable, and appended compactly for audit), and a 1-click *"Verify SHA-256 Seal"* local verification button.

- **`FR-010` — Discreet BYOK Router Configuration Pill (`byok_router`):**
  Each owned frontend SHALL mount Cognizant's runtime `data-ns-slot="settings"` inside a discreet *"Bring Your Own AI"* pill drawer supporting 1-click `Connect with OpenRouter` (validated on `http://localhost:5173` for `CareBasket`), `Connect with Otari`, or custom HTTPS/loopback OpenAI-compatible router URL, model ID, and API key entry, plus a 1-click *Delete Setup* button wiping stored BYOK profiles and reverting to `llm_router.base_url`.

### 2.2 Origin 2 — `CivicRx Commons` Frontend, Bridge & Same-Origin `/mcp` Authority

- **`FR-011` — CivicRx Public Medication & Subsidy Explorer Frontend:**
  `apps/civicrx-web` SHALL render a public civic reference application enabling visitors and researchers to search medications by brand, generic ingredient, or RxCUI, inspect FDA Orange Book AB-rated equivalence groups, examine `allergyClassTags`, compare CMS NADAC unit costs against retail cash baselines, and filter Medicare Extra Help (LIS) and Manufacturer PAP rules by FPL bracket and insurance tier.

- **`FR-012` — CivicRx Single-Agent Network (`civicrx_commons`), Self-Origin `allowed_peers` & Non-Overlapping Read Bridge:**
  `apps/civicrx-web` SHALL publish `civicrx_commons.hocon` / `civicrx_commons.network.json` (front agent: `civicrx_advisor`, `allowed_peers` explicitly listing `CivicRx`'s own origin so same-origin `/mcp` passes `_assertAllowedPeer`, `actions.agentTools: ["get_civicrx_page_facts"]`) routing drug equivalence, NADAC benchmark, and subsidy matching directly to its 3 same-origin `/mcp` tools (preventing tool duplication and model tool-choice oscillation) while exposing `get_civicrx_page_facts` (`effect: "read"`, `callerOrigins: ["*"]`) in `src/agent/site-actions.ts` (`availability: "local"`) and `src/bridge/bridge-actions.ts` (`availability: "bridge"`, compiled unhashed via Rollup).

- **`FR-013` — CivicRx Same-Origin Proxied & CORS-Enabled Streamable HTTP `/mcp` Server:**
  `services/api` SHALL expose a stateless, CORS-enabled (`Access-Control-Allow-Origin: *`) Model Context Protocol Streamable HTTP endpoint at `/mcp`—also proxied/routed same-origin on `CivicRx Commons` (`https://civicrx.<domain>/mcp` / `http://127.0.0.1:5174/mcp`)—implementing JSON-RPC 2.0 `initialize`, `notifications/initialized`, `ping`, `tools/list`, and `tools/call` for `civicrx_lookup_equivalence`, `civicrx_nadac_quote`, and `civicrx_match_subsidies` (accepting `1..6` RxCUIs in single-turn AI federation and `1..15` RxCUIs for direct REST/MCP clients).

- **`FR-014` — Federal NIH RxNorm & openFDA Live Enrichment Adapter with TTL Cache:**
  `services/api` SHALL implement `RxNormAdapter` (`https://rxnav.nlm.nih.gov/REST/rxcui.json` and `/related.json`) and `OpenFdaAdapter` (`https://api.fda.gov/drug/ndc.json` and `/drugsfda.json`) behind a 24-hour MongoDB TTL cache (`rx_lookup_cache`). On cache miss, adapters query federal endpoints with a `3,500 ms` `AbortSignal.timeout`; on upstream timeout or HTTP error, the service falls back transparently to seeded `drugs_nadac` documents tagged with `provenance.sourceMode = "SEEDED_FALLBACK"`.

### 2.3 Origin 3 — `GreenLeaf Community Pharmacy` Frontend, Write Window & Live SSE Board

- **`FR-015` — GreenLeaf Transparent Independent Pharmacy Catalog & Storefront UI:**
  `apps/greenleaf-web` SHALL render a clearly badged reference independent community pharmacy storefront displaying live stock quantities, OCC `version` numbers, transparent formula pricing (`CMS NADAC unit cost * quantity + $4.00 flat dispensing fee per prescription line item`), store hours, prescription verification policy, and a live masked Pharmacist Pickup Board tab.

- **`FR-016` — GreenLeaf Single-Agent Network (`greenleaf_pharmacy`) & Bridge `agentTools`:**
  `apps/greenleaf-web` SHALL publish `greenleaf_pharmacy.hocon` / `greenleaf_pharmacy.network.json` (front agent: `greenleaf_pharmacist_desk`) declaring `actions.agentTools: ["check_stock_and_price", "get_pickup_board_summary", "reserve_pickup_basket"]`. Compiled `src/agent/site-actions.ts` (`dist/site-actions.js`) SHALL register `check_stock_and_price` (`effect: "read"`) and `get_pickup_board_summary` (`effect: "read"`, `callerOrigins: []`); compiled `src/bridge/bridge-actions.ts` (`dist/bridge/bridge-actions.js`) SHALL share `check_stock_and_price` (`availability: "bridge"`, `callerOrigins: ["*"]`) and register bridge-only `reserve_pickup_basket` (`bridge/write-window.js`). `greenleaf_pharmacist_desk` instructions SHALL NOT name `reserve_pickup_basket`, write descriptions SHALL include `"only when the visitor asks"`, and `GreenLeaf`'s `testActionsMatchManifest` SHALL permit bridge-only `reserve_pickup_basket`.

- **`FR-017` — GreenLeaf Top-Level Own-Origin Pickup Reservation Bridge (`write-window.js`):**
  `apps/greenleaf-web/src/bridge/write-window.ts` (compiled unhashed to `dist/bridge/write-window.js` alongside static `public/bridge/write-window.css` and `public/bridge/reserve-popup.html`) SHALL register `reserve_pickup_basket` (`effect: "irreversible"`, `availability: "bridge"`, `callerOrigins: ["<CareBasket Origin>"]` — strictly exact origin, never `"*"`, `confirmsInWindow: true`, `180,000 ms` timeout). Upon invocation via either Path A (agent-initiated `bridge/action-bridge.html` + `setActionWindowPrompt`) or Path B (CareBasket Guided Visual UI launching `public/bridge/reserve-popup.html` via `WriteWindowLauncher`):
  1. `@carebasket/runtime-bridge` mints/overwrites CSPRNG `crypto.randomUUID()` `clientAttemptId` locally (recording it in `unknownOutcomeSlice`) and `CareBasket` launches the popup via a synchronous zero-`await` `window.open()` inside the visitor's direct click of the *"Open GreenLeaf Window"* button (rendering a fallback retry tap button if popup blocking returns `null`);
  2. `write-window.js` (served under `/bridge/*` with `COOP: unsafe-none`, `CORP: cross-origin`, zero `X-Frame-Options`, and explicit replacement CSP excluding `frame-ancestors`) asserts `window.top === window` prior to rendering any confirmation UI (aborting immediately if framed);
  3. `execute` pre-validates requested `items` and `quotedTotalCents` against `POST /api/pharmacy/quotes` and returns `{ ok: false, errorCode, message }` prior to showing the form if stock is insufficient or stale;
  4. Renders GreenLeaf's own-origin confirmation UI displaying line-item prices (`NADAC * qty + USD 4.00/item`), locked total, 24-hour hold policy, required **4-digit numeric Pickup PIN** (`^\d{4}$`), optional 2–3 character counter initials (`^[A-Z]{2,3}$`), *Confirm 24-Hour Pickup Hold*, and *Cancel*;
  5. Submits directly from GreenLeaf's origin to `POST /api/pharmacy/reservations` using `Idempotency-Key: clientAttemptId` (persisted in GreenLeaf `sessionStorage` while open) and displays an in-window *"Check Hold Status"* lookup button (zero auto-retry, waiting cleanly on `202 pending: true`) if `fetch` drops; and
  6. Returns strictly `{ ok: true, reservationCode, maskedCode, expiresAt, lockedTotalCents, reservationVersion, lineItems }` (or `{ ok: false, cancelled: true, reason: "VISITOR_CANCELLED" }` on Cancel) via `postMessage`—returning the 40-bit `GL-XXXXXXXX` claim code exclusively to `write-window.js` / `CareBasket`'s private Zustand receipt and never returning PIN or initials to any agent.

- **`FR-018` — Live DoS-Resilient SSE Pharmacist Pickup Board & Status Progression UI:**
  `apps/greenleaf-web` SHALL connect via `EventSource` to `GET /api/pharmacy/events`, rendering live anonymous reservation cards displaying `boardEntryId`, masked code (`GL-****XX`), `status`, `stagedBy` (`"BOARD_VIEWER" | "PHARMACIST_OPERATOR"`), `counterInitials`, line items, locked dollar total, expiration countdown, and `reservationVersion`—never displaying full `GL-XXXXXXXX` codes on the public board. If an incoming SSE frame exhibits a `reservationVersion` gap, the client SHALL re-fetch `GET /api/pharmacy/reservations`. Evaluators/pharmacists may perform non-destructive shelf-prep staging (`RESERVED -> READY_FOR_PICKUP`) via `PATCH /api/pharmacy/board/:boardEntryId/stage-ready` with `Idempotency-Key` + `If-Match` + `10 req/min` throttling, while `COMPLETED` and `CANCELLED` require `PATCH /api/pharmacy/reservations/:code/status` supplying the **full** `GL-XXXXXXXX` code + valid 4-digit `pickupPin` (or interactive server-only `X-Pharmacist-Token` operator unlock).

### 2.4 External Community Peer Composition & Core Backend Services

- **`FR-019` — RxGuard Commons External Peer Composition:**
  `carebasket_desk` SHALL declare `https://ihnpop.github.io/rxguard-commons/rxguard_commons` in `carebasket_concierge.tools`, `link_labels` (`"RxGuard Medication Safety Commons"`), empty `linking.imports: []`, and `agent-manifest.json` `allowed_peers` (`https://ihnpop.github.io`), sending compact `<= 140`-char generic ingredient+dose strings (`maxItems: 6`) to execute `RxGuard`'s read bridge tools (`callerOrigins: ["*"]`) inside the caller's browser tab under scoped `6,000 ms` fetch timeouts.

- **`FR-020` — Zero-Key SSE LLM Proxy with Two-Phase Deferred Commit, Model Alias Translation & `req.on("close")` Abort:**
  `services/api` SHALL expose `OPTIONS`/`GET /api/llm/v1/models` and `POST /api/llm/v1/chat/completions` (`text/event-stream`) restricting publisher-funded calls strictly to `"alibaba/qwen3.8-flash"`. `LlmGatewayService` SHALL keep HTTP headers uncommitted while line-buffering primary **Mozilla Otari** (`https://api.otari.ai/api/v1/chat/completions`) frames (ignoring `: ...` keepalives), committing `200 text/event-stream` (`X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`, compression excluded) **only when the first valid `choices[0].delta` JSON chunk arrives**; failing over within `4,000 ms` via `ModelAliasTranslator` (`qwen/qwen3.8-flash` on OpenRouter; `gemini-2.5-flash` on Gemini; or `BACKUP_LLM_MODEL_OVERRIDE`) prior to header commit (`502` JSON / `429 text/plain` + CORS if both fail pre-commit); emitting `LLM_STREAM_INTERRUPTED` + `[DONE]` on post-commit drops; and aborting upstream `fetch()` immediately on `req.on("close")`.

- **`FR-021` — CivicRx Drug Search, Equivalence & Subsidy REST Endpoints:**
  `services/api` SHALL expose `GET /api/civicrx/drugs/search`, `GET /api/civicrx/drugs/:rxcui/equivalence`, and `POST /api/civicrx/subsidies/evaluate` backed by `DrugCatalogRepository` and `AssistanceProgramRepository` with `allergyClassTags` metadata and deterministic NADAC-vs-retail savings math.

- **`FR-022` — Transactional Pharmacy Quotes, Sorted-RxCUI OCC Holds, Status Transitions & 3-Tier Expiry Sweep:**
  `services/api` SHALL expose `GET /api/pharmacy/inventory`, `POST /api/pharmacy/quotes`, `POST /api/pharmacy/reservations`, `GET /api/pharmacy/reservations`, `GET /api/pharmacy/reservations/by-idempotency/:clientAttemptId`, `GET /api/pharmacy/reservations/:code`, `PATCH /api/pharmacy/board/:boardEntryId/stage-ready`, and `PATCH /api/pharmacy/reservations/:code/status`. Multi-item reservations, status transitions, and expiry sweeps SHALL run inside `MongoSessionTransactionManager.withTransaction` (explicit `startTransaction` / `commitTransaction` / `abortTransaction` loop with `maxConflictRetries = 2` within `3,000 ms`, never `session.withTransaction()`): (1) rejecting duplicate `rxcui` lines via Zod, (2) locking `pharmacy_inventory` rows in ascending lexicographical `rxcui` order verifying `version === expectedVersion`, `availableUnits >= quantity`, and `unitNadacCents === quotedUnitNadacCents`, (3) throwing `TransactionConflictExhaustedError` on exhausted transient `WriteConflict` (`code 112`) so Layer 2 use cases populate `409 OCC_VERSION_CONFLICT` with fresh post-abort `currentResource`, (4) classifying `E11000` by `err.keyPattern` (re-minting `ClaimCode` on code collision vs `clientAttemptId` replay) and enforcing `expiresAt > now` on `COMPLETED`, `CANCELLED`, and `READY_FOR_PICKUP`, (5) broadcasting SSE events strictly post-commit across holds, status updates, and expiry sweeps, and (6) restoring expired hold stock atomically (`RESERVED|READY_FOR_PICKUP -> EXPIRED`) via a 3-tier CAS expiry sweep (process startup, `60s` interval, and lazy on-access expiry).

- **`FR-023` — Fenced (`leaseToken`) Atomic `Idempotency-Key` Deduplication Service:**
  `services/api` SHALL enforce a mandatory `Idempotency-Key` header (`16`..`128` ASCII chars) on `POST /api/pharmacy/reservations`, `PATCH /api/pharmacy/board/:boardEntryId/stage-ready`, and `PATCH /api/pharmacy/reservations/:code/status`: computing `requestHash` over canonical `JCS({ method, canonicalPath, ifMatchVersion, body })` (binding `:boardEntryId`/`:code` and `If-Match`); acquiring/reclaiming an atomic `IN_FLIGHT` record stamped with a CSPRNG **`leaseToken` (UUID v4)** and `15,000 ms` `leaseExpiresAt` lease (verifying matching `requestHash` during expired-lease takeover); updating `IN_FLIGHT -> COMPLETED` **atomically inside `MongoSessionTransactionManager.withTransaction`** alongside domain mutation (and storing `requestHash` on `pickup_reservations` for `24h–96h` post-TTL replay verification); returning `409 IDEMPOTENCY_IN_FLIGHT` on active overlap; returning `422 IDEMPOTENCY_PAYLOAD_MISMATCH` on digest divergence; replaying cached `COMPLETED` `200`/`201` responses; and releasing `{ scopedKey, state: "IN_FLIGHT", leaseToken }` via `releaseLeaseOnFailure` on **all** post-lease `4xx`/`5xx` failures across both `POST /reservations` and `PATCH` status/staging endpoints.

- **`FR-024` — Bridge-Injected `clientAttemptId` Unknown-Outcome Classification & `IN_FLIGHT`-Aware Recovery:**
  `@carebasket/runtime-bridge` (Origin 1) SHALL locally mint/overwrite CSPRNG `crypto.randomUUID()` `clientAttemptId` immediately prior to launching `write-window.js` (Origin 3). `@carebasket/runtime-bridge` and `write-window.js` SHALL classify any post-dispatch network disconnect, timeout, or dropped `postMessage` channel during a `"write"` or `"irreversible"` action as `{ status: "unknown", clientAttemptId }`, prohibiting automatic retries and enabling both GreenLeaf's window and CareBasket's recovery UI to poll `GET /api/pharmacy/reservations/by-idempotency/:clientAttemptId` (waiting cleanly on `202 pending: true` during active `IN_FLIGHT` leases or hydrating/retrying on `200`).

---

## 3. Non-Functional Requirements (`NFR-001` – `NFR-011`)

- **`NFR-001` — OOP Clean Architecture, Module Boundaries & Non-Bundled Runtime:**
  `services/api` SHALL enforce strict 4-layer OOP Dependency Inversion (`Layer 1 Controllers` -> `Layer 2 Application Services` -> `Layer 2/3 Port Interfaces` & `Domain Entities / Policy Guards` <- `Layer 4 Concrete Repositories & External Adapters`) wired via constructor Dependency Injection (`strict: true`, `noImplicitAny: true`, zero circular imports). Vite multi-entry Rollup builds SHALL compile `site.ts`, `site-actions.ts`, and `bridge/*.ts` to deterministic unhashed filenames while externalizing `/runtime/*` (`rollupOptions.external`) and banning `dangerouslySetInnerHTML` across all React packages.
- **`NFR-002` — Static Artifact & Manifest Delivery Latency:**
  CDN-hosted static assets and Agentic Web artifacts (`agent-manifest.json`, `*.network.json`, `links.json`, `agent-mcp.json`, `.well-known/*`, `bridge/*`) SHALL achieve Edge TTFB p50 `<= 80 ms` and p95 `<= 250 ms` (`0 ms` cold start).
- **`NFR-003` — API, MCP & Harmonized SSE Latency Budgets:**
  Warm/seeded CivicRx REST and `/mcp` calls SHALL complete within Express ingress-to-flush p50 `<= 120 ms` and p95 `<= 400 ms` (cold NIH/openFDA enrichment p95 `<= 1,800 ms`); GreenLeaf ACID OCC reservations SHALL complete within p50 `<= 180 ms` and p95 `<= 600 ms`; and SSE board propagation SHALL meet server commit-to-socket-flush p95 `<= 150 ms`, local/CI dual-browser E2E commit-to-DOM-render `< 500 ms`, and nominal WAN commit-to-DOM-render `<= 1,000 ms` (`1,500 ms` hard ceiling).
- **`NFR-004` — LLM Streaming Time-To-First-Token (TTFT) & Failover Bound:**
  `POST /api/llm/v1/chat/completions` SHALL achieve p50 `<= 900 ms` and p95 `<= 2,200 ms` TTFT on primary Mozilla Otari and trigger backup failover within `4,000 ms` when primary fails or stalls before emitting SSE chunks.
- **`NFR-005` — Neuro SAN Instruction, `CALL_BUDGET` & Frontend Bundle Budgets:**
  Every agent's expanded instructions SHALL be `< 5,000` characters; every single model call prompt + tool JSON Schema payload SHALL be `< 16,000` characters (`CALL_BUDGET`); and each frontend's critical initial JS+CSS transfer size SHALL be `<= 220 KB` gzipped.
- **`NFR-006` — WCAG 2.2 Level AA & Cognitive Accessibility Compliance:**
  All screens, Consent Cards, `write-window.js` forms, and sanitized CRUSE cards SHALL pass `axe-core` WCAG 2.2 AA (`0` critical/serious findings), maintain `>= 4.5:1` contrast (`>= 7:1` in Large-Type mode), maintain `>= 44x44 CSS px` targets (`>= 48x48 CSS px` in Large-Type mode), support complete keyboard navigation, and honor `prefers-reduced-motion: reduce`.
- **`NFR-007` — Responsive Stacked Card Reflow (`375px` + `200%` Zoom) & Print Fidelity:**
  All three web apps SHALL automatically reflow multi-column medication comparison and CRUSE `table` layouts into stacked vertical cards on `< 768px` viewports or whenever Large-Type Mode / `>= 150%` zoom is active, exhibiting zero horizontal scrollbars across `375px` (`40px` zoomed text) to `1440px`, while `@media print` formats Letter/A4 Doctor Packets cleanly.
- **`NFR-008` — MongoDB Atlas M0 Storage & Index Efficiency:**
  Total persisted MongoDB storage (documents + indexes across all 7 collections) SHALL remain `< 150 MB` within the `512 MB` Atlas M0 free tier, backed by compound indexes covering all hot predicates (`IXSCAN` verified, zero `COLLSCAN`) and `maxPoolSize: 10`.
- **`NFR-009` — Upstream Fault Tolerance, Circuit Breaking & Scoped Peer GET Timeouts:**
  Backend external HTTP adapters SHALL enforce `AbortSignal.timeout` deadlines (`3,500 ms` NIH/openFDA; `4,000 ms` LLM TTFT / `45,000 ms` total stream) and half-open circuit breakers (`30s` open after `5` consecutive failures). In the browser without editing `public/runtime/*`, `@carebasket/runtime-bridge` SHALL apply a scoped `6,000 ms` `AbortController` timeout wrapper on cross-origin peer artifact/MCP GET requests (explicitly excluding `/api/llm/*` SSE streams and 3-minute `write-window.js` user flows) plus a user *"Cancel Waiting Turn"* control.
- **`NFR-010` — Cross-Platform Deterministic Build Reproducibility:**
  `build_network.mjs` and monorepo build scripts SHALL execute deterministically on Node.js 22+ LTS across Windows, macOS, and Linux without Python, Docker, or hosted Neuro SAN Studio servers.
- **`NFR-011` — Availability SLOs, RTO/RPO & Zero-Downtime Rollback Targets:**
  Static CDN frontend and public agent origins SHALL achieve `>= 99.9%` monthly availability (`0 ms` cold start); `services/api` SHALL achieve `>= 99.5%` monthly availability; recovery objectives SHALL meet `RTO <= 15 minutes` via immutable release rollback and `RPO = 0` for versioned seed catalog data and committed holds.

---

## 4. Security Requirements (`SEC-001` – `SEC-012`)

- **`SEC-001` — Dual-Seam Key-Aware Deterministic Egress Firewall (`<= 140` Chars & PII):**
  `@carebasket/privacy-firewall` and `@carebasket/runtime-bridge` SHALL inspect outbound partner network calls (`engine.requestConsent` *prior* to `Engine`'s `alwaysAllowed` cache shortcut AND outbound transport seams wrapping `window.fetch` for `/mcp` & peer manifests plus scoped hidden bridge `<iframe>` `postMessage` targets—never monkeypatching global `MessageChannel` used by React 19's scheduler), blocking execution (`EGRESS_FIREWALL_BLOCKED` / actionable `EGRESS_TOO_LONG (<N>/140 chars): shorten to compact canonical format`) if:
  1. Normalized outbound text length `> 140` characters;
  2. Normalized text matches:
     - `sly_data.household_income` on word boundaries `\b` when `>= 1000` (excluding tokens prefixed by `RxCUI`, suffixed by `mg|mcg|g|ml|iu|%|x\d+`, **residing under JSON keys `rxcui`, `rxcuis`, `fromRxcui`, or `toGenericRxcui`, or matching active basket catalog RxCUIs**) or whenever preceded by currency markers (`$` / `USD`);
     - `sly_data.allergies[]` tokens (`>= 3` chars) when accompanied by allergy context or standalone non-catalog allergy markers; or
     - Any discovered span in transient `redactedPiiSpans[]` (patient names, MRNs, phones, emails, DOBs, addresses extracted during note paste—**never** catalog medication names); or
  3. Normalized text matches deterministic PII patterns: email (`[^\s@]+@[^\s@]+\.[^\s@]+`), phone (`(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}`), SSN (`\b\d{3}-\d{2}-\d{4}\b`), MRN/patient labels (`\b(?:MRN|SSN|DOB|Patient)\s*[:#]?\s*\w+`), DOB (`\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b`), currency (`\$\s?\d[\d,]*`), or pharmacology-safe street address (`\b\d{1,5}\s+(?:[A-Z][a-z]+\s+){1,3}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Ln|Dr|Ct)\.?\b` explicitly excluding `\b\d+\s*(?:mg|mcg|g|ml)\s+(?:DR|ER|SR|XR|CR|IR|LA)\b` and `St\.?\s+John`).

- **`SEC-002` — Strict Cross-Origin Write Allowlisting (`callerOrigins`):**
  `GreenLeaf`'s `reserve_pickup_basket` bridge action SHALL configure `callerOrigins` strictly to the exact `CareBasket` origin (`["https://carebasket.<domain>"]` in production; `["http://localhost:5173"]` in local dev) and SHALL NEVER contain `"*"`. Both `bridge/action-bridge.html` and `write-window.js` SHALL verify `event.origin` against `callerOrigins` before processing messages.

- **`SEC-003` — Pickup PIN Cryptographic Hashing, Bounded Semaphore & Non-Rolled-Back Lockouts:**
  The 4-digit pickup PIN submitted in `write-window.js` SHALL be validated (`^\d{4}$`), hashed server-side using Node.js `crypto.scrypt` (`N=16384, r=8, p=1`, keylen `32`, unique 16-byte `crypto.randomBytes(16)` salt) behind a bounded max-`4` concurrency async semaphore, and verified via `crypto.timingSafeEqual`. `UpdateHoldStatusUseCase` / `PinLockoutService` SHALL check hold existence, expiry, and lockouts **before** executing `scrypt`, return explicit `403 PIN_INVALID` on attempts `1..4`, persist failed PIN increments via non-transactional atomic `findOneAndUpdate` (never rolled back on invalid PIN), and prune/cap `pinLockoutsByIp` at `<= 100` active entries per hold. Public boards and SSE streams SHALL emit only `boardEntryId` and `maskedCode` (`GL-****XX`), reserving full 40-bit Crockford Base32 claim codes (`GL-XXXXXXXX`) exclusively for the reservation receipt and `by-idempotency` capability lookup. Failed PIN lockouts (`5` consecutive failures in `15 minutes` -> `429 PIN_LOCKED_OUT`) SHALL be scoped per `(reservationCode, callerIpHmac)` so remote attackers cannot lock out the pharmacy counter IP, backed by a `20`-attempt cross-IP global ceiling resettable only via valid `X-Pharmacist-Token`.

- **`SEC-004` — Zero-Key LLM Gateway Abuse Controls, `OPTIONS` Preflight & Global Error CORS:**
  `POST /api/llm/v1/chat/completions` SHALL: (a) enforce `RateLimitGuard` **ahead** of `AuthHeaderGate` so `Authorization` header floods are throttled, (b) deterministically reject (`400 Bad Request`, `UNEXPECTED_CLIENT_AUTH_HEADER`) any request carrying an `Authorization` header (never forwarding client keys), (c) verify `Origin` against exact owned frontend origins (`403 Forbidden`), (d) reject malformed JSON (`400`, `SyntaxError`), bodies `> 64 KB` (`413`, `entity.too.large`), and `messages.length > 32` (`400`), (e) restrict `model` strictly to `"alibaba/qwen3.8-flash"`, (f) clamp `max_tokens <= 1200`, and (g) enforce `TRUST_PROXY_HOPS`-verified (`1` hop) per-IP sliding-window quotas (`20 req/min`, `150 req/day`, `<= 60,000` estimated tokens/IP/day) plus the MongoDB-persisted global daily publisher spend cap (`llm:global:<UTC_YYYY_MM_DD>`), returning `429 text/plain` when exceeded. Allowlisted `Origin` CORS middleware SHALL execute globally **before** `express.json()` and error handlers, and `OPTIONS /api/llm/v1/*` SHALL allow `Authorization` in `Access-Control-Allow-Headers` so owned-origin `400`/`413`/`429`/`502`/`503` responses always reach client handlers with `Access-Control-Allow-Origin` and `Vary: Origin`.

- **`SEC-005` — BYOK Credential Isolation & Secret Redaction:**
  When a visitor activates `byok_router`, their API key SHALL remain strictly in origin-scoped browser storage, be transmitted exclusively to their chosen `byok_router` URL (never to `llm_router.base_url`, `services/api`, peer sites, URL query strings, action arguments, or logs), and purge immediately via *Delete Setup*.

- **`SEC-006` — Differentiated CORS Policy (Public Artifacts vs Business APIs):**
  Public Agentic Web files (`agent-manifest.json`, `*.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy*.json` / `.well-known/*.json`), `GET /api/civicrx/*`, `POST /api/civicrx/subsidies/evaluate`, and `/mcp` SHALL emit `Access-Control-Allow-Origin: *` without credentials (paired with `Cross-Origin-Resource-Policy: cross-origin` and non-SPA `404` on missing assets); `/api/llm/*` and `/api/pharmacy/*` (except read-only `GET /api/pharmacy/inventory` / `POST /api/pharmacy/quotes` which support `*` bridge reads) SHALL enforce exact allowlisted owned-origin CORS reflection with `Vary: Origin`.

- **`SEC-007` — Valid W3C CSP3, `COOP`/`CORP`, Non-Overlapping Bridge Headers & Vite-External Trusted Types:**
  `/runtime/sandbox-worker.js` SHALL emit `Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'` and `Cross-Origin-Resource-Policy: cross-origin`. Production main HTML pages (`/`, `/index.html`, non-overlapping with `/bridge/*`) SHALL emit `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Cross-Origin-Resource-Policy: same-origin`, and valid W3C CSP3:
  `default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https:; frame-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; require-trusted-types-for 'script'; trusted-types agentify-website`
  *(Local Vite dev servers MAY permit scheme `http:` inside `connect-src`/`frame-src` for loopback testing, omitting invalid `http://[::1]:*` literals.)* `/bridge/*` SHALL explicitly emit `Cross-Origin-Opener-Policy: unsafe-none`, `Cross-Origin-Resource-Policy: cross-origin`, zero `X-Frame-Options`, and a complete replacement CSP **excluding `frame-ancestors`**. All Vite multi-entry builds (`preserveEntrySignatures: "strict"`, `optimizeDeps.exclude` on `@carebasket/*`) SHALL load `/runtime/index.js` dynamically from `originUrl` without static `/runtime/*` imports inside `packages/*` or `?v=` query strings so `trusted-types.js` executes strictly once, and `bridge/write-window.js` SHALL verify `window.top === window` prior to rendering its 4-digit PIN form.

- **`SEC-008` — Zod Trust-Boundary Validation & NoSQL Operator Stripping:**
  Every Express controller, `/mcp` handler, and browser action handler SHALL parse inputs with strict Zod `.strict()` schemas, rejecting unknown keys, duplicate `rxcui` line items, prototype-pollution keys (`__proto__`, `constructor`, `prototype`), and any key prefixed with `$` or containing `.` (`400 VALIDATION_ERROR`), using parameterized MongoDB queries exclusively.

- **`SEC-009` — Indirect Prompt Injection Defense, Diff Gate, Non-Throwing Specialist Block & CRUSE Sanitizer:**
  Per Cognizant MVP Profile 0.3 §5, all peer outputs remain untrusted data (`peer_policy.mode: "closed"`), all rendered text uses safe React/DOM text nodes (`0` `dangerouslySetInnerHTML`), `@carebasket/runtime-bridge` suspends agent-initiated `write` actions behind FIFO-queued visitor diff confirmation (`FR-006`, returning `{ ok: false }` cleanly without throwing on decline), blocks `assistance_navigator` per-invocation from executing any write/irreversible tool (`{ ok: false, errorCode: "SPECIALIST_WRITE_FORBIDDEN" }`), scans CRUSE `form` schemas, titles, descriptions, and password inputs (normalized identifier matching) to strip PII/PIN fields, and blocks CRUSE forms bundling `irreversible` actions with other tools.

- **`SEC-010` — Server Secret Isolation, Dual-Mode Proxy IP Verification & Startup Validation:**
  `services/api` SHALL validate all required environment variables (`MONGODB_URI`, `OTARI_API_KEY`, `BACKUP_LLM_API_KEY`, `IP_HASH_PEPPER`, `DEMO_PHARMACIST_TOKEN`, `EDGE_PROXY_SECRET`, `TRUST_PROXY_HOPS`) at startup via Zod, configure `app.set("trust proxy", env.TRUST_PROXY_HOPS)` (`1` hop) on direct routes while verifying `X-Edge-Proxy-Secret` via `crypto.timingSafeEqual` for `/mcp` edge-proxied `X-Forwarded-Client-Ip`, configure `Helmet` with `crossOriginOpenerPolicy: false`, `xFrameOptions: false`, `contentSecurityPolicy: false`, and `crossOriginResourcePolicy: { policy: "cross-origin" }`, document empty keys in `.env.example`, and NEVER embed `DEMO_PHARMACIST_TOKEN`, `EDGE_PROXY_SECRET`, or server secrets inside Vite client bundles or logs.

- **`SEC-011` — HTTPS/TLS Enforcement & Helmet Security Headers:**
  All production services SHALL require HTTPS/TLS 1.2+ and emit `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`.

- **`SEC-012` — Tiered Per-IP API & MCP Rate Limiting:**
  `services/api` SHALL enforce dual-mode verified sliding-window rate limits (`1`-hop `TRUST_PROXY_HOPS` direct; `EDGE_PROXY_SECRET`-verified `X-Forwarded-Client-Ip` on `/mcp` edge rewrites) keyed by salted daily IP HMACs: `60 req/min` on `/api/civicrx/*` and `/mcp`; `30 req/min` on `GET /api/pharmacy/inventory`, `GET /api/pharmacy/reservations*`, and `POST /api/pharmacy/quotes`; `10 req/min` on `POST`/`PATCH` `/api/pharmacy/reservations*` and `/board/*`; and `5` concurrent SSE connections per IP hash (`200` global cap) on `GET /api/pharmacy/events`, returning HTTP `429` with `Retry-After`.

---

## 5. Privacy Requirements (`PRIV-001` – `PRIV-008`)

- **`PRIV-001` — Zero-Account, Zero-Cookie, Zero-Tracker Architecture:**
  Production deployments SHALL set zero HTTP cookies, embed zero analytics/ad pixels, and require zero registration, email, or phone inputs across all flows.
- **`PRIV-002` — Deny-by-Default `sly_data` Private Context Boundary:**
  All Neuro SAN networks SHALL declare `allow_sly_data: []`; `sly_data` keys (`household_income`, `household_size`, `insurance_tier`, `allergies`) SHALL remain strictly inside browser memory and never serialize into cross-origin requests or `website_get_workspace_state` outputs.
- **`PRIV-003` — Local Income-to-FPL Bracket K-Anonymization:**
  Exact `household_income` and `household_size` SHALL convert locally in the browser into one of five coarse FPL brackets (`FPL_UNDER_135`, `FPL_135_150`, `FPL_150_250`, `FPL_250_400`, `FPL_OVER_400`) before querying `assistance_navigator`, `CivicRx Commons`, or `/api/civicrx/subsidies/evaluate`.
- **`PRIV-004` — Zero Server-Side PII/PHI Persistence in MongoDB & Logs:**
  MongoDB collections and backend logs SHALL store zero patient names, DOBs, addresses, emails, phone numbers, raw prescription notes, chat messages, LLM prompts/completions, or raw IP addresses (rate-limit keys and PIN lockout scopes use `HMAC-SHA256(clientIp, UTC_YYYY_MM_DD + IP_HASH_PEPPER)`).
- **`PRIV-005` — Zero-Model-PII Own-Origin Pharmacy Hold Data Flow:**
  Visitor pickup confirmation (`4-digit PIN` and optional counter initials) SHALL travel strictly from `GreenLeaf`'s `write-window.js` DOM -> `POST /api/pharmacy/reservations`, never entering `CareBasket`'s DOM, `postMessage` payload, Neuro SAN conversation history, or any LLM prompt.
- **`PRIV-006` — Tamper-Evident RFC 8785 (JCS) SHA-256 Privacy & Consent Receipt:**
  `@carebasket/privacy-firewall` SHALL record an in-memory session ledger (`seq`, `timestampIso`, `destinationOrigin`, `actionOrPeerName`, `outboundPayload`, `withheldSlyDataFields`, `consentDecision`), canonicalize the JSON payload deterministically per **RFC 8785 (JCS)**, compute its `SHA-256` hex digest via `crypto.subtle.digest`, and export both digest and canonical preimage on the Doctor Action Packet for 1-click independent verification.
- **`PRIV-007` — Three-Tier Transactional Expiry Sweep & Automatic TTL Cleanup:**
  `pickup_reservations` holds SHALL expire `24 hours` after creation (`expiresAt`), releasing held inventory back to `pharmacy_inventory` via a CAS transactional sweep running at `services/api` startup, every `60 seconds`, and lazily upon read/mutation (`RESERVED|READY_FOR_PICKUP -> EXPIRED`), while MongoDB TTL deletes archived reservation documents via `purgeAt = expiresAt + 72 hours` (`3 days`) to prevent TTL deletion races. `idempotency_records`, `rx_lookup_cache`, and `rate_limit_buckets` enforce `24-hour` TTL cleanup.
- **`PRIV-008` — Ephemeral Zero-Note Storage & 1-Click Right-to-Erasure Wipe:**
  `CareBasket` SHALL NEVER persist raw or redacted clinical notes (`raw_clinical_notes`) in `sly_data`, `sessionStorage`, or `localStorage`; `sly_data` and workspace state SHALL wipe cleanly to empty defaults (plus optional BYOK purge) in `< 50 ms` on clicking *"Clear All My Data"*.

---

## 6. Operational Requirements (`OPS-001` – `OPS-008`)

- **`OPS-001` — Sanitized Structured JSON Logging with Correlation IDs:**
  `services/api` SHALL propagate `X-Correlation-Id` UUID v4 on every HTTP/SSE/MCP call and emit single-line JSON logs through an explicit allowlist serializer stripping headers, PINs, keys, `X-Pharmacist-Token`, and prompts.
- **`OPS-002` — Deep Liveness & Readiness Health Probes:**
  `services/api` SHALL expose `GET /api/health/live` (`200 OK` `< 20 ms`) and `GET /api/health/ready` (`200 OK` when MongoDB `ping <= 500 ms`, `drugs_nadac >= 40`, `pharmacy_inventory >= 20`, and LLM credentials are configured; `503` otherwise).
- **`OPS-003` — Deterministic Idempotent Database Seeding & Index Provisioning:**
  `services/api` SHALL provide an idempotent seed command (`pnpm --filter @carebasket/api seed`) provisioning all compound and TTL MongoDB indexes and upserting `>= 40` real CMS NADAC records (with `allergyClassTags`), FDA Orange Book AB links, `>= 10` LIS/PAP rules, and `GreenLeaf` inventory (`version: 1`).
- **`OPS-004` — Automated Cognizant Spec §6 Interoperability & Build Verification Suite:**
  The monorepo SHALL run deterministic `node --test` suites verifying `build_network.mjs --check`, `check_partner.mjs`, `GreenLeaf` bridge-only `testActionsMatchManifest`, and all 7 Cognizant MVP Profile 0.3 §6 Interoperability Checks (`2-agent HTTPS manifest/network`, `default + BYOK inference`, `internal agent + same-origin /mcp + local action`, `consent-gated cross-origin peer load`, `BYOK key hidden from peer`, `sly_data absent at peer`, and `visible errors on invalid network, cycle, over-budget, and denied origin`).
- **`OPS-005` — Hybrid Multi-Origin Deployment & Zero-Downtime Rollback Readiness:**
  Each frontend app SHALL generate static `dist/` bundles with `_headers` / `vercel.json` enforcing `SYS-005`/`SYS-006` (including `/.well-known/nsdeploy*.json` CORS `*` and `/mcp` rewrite on `CivicRx`); `services/api` SHALL support health-checked immutable promotion and rollback within `RTO <= 15 minutes`.
- **`OPS-006` — Consumer-Clean Production Guard & UI Harness Isolation:**
  CI SHALL execute `node .agents/scripts/ui-boundary-guard.mjs` and assert production bundles contain zero `ui-harness/` imports, `llm_router.mock === false`, zero embedded `DEMO_PHARMACIST_TOKEN`, and zero developer/spec debug drawers in consumer DOM.
- **`OPS-007` — Non-PII Operational Telemetry & Budget Circuit Alerts:**
  `services/api` SHALL track in-memory + `/api/health/ready` counters (`llmPrimaryRequests`, `llmFailoverRequests`, `llmDailyBudgetUsedPct`, `occConflictCount`, `activeSseClients`, `expirySweepReleasedUnits`, `rxCacheHitCount`, `rxCacheMissCount`) emitting structured `WARN`/`ERROR` alerts when daily LLM budget exceeds `80%` or circuit breakers open.
- **`OPS-008` — Multi-Origin Developer Runbook & Linked-Site `README.md`:**
  Documentation SHALL specify 1-command local startup across `http://localhost:5173` (`CareBasket`), `http://127.0.0.1:5174` (`CivicRx`), `http://[::1]:5175` (`GreenLeaf`), and `http://127.0.0.1:8787` (`services/api`), `.env.example`, full Cognizant `linking.md` "Linked site" disclosures, and Spec §6 verification commands.

---

## 7. Complete Software Interface Contracts

### 7.1 Standardized HTTP Error Envelope & Headers
All JSON endpoints on `services/api` accept/emit `X-Correlation-Id` and return canonical JSON errors (with the sole intentional exception of `POST /api/llm/v1/chat/completions` HTTP `429`, which returns `Content-Type: text/plain; charset=utf-8` per Cognizant `bundle_and_hosting.md`). Allowlisted CORS headers apply globally before body parsing and error handling (`SEC-004`).

```json
{
  "error": {
    "code": "OCC_VERSION_CONFLICT",
    "message": "Inventory version changed since quote was generated. Re-check current stock and price.",
    "correlationId": "c9b1e6f4-6b9a-4f14-9e77-1d88a2e50a11",
    "details": {},
    "currentResource": {}
  }
}
```

### 7.2 Express REST, SSE & Streamable HTTP MCP Endpoint Contracts (`services/api`)

#### 1. `GET /api/health/live` & `GET /api/health/ready`
- **CORS:** `Access-Control-Allow-Origin: *`
- **Response `200 OK` (`/api/health/ready`):** `status: "READY"`, `checks.mongodb` (`latencyMs`, `drugsSeeded`, `inventorySeeded`), `checks.llmGateway` (`primaryConfigured`, `backupConfigured`, `dailyBudgetRemainingPct`), `503` (`DEPENDENCY_NOT_READY`) otherwise.

#### 2. `POST /api/llm/v1/chat/completions` & `GET /api/llm/v1/models` (Zero-Key SSE LLM Proxy)
- **Headers & Preflight:** `Origin` (REQUIRED — exact owned frontend origin; `403 ORIGIN_NOT_ALLOWED` otherwise), `Content-Type: application/json`. `OPTIONS /api/llm/v1/*` returns `204` allowing `Content-Type, Authorization, X-Correlation-Id` so any incoming `Authorization` header on `POST` reaches `AuthHeaderGate` and returns deterministic `400 UNEXPECTED_CLIENT_AUTH_HEADER` with CORS headers intact (never forwarded).
- **Constraints:** Body `<= 64 KB` (`413`), `messages.length <= 32` (`400`), `model` restricted strictly to `"alibaba/qwen3.8-flash"` (`GET /api/llm/v1/models` lists only `alibaba/qwen3.8-flash`), server enforces `max_tokens: 1200`. HTTP `200 text/event-stream` (`X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`, compression excluded) commits **only** upon first valid `choices[0].delta` JSON chunk; `req.on("close")` aborts upstream `fetch()` immediately.
- **Model Alias Translation Map (Failover):**

| Canonical `.hocon` Model | Primary Provider (`api.otari.ai`) | Failover: OpenRouter (`openrouter.ai`) | Failover: Google Gemini (`generativelanguage.googleapis.com`) | Custom Env Override |
|---|---|---|---|---|
| `alibaba/qwen3.8-flash` | `alibaba/qwen3.8-flash` | `qwen/qwen3.8-flash` | `gemini-2.5-flash` | `BACKUP_LLM_MODEL_OVERRIDE` |

- **Error Statuses (with Allowlisted `Access-Control-Allow-Origin` + `Vary: Origin`):** `400`, `403`, `413`, `429` (`Content-Type: text/plain; charset=utf-8`, `Retry-After: 60`), `502` (`LLM_UPSTREAMS_UNAVAILABLE`).

#### 3. `POST /mcp` & `GET /mcp` (CivicRx Public Streamable HTTP JSON-RPC 2.0 MCP Server)
- **Routing:** Directly on `services/api/mcp` AND edge-proxied same-origin on `CivicRx Commons` (`https://civicrx.<domain>/mcp` via `X-Edge-Proxy-Secret` + `X-Forwarded-Client-Ip`; dev `http://127.0.0.1:5174/mcp`).
- **CORS:** `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type, Accept, Mcp-Session-Id, X-Correlation-Id`.
- **Methods:** `initialize` (`"2025-03-26"`), `notifications/initialized`, `ping`, `tools/list`, `tools/call`:
  1. `civicrx_lookup_equivalence`: `{ "query": "string (1..80)" }` -> normalized RxCUI, ingredient, `orangeBookRating`, `allergyClassTags[]`, `abRatedGenerics[]`, provenance.
  2. `civicrx_nadac_quote`: `{ "rxcui": "string", "quantity": "integer (1..365)" }` -> `unitNadacCents`, `extendedNadacCents`, `typicalRetailBrandCents`, `estimatedSavingsCents`, `nadacEffectiveDate`.
  3. `civicrx_match_subsidies`: `{ "rxcuis": "string[] (1..15; <= 6 in AI federated calls)", "fplBracket": "...", "insuranceTier": "..." }` -> `programs[]` (`programId`, `programName`, `programType`, `coveredRxcuis`, `estimatedMonthlyCopayCapCents`, `eligibilitySummary`, `checklistSteps[]`, `officialProgramUrl`).

#### 4. `GET /api/civicrx/drugs/search`, `GET /api/civicrx/drugs/:rxcui/equivalence`, `POST /api/civicrx/subsidies/evaluate`
- **CORS:** `Access-Control-Allow-Origin: *`
- **Contracts:** `search` returns `items[]` including `rxcui`, `displayName`, `brandExamples`, `isGeneric`, `orangeBookRating`, `allergyClassTags[]`, `unitNadacCents`, `typicalRetailBrandMonthCents`, `nadacEffectiveDate`, `sourceMode`. `subsidies/evaluate` strictly rejects raw `household_income` or unknown PII keys (`400 VALIDATION_ERROR`).

#### 5. `GET /api/pharmacy/inventory` & `POST /api/pharmacy/quotes`
- **CORS:** `Access-Control-Allow-Origin: *` (read-only public shelf pricing & stock).
- **Pricing Formula:** `dispensingFeePerItemCents: 400` (`$4.00` per prescription line item); `lineTotalCents = unitNadacCents * quantity + 400`; `totalOutTheDoorCents = sum(lineTotalCents)`. Returns `inventoryVersion` per item.

#### 6. `POST /api/pharmacy/reservations` (Sorted-RxCUI ACID OCC Hold)
- **CORS:** Strictly `GreenLeaf` origin (`https://greenleaf.<domain>` / `http://[::1]:5175`).
- **Required Headers:** `Origin`, `Idempotency-Key` (`16..128` ASCII chars, equals `clientAttemptId` UUID v4 from `write-window.js`).
- **Validation:** `pickupPin` (`^\d{4}$`), optional `counterInitials` (`^[A-Z]{2,3}$`), `quotedTotalCents`, `items[]` (`1..12` items, duplicate `rxcui` rejected `400 VALIDATION_ERROR`).
- **Execution:** Acquires `15,000 ms` `IN_FLIGHT` lease stamped with CSPRNG `leaseToken`; sorts `items[]` ascending by `rxcui`; executes `withTransaction` updating `pharmacy_inventory` with OCC `version === expectedVersion`, `availableUnits >= quantity`, `unitNadacCents === quotedUnitNadacCents`; hashes PIN behind max-`4` `scrypt` semaphore; generates `boardEntryId` (UUID v4) and 40-bit Crockford Base32 `reservationCode` (`GL-7K4M9P2X`); commits `idempotency_records` `COMPLETED` inside the same transaction; emits masked `reservation.created` SSE **strictly post-commit**.
- **Response `201 Created` (only caller receipt gets unmasked `reservationCode`):**
  ```json
  {
    "boardEntryId": "a13b8e4a-8d70-4cb1-9e12-3f9b2a104c88",
    "reservationCode": "GL-7K4M9P2X",
    "maskedCode": "GL-****2X",
    "status": "RESERVED",
    "reservationVersion": 1,
    "counterInitials": "MC",
    "lockedTotalCents": 670,
    "createdAt": "2026-12-08T14:32:00.000Z",
    "expiresAt": "2026-12-09T14:32:00.000Z",
    "lineItems": [{ "rxcui": "617310", "displayName": "Atorvastatin 20 MG Oral Tablet", "quantity": 30, "lockedLineTotalCents": 670, "newInventoryVersion": 8 }]
  }
  ```
- **Error Statuses:** `400`, `403`, `409` (`OCC_VERSION_CONFLICT` including `WriteConflict` code `112` fallback | `INSUFFICIENT_STOCK` | `QUOTED_PRICE_MISMATCH` | `IDEMPOTENCY_IN_FLIGHT` — always with fresh `currentResource`), `422` (`IDEMPOTENCY_PAYLOAD_MISMATCH`), `429`.

#### 7. `GET /api/pharmacy/reservations`, `GET /api/pharmacy/reservations/by-idempotency/:clientAttemptId`, `GET /api/pharmacy/reservations/:code`
- **Public List (`GET /api/pharmacy/reservations`):** Allowlisted `GreenLeaf` origin; returns **only** `{ boardEntryId, maskedCode: "GL-****2X", status, reservationVersion, counterInitials, lockedTotalCents, createdAt, expiresAt, lineItems[] }` — **never** full `reservationCode`, `pinHash`, or `pinSalt`.
- **Capability Recovery (`GET /api/pharmacy/reservations/by-idempotency/:clientAttemptId`):** Allowlisted `CareBasket` and `GreenLeaf` origins; accepts valid 128-bit UUID v4 `clientAttemptId` (`400` otherwise) and returns `200` `{ found: true, boardEntryId, reservationCode, maskedCode, status, lockedTotalCents, expiresAt, lineItems }`, `202 Accepted` `{ found: false, pending: true, status: "IN_FLIGHT", retryAfterMs: 2000 }` when an active lease is running, or `200` `{ found: false, pending: false }`.
- **Single Hold Lookup (`GET /api/pharmacy/reservations/:code`):** Requires exact unmasked `GL-XXXXXXXX` claim code (`404` on mismatch).

#### 8. `PATCH /api/pharmacy/board/:boardEntryId/stage-ready` & `PATCH /api/pharmacy/reservations/:code/status`
- **CORS:** Strictly `GreenLeaf` origin. Requires `Idempotency-Key` and `If-Match: "<reservationVersion>"`.
- **`PATCH /api/pharmacy/board/:boardEntryId/stage-ready`:** Allows zero-login non-destructive shelf staging (`RESERVED -> READY_FOR_PICKUP`, recording `stagedBy: "BOARD_VIEWER"`) on GreenLeaf's board using opaque `boardEntryId` under `10 req/min` IP HMAC throttling; inventory remains locked.
- **`PATCH /api/pharmacy/reservations/:code/status`:** Requires **full unmasked `:code` (`GL-XXXXXXXX`)** for `COMPLETED` or `CANCELLED` (and optional `READY_FOR_PICKUP`) with **either**:
  - `verificationMode: "PICKUP_PIN"` + `pickupPin: "^\d{4}$"` (5-failure 15-min `429 PIN_LOCKED_OUT` scoped per `(reservationCode, callerIpHmac)` + 20-failure global ceiling persisted non-transactionally behind max-`4` `scrypt` semaphore); OR
  - `verificationMode: "PHARMACIST_OVERRIDE"` + header `X-Pharmacist-Token` matching server-only `DEMO_PHARMACIST_TOKEN` (`401`/`403` if absent/invalid; sets `stagedBy: "PHARMACIST_OPERATOR"` on ready transitions and can also reset PIN lockout).
- Rejects `COMPLETED` and `CANCELLED` (as well as `READY_FOR_PICKUP`) when `now >= expiresAt` (`409 RESERVATION_EXPIRED`, lazily restoring stock if unswept before running `scrypt`). `CANCELLED` restores held inventory units inside explicit transaction and emits masked SSE updates post-commit.

#### 9. `GET /api/pharmacy/events` (Live Hardened Masked SSE Stream)
- **CORS & Transport Headers:** Allowlisted `GreenLeaf` origin; emits `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`, bypasses compression, sets `req.setTimeout(0)` (`> 300s`), caps sockets (`5` per IP HMAC, `200` global), and drops slow sockets (`res.writableLength > 65_536`).
- **Wire Format:** Every non-heartbeat SSE frame emits `id: <streamEpoch>-<monotonicSeq>\n` (5-min ring buffer). Reconnections presenting `Last-Event-ID` with a stale `streamEpoch` or evicted `seq` immediately receive a fresh `event: snapshot`.
- **Payloads (Masked Only — Never Full `GL-XXXXXXXX`):**
  - `event: snapshot`: `{ "streamEpoch": "boot-9b4f", "activeReservations": [{ "boardEntryId": "...", "maskedCode": "GL-****2X", "status": "RESERVED", "reservationVersion": 1, "counterInitials": "MC", "lockedTotalCents": 670, "createdAt": "...", "expiresAt": "...", "lineItems": [...] }] }`
  - `event: reservation.created`: `{ "boardEntryId": "...", "maskedCode": "GL-****2X", "status": "RESERVED", "reservationVersion": 1, ... }`
  - `event: reservation.updated`: `{ "boardEntryId": "...", "maskedCode": "GL-****2X", "status": "READY_FOR_PICKUP", "reservationVersion": 2, "updatedAt": "..." }`
  - `event: inventory.updated`: `{ "rxcui": "617310", "availableUnits": 330, "inventoryVersion": 8, "updatedAt": "..." }`
  - `: heartbeat <isoTimestamp>` every `15 seconds`.

---

### 7.3 Complete `website_*` Site Action & Cross-Origin `bridge` Action Contracts

#### A. Origin 1 — `CareBasket` (`carebasket_desk`, `site-actions.js`, `actions.agentTools`)
> `CareBasket` exports **zero** `bridge-actions.js` tools. `@carebasket/runtime-bridge` suspends agent-initiated `write` actions behind a visitor-confirmed staged diff card and rejects write/irreversible invocations from `assistance_navigator`.

| Action Name (`website_<name>`) | `effect` | Input JSON Schema | Output JSON Schema | Refusal & Diff-Gate Conditions |
|---|---|---|---|---|
| `get_workspace_state` | `"read"` | `{ "type": "object", "properties": {}, "additionalProperties": false }` | `{ "basketVersion": "integer", "accessibilityMode": "STANDARD \| LARGE_PLAIN", "anonymizedEligibility": { "fplBracket": "string", "insuranceTier": "string", "hasAllergiesConfigured": "boolean" }, "basketItems": [{ "rxcui": "string", "displayName": "string", "quantity": "integer", "selectedOption": "BRAND \| AB_GENERIC", "unitNadacCents": "integer", "estimatedLineCents": "integer", "localAllergyWarning": "boolean", "allergyDisclaimer": "string" }], "appliedPlan": "object \| null", "greenleafHold": "{ hasHold, maskedCode, expiresAt, lockedTotalCents } \| null", "partnerPageLinks": { "civicrxUrl": "string", "greenleafUrl": "string", "rxguardUrl": "string" } }` *(Zero raw `sly_data` income, allergy names, clipboard text, or full `GL-XXXXXXXX` claim codes)* | Never refuses on valid `{}`. |
| `upsert_medication_basket` | `"write"` *(Visitor-confirmed via `@carebasket/runtime-bridge` diff card; description states "call only when the visitor asks")* | `{ "type": "object", "required": ["operations"], "additionalProperties": false, "properties": { "operations": { "type": "array", "minItems": 1, "maxItems": 6, "items": { "type": "object", "required": ["op", "rxcui"], "additionalProperties": false, "properties": { "op": { "enum": ["ADD_OR_UPDATE", "REMOVE"] }, "rxcui": { "type": "string", "pattern": "^\\d{2,12}$" }, "quantity": { "type": "integer", "enum": [30, 60, 90] } } } } } }` | `{ "ok": true, "basketVersion": "integer", "itemCount": "integer", "basketItems": "array" }` | Refuses if specialist `assistance_navigator` calls it, if `rxcui` is unknown, if basket `> 12` items, or if visitor declines the staged diff card (`VISITOR_DECLINED_CHANGE`). |
| `apply_savings_plan` | `"write"` *(Visitor-confirmed via `@carebasket/runtime-bridge` diff card; description states "call only when the visitor asks")* | `{ "type": "object", "required": ["expectedVersion", "switches", "matchedProgramIds", "safetyNotes"], "additionalProperties": false, "properties": { "expectedVersion": { "type": "integer", "minimum": 1 }, "switches": { "type": "array", "maxItems": 6, "items": { "type": "object", "required": ["fromRxcui", "toGenericRxcui", "orangeBookRating", "quotedLineCents"], "additionalProperties": false, "properties": { "fromRxcui": { "type": "string" }, "toGenericRxcui": { "type": "string" }, "orangeBookRating": { "const": "AB" }, "quotedLineCents": { "type": "integer", "minimum": 0 } } } }, "matchedProgramIds": { "type": "array", "items": { "type": "string" } }, "safetyNotes": { "type": "array", "items": { "type": "string", "maxLength": 240 } } } }` | `{ "ok": true, "newBasketVersion": "integer", "projectedMonthlyTotalCents": "integer", "estimatedMonthlySavingsCents": "integer" }` | Refuses if specialist calls it, `expectedVersion !== store.basketVersion`, `orangeBookRating !== "AB"`, or visitor declines staged diff card. |
| `compile_doctor_subsidy_packet` | `"irreversible"` | `{ "type": "object", "required": ["expectedVersion", "quotedTotalCents", "includePrivacyReceipt"], "additionalProperties": false, "properties": { "expectedVersion": { "type": "integer", "minimum": 1 }, "quotedTotalCents": { "type": "integer", "minimum": 0 }, "includePrivacyReceipt": { "type": "boolean" } } }` | `{ "ok": true, "packetId": "string", "generatedAt": "string", "privacyReceiptSha256": "string (64 hex)", "canonicalJsonPreimage": "string", "printViewOpened": true }` | Refuses before confirmation if specialist calls it, basket is empty, `expectedVersion !== store.basketVersion`, or `quotedTotalCents` mismatches. |

#### B. Origin 2 — `CivicRx Commons` (`civicrx_commons`, `site-actions.ts` & `bridge/bridge-actions.ts`)
> `actions.agentTools`: `["get_civicrx_page_facts"]` (single non-overlapping `read` action with `availability: "local"` & `"bridge"`, `callerOrigins: ["*"]`, `confirmsInWindow: false`). `civicrx_advisor` routes all equivalence, NADAC, and subsidy queries exclusively to its 3 same-origin `/mcp` tools (§7.2.3), with `CivicRx`'s own origin listed in `allowed_peers`. Note: 2nd-hop bridge checks `callerOrigins` against the top-level page (`CareBasket`).

| Action Name | Input JSON Schema | Output JSON Schema | Refusal Conditions |
|---|---|---|---|
| `get_civicrx_page_facts` | `{ "type": "object", "properties": {}, "additionalProperties": false }` | `{ "ok": true, "authorityName": "string", "nadacEffectiveDate": "string", "mcpEndpointUrl": "string", "officialSources": "string[]", "explorerUrl": "string" }` | Never refuses on valid `{}`. |

#### C. Origin 3 — `GreenLeaf Community Pharmacy` (`greenleaf_pharmacy`, `site-actions.js`, `bridge/bridge-actions.js`, `bridge/write-window.js`)
> `actions.agentTools`: `["check_stock_and_price", "get_pickup_board_summary", "reserve_pickup_basket"]`. Bridge-only `reserve_pickup_basket` is excluded from `greenleaf_pharmacist_desk` instructions and accepted by `GreenLeaf` `testActionsMatchManifest`.

| Action Name | `effect`, `availability`, `callerOrigins` | Input JSON Schema | Output JSON Schema | Refusal Conditions |
|---|---|---|---|---|
| `check_stock_and_price` | `"read"`, `"local"` & `"bridge"`, `callerOrigins: ["*"]` | `{ "type": "object", "required": ["items"], "additionalProperties": false, "properties": { "items": { "type": "array", "minItems": 1, "maxItems": 6, "items": { "type": "object", "required": ["rxcui", "quantity"], "additionalProperties": false, "properties": { "rxcui": { "type": "string", "pattern": "^\\d{2,12}$" }, "quantity": { "type": "integer", "enum": [30, 60, 90] } } } } } }` | `{ "ok": true, "pharmacyName": "string", "dispensingFeePerItemCents": 400, "allItemsAvailable": "boolean", "totalOutTheDoorCents": "integer", "lineItems": "array", "storefrontUrl": "string" }` | Refuses malformed `rxcui`, duplicate `rxcui`, or empty `items`. |
| `get_pickup_board_summary` | `"read"`, `"local"` only, `callerOrigins: []` | `{ "type": "object", "properties": {}, "additionalProperties": false }` | `{ "ok": true, "activeHoldsCount": "integer", "readyForPickupCount": "integer", "recentMaskedHolds": "array" }` | Local GreenLeaf storefront assistant only. |
| `reserve_pickup_basket` | `"irreversible"`, `"bridge"` only (`write-window.js`), `confirmsInWindow: true`, `callerOrigins: ["<CareBasket Origin>"]` | **Agent/Bridge Invocation:** `{ "type": "object", "required": ["items", "quotedTotalCents"], "additionalProperties": false, "properties": { "clientAttemptId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" }, "quotedTotalCents": { "type": "integer", "minimum": 1 }, "items": { "type": "array", "minItems": 1, "maxItems": 6, "items": { "type": "object", "required": ["rxcui", "quantity", "expectedVersion", "quotedUnitNadacCents"], "additionalProperties": false, "properties": { "rxcui": { "type": "string", "pattern": "^\\d{2,12}$" }, "quantity": { "type": "integer", "enum": [30, 60, 90] }, "expectedVersion": { "type": "integer", "minimum": 1 }, "quotedUnitNadacCents": { "type": "integer", "minimum": 0 } } } } } }` *(Note: `@carebasket/runtime-bridge` ALWAYS overwrites/injects CSPRNG `crypto.randomUUID()` `clientAttemptId` prior to dispatching `write-window.js`, which enforces non-empty UUID v4 `clientAttemptId`)* | `{ "ok": true, "reservationCode": "string", "maskedCode": "string", "expiresAt": "string", "lockedTotalCents": "integer", "reservationVersion": "integer", "lineItems": "array" }` | 1. Refuses origin != `<CareBasket Origin>` (`ORIGIN_DENIED`) or framed `window.top !== window`; 2. Refuses pre-form on out-of-stock / stale version / price mismatch; 3. Returns `VISITOR_CANCELLED` on Cancel; 4. Reports `{ status: "unknown", clientAttemptId }` on socket/3-min drop (zero auto-retry). |

#### D. External Peer — `RxGuard Commons` (`https://ihnpop.github.io/rxguard-commons/rxguard_commons`)
- Consumed via compact `<= 140`-char generic ingredient+dose strings (`"Check interactions/recalls: metformin 500mg, empagliflozin 10mg, atorvastatin 20mg, lisinopril 10mg"`, `99` chars; up to `6` drugs `<= 140` chars) passed to `RxGuard`'s published read bridge (`callerOrigins: ["*"]`) under `@carebasket/runtime-bridge`'s `6,000 ms` `AbortController` peer GET timeout.

---

### 7.4 Zero-PII MongoDB Atlas Persistence & Index Contract Summary

> Full BSON `$jsonSchema` definitions (`validationLevel: "strict"`, `validationAction: "error"`), Atlas M0 `100 ops/sec` & `< 150 MB` storage budgets, and live NIH RxNorm verified seed catalogs are defined in [DATABASE_DESIGN.md](../database/DATABASE_DESIGN.md) (`CB-DB-DESIGN-001`).

| Collection | Purpose & Stored Attributes (Zero PII) | Key Indexes & TTL Policy |
|---|---|---|
| `drugs_nadac` | Normalized medication catalog (`rxcui`, `ndc11`, `displayName`, `activeIngredient`, `brandExamples[]`, `isBrand`, `orangeBookRating`, `genericGroupId`, `allergyClassTags[]`, `strength`, `doseForm`, `nadacUnitPriceCents`, `typicalRetailUnitPriceCents`, `pricingUnit`, `nadacEffectiveDate`, `defaultQty`, `carePackIds[]`, `searchTokens[]`, `schemaVersion`) | Unique `{ rxcui: 1 }`; Unique `{ ndc11: 1 }`; `{ genericGroupId: 1, isBrand: 1, nadacUnitPriceCents: 1 }`; `{ searchTokens: 1, isBrand: 1 }` (`$elemMatch` prefix range); `{ carePackIds: 1 }`; `{ allergyClassTags: 1 }` |
| `rx_lookup_cache` | Normalized NIH RxNorm & openFDA upstream responses (lowercase `cacheKey`, `upstreamSource`, `payload`, `fetchedAt`, `expiresAt`, `schemaVersion`) | Unique `{ cacheKey: 1 }`; TTL `{ expiresAt: 1 }` (`expireAfterSeconds: 0`, 24h lifetime) |
| `assistance_programs` | Versioned Medicare LIS, Manufacturer PAP & State SPAP rules (`programId`, `programName`, `programType`, `sponsorName`, `eligibleRxcuis[]`, `eligibleGenericGroupIds[]`, `eligibleFplBrackets[]`, `eligibleInsuranceTiers[]`, `estimatedMonthlyOutOfPocketCents`, `benefitSummary`, `officialUrl`, `requiredChecklistItems[]`, `ruleEffectiveDate`, `version`, `schemaVersion`) | Unique `{ programId: 1 }`; split single-array indexes `{ eligibleRxcuis: 1, version: 1 }` and `{ eligibleGenericGroupIds: 1, version: 1 }` (avoiding MongoDB `CannotIndexParallelArrays` code `171`) |
| `pharmacy_inventory` | GreenLeaf shelf stock (`pharmacyId`, `rxcui`, `displayName`, `strength`, `doseForm`, `availableUnits`, `reservedUnits`, `unitNadacCents`, `dispensingFeeCents`, `version`, `updatedAt`, `schemaVersion`) | Unique `{ pharmacyId: 1, rxcui: 1 }` |
| `pickup_reservations` | Anonymous holds (`boardEntryId`, `reservationCode` [40-bit Crockford Base32], `maskedCode` [`GL-****XX`], `clientAttemptId`, `requestHash`, `pharmacyId`, `status`, `stagedBy` [`BOARD_VIEWER` \| `PHARMACIST_OPERATOR` \| `null`], `version`, `counterInitials`, `pinScryptHash`, `pinSalt`, `pinLockoutsByIp` [`<= 100` active entries], `globalFailedPinAttempts`, `pinGlobalLockedUntil`, `lockedTotalCents`, `lineItems[]`, `createdAt`, `updatedAt`, `expiresAt`, `purgeAt`, `schemaVersion`) | Unique `{ reservationCode: 1 }`; Unique `{ boardEntryId: 1 }`; Unique `{ clientAttemptId: 1 }`; `{ pharmacyId: 1, status: 1, createdAt: -1 }`; partial `{ expiresAt: 1 }` (`status in ["RESERVED", "READY_FOR_PICKUP"]`); TTL `{ purgeAt: 1 }` (`expireAfterSeconds: 0`, `expiresAt + 72h`) |
| `idempotency_records` | Fenced request deduplication (`scopedKey`, `endpointScope`, `clientKey`, `requestHash` [JCS of `method + canonicalPath + ifMatch + body`], `leaseToken` [UUID v4], `state: "IN_FLIGHT" \| "COMPLETED"`, `leaseExpiresAt`, `httpStatus`, `responseHeaders`, `responseBody`, `createdAt`, `expiresAt`, `schemaVersion`) | Unique `{ scopedKey: 1 }`; TTL `{ expiresAt: 1 }` (`expireAfterSeconds: 0`, 24h) |
| `rate_limit_buckets` | Durable daily LLM IP & publisher spend counters (`bucketKey`: `rl:llm_day:<UTC_YYYY_MM_DD>:<hmac>` or `llm:global:<UTC_YYYY_MM_DD>`, `windowStart`, `requestCount`, `tokenCount`, `expiresAt`, `schemaVersion`) *(60s per-IP sliding limits execute in-memory on `replicas: 1` MVP)* | Unique `{ bucketKey: 1 }`; TTL `{ expiresAt: 1 }` (`expireAfterSeconds: 0`, 24h) |

---

## 8. Bidirectional Traceability Matrices (`URS` <-> `SYS` <-> `SRS` <-> Verification)

### 8.1 Table A — User Requirement Traceability (`URS-001` – `URS-018`)

| URS ID | SYS ID(s) | Satisfying SRS Requirement IDs | Verification Method & Automated Evidence Target |
|---|---|---|---|
| `URS-001` | `SYS-001`, `SYS-008`, `SYS-019`, `SYS-020` | `FR-007`, `FR-020`, `NFR-002`, `NFR-004`, `NFR-011`, `SEC-004`, `PRIV-001`, `OPS-005` | Playwright E2E incognito zero-key co-pilot flow + `node --test` Spec §6 Check 2 (`publisher_funded: true` + failover) |
| `URS-002` | `SYS-011`, `SYS-017`, `SYS-019` | `FR-001`, `FR-006`, `FR-021`, `NFR-003`, `NFR-007` | Component & API integration tests (`GET /api/civicrx/drugs/search`, Care Pack hydration, `basketVersion`) |
| `URS-003` | `SYS-010`, `SYS-019` | `FR-002`, `SEC-001`, `PRIV-004`, `PRIV-008` | Unit tests on `@carebasket/privacy-firewall` clinical-note redactor (unlabeled names, DOBs, SSNs, MRNs, phones, emails, addresses `< 50 ms`, `0` storage bytes) |
| `URS-004` | `SYS-010`, `SYS-020` | `FR-003`, `FR-004`, `PRIV-002`, `PRIV-003`, `PRIV-008` | Runtime `sly_data` isolation test (Spec §6 Check 6) + network capture proving `28500`/notes never egress + class-allergy test + wipe test |
| `URS-005` | `SYS-011`, `SYS-016`, `SYS-019` | `FR-004`, `FR-021`, `NFR-003`, `NFR-009` | Playwright E2E with `/api/llm/*` blocked verifying generic matching, NADAC math, `Penicillin`->`Amoxicillin` class warning, and FPL badges |
| `URS-006` | `SYS-017`, `SYS-018` | `FR-005`, `NFR-006`, `NFR-007` | Automated `axe-core` WCAG 2.2 AA audit + `375px` `200%` zoom (`40px` Large-Type) stacked card reflow & `prefers-reduced-motion` assertions |
| `URS-007` | `SYS-002`, `SYS-003`, `SYS-004`, `SYS-007`, `SYS-008` | `FR-006`, `FR-007`, `NFR-004`, `NFR-005`, `SEC-009` | `build_network.mjs --check`, `< 5,000`/`< 16,000` char budgets, staged diff confirmation test, specialist write block test, CRUSE PII sanitizer test |
| `URS-008` | `SYS-004`, `SYS-007`, `SYS-010`, `SYS-018` | `FR-008`, `FR-013`, `NFR-006`, `SEC-001`, `PRIV-002` | Tests proving `1` Consent Card for `CivicRx` + `/mcp`, `<= 140`-char 4/6-drug Care Pack pass, `500mg`/`DR`/`St John` no-false-positive, focus handoff |
| `URS-009` | `SYS-004`, `SYS-007`, `SYS-016` | `FR-007`, `FR-008`, `NFR-009` | Decline `RxGuard` Consent Card + `6,000 ms` stalled peer timeout + *"Cancel Waiting Turn"* test verifying graceful continuation |
| `URS-010` | `SYS-002`, `SYS-005`, `SYS-011`, `SYS-016` | `FR-011`, `FR-012`, `FR-013`, `FR-014`, `FR-021`, `NFR-008`, `OPS-003` | Contract & integration tests on `CivicRx` UI, `bridge-actions.js`, same-origin & direct `/mcp`, NIH/openFDA TTL cache, and fallback |
| `URS-011` | `SYS-007`, `SYS-010`, `SYS-011` | `FR-003`, `FR-012`, `FR-013`, `FR-021`, `SEC-008`, `PRIV-003` | Zod negative test rejecting raw `household_income` on `/api/civicrx/subsidies/evaluate` + positive LIS/PAP matching |
| `URS-012` | `SYS-001`, `SYS-004`, `SYS-007`, `SYS-009`, `SYS-016` | `FR-019`, `SEC-001`, `SEC-009`, `NFR-009`, `OPS-004` | `check_partner.mjs` + Spec §6 Check 4 browser execution against `RxGuard` contract + unreachable-peer fail-closed warning test |
| `URS-013` | `SYS-001`, `SYS-005`, `SYS-012`, `SYS-014` | `FR-015`, `FR-016`, `FR-022`, `SEC-006` | Cross-origin `check_stock_and_price` hidden-iframe bridge test verifying `CMS NADAC * qty + USD 4.00/item` and live `inventoryVersion` |
| `URS-014` | `SYS-012`, `SYS-013`, `SYS-014`, `SYS-017`, `SYS-021` | `FR-017`, `FR-022`, `FR-023`, `FR-024`, `SEC-002`, `SEC-003`, `PRIV-005`, `PRIV-007` | `write-window.js` tests (`callerOrigins`, `window.top === window`, sync iOS `window.open`, sorted-`rxcui` `409`, `15s` idempotency lease, `clientAttemptId` recovery, `scrypt`) |
| `URS-015` | `SYS-007`, `SYS-010`, `SYS-017`, `SYS-018` | `FR-006`, `FR-009`, `NFR-007`, `PRIV-006` | `compile_doctor_subsidy_packet` stale-version refusal + RFC 8785 JCS SHA-256 preimage verification test + Playwright `@media print` check |
| `URS-016` | `SYS-014`, `SYS-015`, `SYS-019`, `SYS-021` | `FR-018`, `FR-022`, `FR-023`, `NFR-003`, `SEC-003`, `SEC-010`, `SEC-012` | Dual-browser E2E: masked `GL-****XX` SSE arrival `< 500 ms` (`id: epoch-seq`), `stage-ready`, PIN/`X-Pharmacist-Token` completion, IP-scoped `429 PIN_LOCKED_OUT` |
| `URS-017` | `SYS-001`, `SYS-006`, `SYS-008`, `SYS-009`, `SYS-021` | `FR-010`, `SEC-004`, `SEC-005`, `SEC-007`, `SEC-010`, `SEC-011` | `localhost` OpenRouter OAuth test + custom HTTPS `byok_router` CSP check + Spec §6 Check 2 & 5 BYOK isolation & *Delete Setup* tests |
| `URS-018` | `SYS-002`, `SYS-003`, `SYS-005`, `SYS-006`, `SYS-020`, `SYS-022` | `NFR-001`, `NFR-010`, `NFR-011`, `SEC-006`, `SEC-007`, `OPS-001`..`OPS-008` | `ui-boundary-guard.mjs`, `.well-known/nsdeploy*.json` CORS & Worker CSP test, Vite external `/runtime/trusted-types.js` test, Spec §6 Check 7 |

### 8.2 Table B — System Requirement 1-to-1 Traceability (`SYS-001` – `SYS-022`)

| SYS ID | Satisfying SRS Requirements | Verification Target |
|---|---|---|
| `SYS-001` | `FR-010`, `FR-019`, `OPS-008` | Multi-origin loopback (`localhost:5173`, `127.0.0.1:5174`, `[::1]:5175`) + HTTPS deployment matrix |
| `SYS-002` | `FR-006`, `FR-007`, `FR-012`, `FR-016`, `FR-019`, `OPS-004`, `OPS-005` | `build_network.mjs --check`, `.well-known/nsdeploy*.json`, `linking.imports: []`, `actions.agentTools` |
| `SYS-003` | `FR-007`, `NFR-005`, `OPS-004` | Automated character budget assertions (`< 5,000` instructions, `< 16,000` `CALL_BUDGET`) |
| `SYS-004` | `FR-007`, `FR-008`, `FR-012`, `OPS-004` | Runtime budget & cycle refusal tests (Spec §6 Check 7) + 2nd-hop origin tests |
| `SYS-005` | `SEC-006`, `SEC-007`, `OPS-005` | HTTP header verification on manifests, `.well-known/nsdeploy*.json`, and `/bridge/*` |
| `SYS-006` | `NFR-001`, `SEC-007`, `OPS-005` | CSP + Vite external `/runtime/trusted-types.js` + Worker CSP + anti-framing tests |
| `SYS-007` | `FR-006`, `FR-007`, `SEC-009` | 2-agent delegation + staged diff confirmation + specialist write block + single-card `CivicRx` |
| `SYS-008` | `FR-020`, `NFR-004`, `SEC-004` | Otari streaming + `4,000 ms` Model-Alias-Translated failover + single-model enforcement tests |
| `SYS-009` | `FR-010`, `SEC-004`, `SEC-005` | Spec §6 Check 5 BYOK isolation + `400 UNEXPECTED_CLIENT_AUTH_HEADER` rejection test |
| `SYS-010` | `FR-002`, `FR-003`, `FR-004`, `SEC-001`, `PRIV-002`, `PRIV-003`, `PRIV-008` | Transient redactor, `allergyClassTags`, `<= 140` compact egress firewall, zero `raw_clinical_notes` |
| `SYS-011` | `FR-011`, `FR-012`, `FR-013`, `FR-014`, `FR-021` | `CivicRx` UI, read bridge, same-origin & direct `/mcp`, and NIH/openFDA cached enrichment tests |
| `SYS-012` | `FR-015`, `FR-016`, `FR-017`, `SEC-002`, `SEC-007`, `PRIV-005` | `write-window.js` `window.top === window`, `callerOrigins`, `40`-bit `GL-XXXXXXXX` receipt test |
| `SYS-013` | `FR-017`, `FR-023`, `FR-024` | `clientAttemptId` cross-origin unknown-outcome zero-retry recovery E2E test |
| `SYS-014` | `FR-022`, `FR-023`, `PRIV-007`, `SEC-008` | Sorted-`rxcui` concurrent `409` OCC, `15s` idempotency lease, and 3-tier CAS expiry sweep tests |
| `SYS-015` | `FR-018`, `FR-022`, `NFR-003` | Masked SSE `boardEntryId` + `GL-****XX`, `id: streamEpoch-seq`, gap resync, and latency tests |
| `SYS-016` | `FR-004`, `FR-008`, `FR-014`, `FR-019`, `NFR-009` | Pre-AI offline fallback, NIH/openFDA fallback, and `6,000 ms` peer GET timeout + cancel turn tests |
| `SYS-017` | `FR-005`, `FR-009`, `FR-017`, `NFR-007`, `PRIV-006` | `375px` `200%` zoom card reflow, sync iOS `window.open`, `@media print`, and RFC 8785 verification |
| `SYS-018` | `FR-005`, `FR-008`, `NFR-006` | `axe-core` WCAG 2.2 AA, Large-Type `>= 48px`, `prefers-reduced-motion`, focus management |
| `SYS-019` | `NFR-002`, `NFR-003`, `NFR-004` | Latency percentile benchmarks across CDN, REST, `/mcp`, OCC tx, SSE, and LLM TTFT |
| `SYS-020` | `NFR-008`, `NFR-011`, `SEC-004`, `SEC-012`, `OPS-003`, `OPS-007`, `PRIV-004` | `99.9%`/`99.5%` SLO & `RTO <= 15m`, `< 150 MB` M0 `IXSCAN` check, `TRUST_PROXY_HOPS` & daily token cap |
| `SYS-021` | `FR-018`, `SEC-003`, `SEC-008`, `SEC-010`, `SEC-011`, `SEC-012`, `OPS-001`, `OPS-002` | IP-scoped PIN lockout, `X-Pharmacist-Token` isolation, Helmet/TLS, sanitized JSON logs, health probes |
| `SYS-022` | `OPS-004`, `OPS-006` | `ui-boundary-guard.mjs`, consumer-clean DOM assertion, and Spec §6 automated test suite |
