---
schema_version: 1
document_status: RECONCILED
baseline_digest: pending-human-approval
---

# System Architecture — CareBasket Federated Prescription Savings Ecosystem

## Context and scope

- **Project and baseline IDs:**
  - Document ID: `CB-ARCH-SYS-001` (v1.1.0 Stage 2 Reconciled Architecture Baseline)
  - Project: **CareBasket Federated Prescription Savings Ecosystem** (`carebasket-federated-ecosystem`)
  - Upstream & Companion Reconciled Baselines:
    - User Requirements Specification: [URS.md](../specifications/URS.md) (`CB-SPEC-URS-001`, `URS-001`–`URS-018`, `UAC-001`–`UAC-018`)
    - System Requirements Specification: [SYSRS.md](../specifications/SYSRS.md) (`CB-SPEC-SYSRS-001`, `SYS-001`–`SYS-022`)
    - Software Requirements Specification: [SRS.md](../specifications/SRS.md) (`CB-SPEC-SRS-001`, `FR-001`–`FR-024`, `NFR-001`–`NFR-011`, `SEC-001`–`SEC-012`, `PRIV-001`–`PRIV-008`, `OPS-001`–`OPS-008`)
    - Data Model & Persistence Design: [DATA_MODEL.md](./DATA_MODEL.md), [DATABASE_DESIGN.md](../database/DATABASE_DESIGN.md) (`CB-DB-DESIGN-001`)
    - Tenancy & Authorization Boundaries: [TENANCY.md](./TENANCY.md) (`ISO-01`–`ISO-14`)
    - Adversarial Debate Audit Record: [DEBATE_LEDGER.md](../reviews/DEBATE_LEDGER.md) (`CB-DEBATE-LEDGER-001`, Stages 1–4 reconciled)
  - Interoperability Target: Cognizant Worldwide Agentic Web MVP Profile 0.3 (`worldwide-agentic-web-mvp-0.3`, 18 Nov 2026)

- **Business capabilities:**
  1. **Zero-Login, Zero-API-Key Guided Medication Savings Workspace (`CareBasket`):** 1-click Common Care Packs (`<= 6` drugs per AI federated turn), debounced medication autocomplete, ephemeral in-memory PII-redacting prescription note paste (`0` bytes persisted), browser-local `sly_data` household profile sliders & pharmacological `allergyClassTags` cross-reactivity alerts, deterministic pre-AI cost comparisons, 1-click *Large-Type & Plain-English* mode with mobile card reflow, 1-click *"Find My Lowest-Cost Safe Plan"* multi-agent co-pilot executing headless `Engine` (`runtime/engine.js`) with React 19 JSX CRUSE rendering, explicit staged diff confirmation, and printable `@media print` Doctor Action Packets sealed with RFC 8785 (JCS) `SHA-256` privacy receipts.
  2. **Open Civic Generic Equivalence & Subsidy Authority (`CivicRx Commons`):** Grounded FDA Orange Book AB-rated therapeutic equivalence, CMS NADAC per-unit invoice acquisition benchmarks, live TTL-cached NIH RxNorm & openFDA enrichment, and Medicare Part D Extra Help (LIS) / Manufacturer Patient Assistance Program (PAP) rule evaluation on coarse FPL brackets (`FPL_UNDER_135`..`FPL_OVER_400`), exposed via UI, `get_civicrx_page_facts` open read bridge (`callerOrigins: ["*"]`), and authenticated edge-proxied same-origin Streamable HTTP `/mcp` (`civicrx_lookup_equivalence`, `civicrx_nadac_quote`, `civicrx_match_subsidies`).
  3. **Transparent Community Pharmacy Stock, Cross-Origin Pickup Holds & Live SSE Board (`GreenLeaf Community Pharmacy`):** Cost-plus transparent pricing (`CMS NADAC unit cost * quantity +` `USD 4.00` `flat dispensing fee per prescription line item`), sorted-RxCUI ACID OCC inventory reservations (`write-window.js` top-level `window.top === window` own-origin popup under `COOP: unsafe-none` collecting a 4-digit `scrypt`-hashed PIN with zero PII traversing agents/LLMs), bridge-injected `clientAttemptId` (`crypto.randomUUID()`) unknown-outcome recovery, 3-tier CAS inventory expiry sweep, and a backpressure-hardened live masked (`boardEntryId`, `GL-****XX`) SSE Pharmacist Pickup Board.
  4. **Third-Party Clinical Interaction & Recall Screening (`RxGuard Commons`):** Live dynamic browser composition of external community peer `https://ihnpop.github.io/rxguard-commons/rxguard_commons` under scoped `6,000 ms` `AbortController` peer GET timeouts and dual-seam transport-level `<= 140`-char PII firewall inspection.

- **Users, service actors, and external systems:**
  - **Human Actors:** Older Patients (`P1` Arthur), Mobile Family Caregivers (`P2` Maya), Uninsured Cash Patients (`P3` Mateo), Independent Pharmacists (`P4` Dr. Priya Nair, PharmD), Peer Agentic Web Developers (`P5` Elena), and Challenge Evaluators (`P6`).
  - **Owned Web Origins (`3`):** `CareBasket` (`https://carebasket.<domain>` / `http://localhost:5173`), `CivicRx Commons` (`https://civicrx.<domain>` / `http://127.0.0.1:5174` + authenticated same-origin `/mcp` edge proxy), `GreenLeaf Community Pharmacy` (`https://greenleaf.<domain>` / `http://[::1]:5175`).
  - **Owned Service & Persistence Origins:** `services/api` (`https://api.carebasket.<domain>` / `http://127.0.0.1:8787`, Node.js 22+ LTS + Express + TypeScript, **single active replica `replicas: 1`** on MVP) and **MongoDB Atlas M0 Replica Set** (`< 150 MB` zero-PII footprint).
  - **External Systems:** **RxGuard Commons** (`https://ihnpop.github.io/rxguard-commons/rxguard_commons`), **NIH NLM RxNorm REST API** (`https://rxnav.nlm.nih.gov`), **U.S. FDA openFDA API** (`https://api.fda.gov`), **Mozilla Otari API** (`https://api.otari.ai/api/v1` primary LLM), and **OpenRouter / Google Gemini OpenAI-compat API** (`https://openrouter.ai/api/v1` / `https://generativelanguage.googleapis.com` failover & visitor BYOK).

- **Explicit system boundary:**
  - Every Neuro SAN agent graph (`carebasket_desk`, `civicrx_commons`, `greenleaf_pharmacy`, and composed `rxguard_commons`) executes inside the visitor's own browser tab using Cognizant's unmodified `public/runtime/*` JavaScript runtime (`Tenet 2`), loaded dynamically from `originUrl/runtime/index.js` (`boot()` + `AssistantMount`) while multi-entry TypeScript sources (`site.ts`, `site-actions.ts`, `bridge/bridge-actions.ts`, `bridge/write-window.ts`) compile via Rollup (`preserveEntrySignatures: "strict"`, `optimizeDeps.exclude` for `@carebasket/*`) to deterministic unhashed paths alongside static `public/bridge/write-window.css` and `public/bridge/reserve-popup.html`.
  - `CareBasket` integrates `runtime/index.js` (`boot` + `onActionConfirm` + `setActionWindowPrompt`) via `@carebasket/runtime-bridge`, rendering sanitized CRUSE UI via React 19 JSX (`CruseFormSanitizer`) and enforcing race-free per-invocation `SpecialistWriteGuard`, FIFO queued `AgentWriteDiffGate` (`pendingDiffQueue[]`), and dual-seam pre-`alwaysAllowed` `engine.requestConsent` + scoped `window.fetch`/iframe `EgressFirewallPolicy` (`"Always allow"` cannot bypass it; zero global `MessageChannel` hooks).
  - Server infrastructure (`services/api` + MongoDB Atlas M0, single active MVP instance `replicas: 1`) performs strictly: (a) publisher-funded zero-key streaming SSE LLM gateway with two-phase deferred `200` header commit, independent `clientDisconnectSignal` vs `upstreamTimeoutSignal` breaker accounting, model-alias failover + dual circuit breakers, and MongoDB-persisted daily spend caps; (b) authoritative civic drug/NADAC/subsidy queries, edge-secret-verified `/mcp` JSON-RPC 2.0, and NIH/openFDA 24h TTL caching; and (c) zero-PII sorted-RxCUI ACID OCC reservations, transactional `stageReadyWithOcc` + `leaseToken`-fenced atomic idempotency, bounded `scrypt` (`max 4` semaphore) PIN verification (`403 PIN_INVALID` / `429 PIN_LOCKED_OUT`) with non-rolled-back IP-scoped lockouts, 3-tier CAS expiry sweep, and backpressure-hardened masked SSE broadcasting via pure `ISseClientSink` ports.

- **Out-of-scope systems:**
  - Electronic Health Record (EHR) portals, HIPAA Covered Entity clinical prescribing workflows, controlled substance dispensing, user authentication/accounts/cookies, payment card or insurance claim adjudication gateways, and persistent storage of patient names, DOBs, addresses, phone numbers, emails, SSNs/MRNs, raw clinical notes, or LLM chat transcripts.

---

## Architecture views

### View 1 — C4 Level 1 System Context Diagram

```mermaid
flowchart TB
  subgraph Actors["Human and Developer Actors"]
    Patient["Patient or Caregiver Visitor (Zero-Login Browser Tab)"]
    Pharmacist["GreenLeaf Pharmacist (Live SSE Board and Counter)"]
    PeerDev["Peer Agentic Developer or Evaluator"]
  end

  subgraph CareBasketSystem["CareBasket Federated Prescription Savings Ecosystem"]
    CBOrigin["Origin 1: CareBasket (Guided Workspace and carebasket_desk)"]
    CRXOrigin["Origin 2: CivicRx Commons (Equivalence, Subsidies, Self-Origin /mcp)"]
    GLOrigin["Origin 3: GreenLeaf Pharmacy (Inventory, write-window.js, SSE Board)"]
    APICore["Owned MERN Backend: services/api (replicas=1) and MongoDB Atlas M0"]
  end

  subgraph ExternalPeersAndApis["External Peers, Federal Datasets, and LLM Providers"]
    RxGuard["External Peer: RxGuard Commons (ihnpop.github.io)"]
    NIH["NIH NLM RxNorm REST API (rxnav.nlm.nih.gov)"]
    FDA["U.S. FDA openFDA REST API (api.fda.gov)"]
    Otari["Mozilla Otari API (Primary Tool-Calling LLM)"]
    BackupLLM["OpenRouter or Gemini Flash (Failover and Visitor BYOK)"]
  end

  Patient -->|"Assembles Basket, Sliders, Diff Confirm, Consent Cards"| CBOrigin
  Patient -->|"Direct 4-Digit PIN and Hold Confirm in Top-Level Popup"| GLOrigin
  Pharmacist -->|"Views Masked GL-****XX SSE Board, Stages Ready, Verifies PIN or Token"| GLOrigin
  PeerDev -->|"Runs check_partner.mjs, Read Bridges (*), and /mcp Clients"| CRXOrigin
  PeerDev -->|"Queries Stock Read Bridge (*) and Manifests"| GLOrigin

  CBOrigin -->|"1 Consent Card: civicrx_commons -> Same-Origin /mcp"| CRXOrigin
  CBOrigin -->|"Consent Card (rxcui x qty <=140c) + Bridge-Injected clientAttemptId -> write-window.js"| GLOrigin
  CBOrigin -->|"Consent Card + Dual-Seam Firewall <=140c + 6s Fetch Timeout"| RxGuard
  CBOrigin -->|"Zero-Key publisher_funded Deferred-Commit SSE Chat Completions"| APICore
  CBOrigin -->|"Optional Visitor BYOK Key (Direct Browser CORS Only)"| BackupLLM

  CRXOrigin -->|"Authenticated /mcp Edge Proxy and CivicRx REST Queries"| APICore
  GLOrigin -->|"Quotes, ACID OCC Holds, Recovery Lookup, Hardened SSE Stream"| APICore

  APICore -->|"Primary Streaming Inference (alibaba/qwen3.8-flash)"| Otari
  APICore -->|"4000 ms Pre-Delta Alias-Translated Failover Inference"| BackupLLM
  APICore -->|"3500 ms Cached Live RxCUI Enrichment"| NIH
  APICore -->|"3500 ms Cached Live NDC and Recall Enrichment"| FDA
```

### View 2 — C4 Level 2 Container & Origin Deployment Topology

```mermaid
flowchart TB
  subgraph VisitorDevice["Visitor Browser Security Context (No Server Agent Orchestrator)"]
    TabCB["Tab Context: Origin 1 CareBasket (CDN HTTPS / dev localhost:5173)"]
    IframeCRX["Hidden Bridge Iframe: Origin 2 CivicRx (CDN HTTPS / dev 127.0.0.1:5174)"]
    IframeGL["Hidden Bridge Iframe: Origin 3 GreenLeaf (CDN HTTPS / dev ::1:5175)"]
    PopupGL["Top-Level Popup Window: GreenLeaf write-window.js (window.top === window, COOP unsafe-none)"]
    TabGLBoard["Pharmacist Browser Tab: Origin 3 GreenLeaf SSE Board"]
  end

  subgraph EdgeCDN["Global HTTPS Static CDN Layer (0 ms Cold Start + Non-Overlapping Headers + Non-SPA 404)"]
    CDN_CB["Static Dist 1: apps/carebasket-web (COOP allow-popups; CORS * Manifests; Worker CSP)"]
    CDN_CRX["Static Dist 2: apps/civicrx-web (Edge Proxy /mcp -> API + X-Edge-Proxy-Secret)"]
    CDN_GL["Static Dist 3: apps/greenleaf-web (COOP unsafe-none + No frame-ancestors on /bridge/*)"]
  end

  subgraph BackendCompute["Owned Container Runtime: services/api (Node.js 22 LTS, Single Active Replica)"]
    ExpressApp["Express API Container (HTTPS / dev 127.0.0.1:8787; 4-Layer OOP DIP Clean Arch)"]
    SweepWorker["In-Process 60s CAS Expiry Sweeper and 5-Min Hardened SSE Ring Buffer"]
  end

  subgraph DataTier["MongoDB Atlas M0 Replica Set (< 150 MB Footprint, Zero PII)"]
    MongoDB[("MongoDB Collections: drugs_nadac, rx_lookup_cache, assistance_programs, pharmacy_inventory, pickup_reservations, idempotency_records, rate_limit_buckets")]
  end

  subgraph Upstreams["External HTTPS Upstreams"]
    OtariUp["api.otari.ai/api/v1"]
    BackupUp["openrouter.ai/api/v1 or generativelanguage.googleapis.com"]
    RxNormUp["rxnav.nlm.nih.gov/REST"]
    OpenFdaUp["api.fda.gov/drug"]
    RxGuardUp["ihnpop.github.io/rxguard-commons"]
  end

  TabCB -->|"Loads Static App + /runtime/* + Compiled site.js/site-actions.js"| CDN_CB
  TabCB -->|"Fetches Public Artifacts + Hidden Bridge Discovery"| CDN_CRX
  TabCB -->|"Fetches Public Artifacts + Hidden Stock Check"| CDN_GL
  TabCB -->|"Same-Origin /mcp -> Edge Proxy"| CDN_CRX
  TabCB -->|"Fetches Peer Manifest and Bridge (6000 ms Timeout)"| RxGuardUp

  TabCB -->|"Synchronous User Gesture window.open()"| PopupGL
  PopupGL -->|"Loads Compiled /bridge/write-window.js + Unhashed write-window.css"| CDN_GL
  TabGLBoard -->|"Loads Storefront + EventSource /api/pharmacy/events"| CDN_GL

  CDN_CRX -->|"/mcp Edge Proxy (+ X-Edge-Proxy-Secret + X-Forwarded-Client-Ip)"| ExpressApp
  IframeCRX -->|"/api/civicrx/* Reads"| ExpressApp
  IframeGL -->|"/api/pharmacy/inventory and /quotes"| ExpressApp
  TabCB -->|"POST /api/llm/v1/chat/completions + /api/civicrx/* + by-idempotency"| ExpressApp
  PopupGL -->|"POST /quotes, POST /reservations, GET /by-idempotency/:id"| ExpressApp
  TabGLBoard -->|"GET /events (SSE), GET /inventory, GET /reservations*, PATCH stage-ready/status"| ExpressApp

  ExpressApp --> SweepWorker
  ExpressApp -->|"MongoDB Driver v6 (maxPoolSize 10, Explicit Tx Loop)"| MongoDB
  SweepWorker -->|"CAS Expired Hold Restoration"| MongoDB

  ExpressApp -->|"Primary Deferred SSE Stream"| OtariUp
  ExpressApp -->|"Pre-Delta Alias Failover SSE"| BackupUp
  ExpressApp -->|"3500 ms Enrichment + Circuit Breaker"| RxNormUp
  ExpressApp -->|"3500 ms Enrichment + Circuit Breaker"| OpenFdaUp
```

### View 3 — C4 Level 3 Deployable Component View (Multi-Entry Rollup Frontend & Strict DIP 4-Layer OOP Backend)

```mermaid
flowchart TB
  subgraph FrontendApps["Frontend Deployable Apps and Workspace Packages"]
    subgraph CareBasketWeb["apps/carebasket-web (React 19 + Multi-Entry Vite Rollup Build)"]
      CB_UI["Guided Visual UI + NoteRedactorPanel (Local useState) + CRUSE JSX (0 dangerouslySetInnerHTML)"]
      CB_Store["Zustand Store (basketSlice, zero-note slyDataSlice, pendingDiffQueue[], unknownOutcomeSlice) + StoreBridgeRegistry"]
      CB_Entries["Compiled Unhashed Entries: site.js, site-actions.js (preserveEntrySignatures strict)"]
      CB_Runtime["Verbatim Unbundled public/runtime/* (Dynamic originUrl/runtime/index.js boot())"]
    end

    subgraph SharedPackages["Shared Workspace Packages (packages/* Unidirectional DAG)"]
      Pkg_UI["@carebasket/ui-kit (WCAG 2.2 AA, Card Reflow, ConsentCard, DiffCard)"]
      Pkg_Bridge["@carebasket/runtime-bridge (+ ./action-adapter <=15KB: EngineBootAdapter, Pre-AlwaysAllowed & Scoped Fetch/Iframe Hook, FIFO DiffGate, Per-Invocation Guard, CruseSanitizer, WriteWindowLauncher)"]
      Pkg_FW["@carebasket/privacy-firewall (Zero Runtime Deps: ClinicalNoteRedactor, PiiPatternScanner, Key-Aware EgressFirewallPolicy, FplBracketNormalizer, JcsReceiptSigner)"]
      Pkg_Contracts["@carebasket/contracts (Strict Zod DTOs, Error Envelopes, MCP, CRUSE, Static RxCUIs)"]
    end

    subgraph PeerWebs["Sibling Origins: civicrx-web and greenleaf-web (Multi-Entry Vite Builds)"]
      CRX_Web["civicrx-web (get_civicrx_page_facts + Same-Origin /mcp + Self allowed_peers)"]
      GL_Web["greenleaf-web (Storefront, SSE Board, ./action-adapter bridge-actions.js, write-window.js + reserve-popup.html + static write-window.css)"]
    end
  end

  subgraph ApiService["services/api (4-Layer OOP Clean Architecture with Strict Dependency Inversion)"]
    subgraph Layer1["Layer 1: HTTP Middleware, Controllers & Modular Container"]
      MW_Chain["Pipeline: CorrelationId -> Helmet(COOP/CSP/XFO off, CORP cross-origin) -> Global CORS(OPTIONS Auth) -> Dual-Mode Proxy IP (IClock) -> JSON 64KB + NoSQL -> RateLimit -> AuthHeaderGate"]
      Controllers["Controllers: Health, LlmGateway, Mcp, CivicRx, Pharmacy, PharmacySse (ISseClientSink Adapter)"]
      ErrHandler["ErrorBoundaryMiddleware (DomainError + ZodError + Express SyntaxError 400 / entity.too.large 413 + CORS)"]
    end

    subgraph Layer2["Layer 2: Pure Ports & <=70 LOC Single-Responsibility Collaborators"]
      Svc_LLM["LlmGatewayService (Separated Client/Upstream Signals, Dual Breakers) + SseLineFramer + ModelAliasTranslator"]
      Svc_CRX["DrugCatalogService + SubsidyMatcherService + McpJsonRpcService"]
      Svc_Pharm["PharmacyInventoryService, ReservationHoldService + HoldTransactionRunner, StageBoardReadyUseCase (Tx), UpdateHoldStatusUseCase, PinLockoutService, ReservationQueryService, ReservationExpirySweeper"]
      Svc_Infra["IdempotencyLeaseCoordinator (leaseToken)"]
    end

    subgraph PortBoundary["Layer 2/3 Pure Port Interfaces (Zero Express/Web Response/Mongo Driver Leakage)"]
      Ports["Ports: ITransactionManager<T> (TxContext), ILlmProviderClient (LlmStreamHandle), IRxNormClient, IOpenFdaClient, 7 I*Repository Ports, ISseBroker + ISseClientSink, IPinHasher, IClock, IIdGenerator"]
    end

    subgraph Layer3["Layer 3: Domain Entities and Policy Guards (Zero Infra Dependencies)"]
      Domain_Logic["PickupReservationAggregate (Crockford 40-bit Code, Masker), PharmacyInventoryStock, DrugCatalogItem, GenericGroup, AssistanceProgram, PinVerificationPolicy, BoundedSemaphore, DomainError (incl. 403 PIN_INVALID)"]
    end

    subgraph Layer4["Layer 4: Concrete Mongo Repositories and External Adapters"]
      Repos["Mongo Repositories (Drug, RxCache, Assistance, Inventory, Reservation, Idempotency, RateLimit) + MongoSessionTransactionManager"]
      Adapters["External Adapters (OtariSseAdapter + Breaker, FailoverSseAdapter + Breaker, NihRxNormAdapter, OpenFdaAdapter, ScryptPinHasherAdapter, SingleNodeSseBroker)"]
    end
  end

  CB_UI --> Pkg_UI
  CB_UI --> CB_Store
  CB_UI --> Pkg_Bridge
  CB_Store --> Pkg_Bridge
  CB_Entries --> CB_Store
  CB_Entries --> Pkg_Bridge
  Pkg_Bridge --> CB_Runtime
  Pkg_Bridge --> Pkg_FW
  CRX_Web --> Pkg_Bridge
  GL_Web --> Pkg_Bridge
  Pkg_Bridge --> Pkg_Contracts
  Pkg_FW --> Pkg_Contracts
  Pkg_UI --> Pkg_Contracts

  MW_Chain --> Controllers
  Controllers --> ErrHandler
  Controllers --> Svc_LLM
  Controllers --> Svc_CRX
  Controllers --> Svc_Pharm
  Svc_Pharm --> Svc_Infra

  Svc_LLM --> Ports
  Svc_CRX --> Ports
  Svc_Pharm --> Ports
  Svc_Infra --> Ports

  Svc_LLM --> Domain_Logic
  Svc_CRX --> Domain_Logic
  Svc_Pharm --> Domain_Logic

  Repos -.->|"implements via Constructor DI"| Ports
  Adapters -.->|"implements via Constructor DI"| Ports
```

### View 4 — Trust, Origin, Security Headers, Dual-Mode Proxy & Egress Firewall Boundary Diagram

```mermaid
flowchart LR
  subgraph ZoneA["Zone A: Browser Memory and Headless Engine Boundary (CareBasket Origin 1)"]
    Clipboard["Clipboard Paste Input (Transient Memory <= 50 ms -> Dropped)"]
    Redactor["ClinicalNoteRedactor (Extracts redactedPiiSpans[], Emits Drug Pills Only)"]
    SlyVault["sly_data Vault (income, size, tier, allergies; allow_sly_data: [])"]
    FPLCalc["FplBracketNormalizer (Maps to 5 Coarse FPL Tiers)"]
    Guards["Non-Throwing Guards (FIFO AgentWriteDiffGate, Per-Invocation SpecialistWriteGuard, Normalized CruseFormSanitizer, UUID WriteWindowLauncher)"]
    EgressFW["Dual-Seam EgressFirewallPolicy (Pre-alwaysAllowed engine.requestConsent + Scoped Fetch/Bridge Iframe; Key-Aware RxCUI Exemption)"]
    ConsentUI["Plain-English Consent Card (Full Un-Truncated <=140-Char Request + Focus Guard)"]
    SandboxWorker["sandbox-worker.js (CSP: default-src none; script-src blob:; connect-src none)"]
  end

  subgraph ZoneB["Zone B: Cross-Origin Header, Frame and Popup Boundaries"]
    CRX_Bridge["CivicRx Bridge Frame (COOP unsafe-none, CORP cross-origin, No frame-ancestors, Same-Origin /mcp)"]
    RXG_Bridge["RxGuard Bridge Frame (callerOrigins: [*], 6000 ms AbortController GET Timeout)"]
    GL_Read["GreenLeaf Read Bridge (callerOrigins: [*], check_stock_and_price)"]
    GL_Write["GreenLeaf write-window.js (window.top === window, COOP unsafe-none, callerOrigins: [CareBasket Only])"]
  end

  subgraph ZoneC["Zone C: Server Trust Boundary (services/api Express + MongoDB)"]
    OriginGate["Global Differentiated CORS (OPTIONS Allows Authorization on /api/llm/v1/*; Exact Origin vs *)"]
    ProxyResolver["Dual-Mode Client IP Resolver (1-Hop Direct req.ip vs /mcp X-Edge-Proxy-Secret Verified Client IP)"]
    AuthHeaderGate["LLM Auth Gate (Rejects Client Authorization 400 + Single Model + Deferred SSE Commit)"]
    ZodSanitizer["Strict Zod .strict() + NoSQL Operator-Prefix/Dot/__proto__ Stripper + Duplicate RxCUI Reject"]
    RatePinGate["MongoDB Daily Budget + Salted IP HMAC Limiter + scrypt Semaphore (max 4) + Non-Rolled-Back PIN Lockout"]
    SecretVault["Server Env Boundary (OTARI_API_KEY, BACKUP_LLM_API_KEY, EDGE_PROXY_SECRET, IP_HASH_PEPPER, DEMO_PHARMACIST_TOKEN)"]
  end

  Clipboard --> Redactor
  Redactor -->|"Confirmed Pills Only (Zero Raw Notes)"| Guards
  Redactor -->|"Transient Span Tokens"| EgressFW
  SlyVault --> FPLCalc
  SlyVault -->|"Protected Values"| EgressFW
  FPLCalc -->|"Coarse FPL Bracket Only"| EgressFW
  Guards --> EgressFW
  EgressFW -->|"PASS (<=140c, 0 PII) Pre-Card"| ConsentUI
  EgressFW -.->|"Transport Guard After Always Allow"| CRX_Bridge
  EgressFW -.->|"Transport Guard After Always Allow"| RXG_Bridge
  EgressFW -.->|"BLOCK (EGRESS_TOO_LONG / PII)"| Guards

  ConsentUI -->|"After Allow"| CRX_Bridge
  ConsentUI -->|"After Allow"| RXG_Bridge
  ConsentUI -->|"After Allow"| GL_Read
  ConsentUI -->|"Sync Click + Bridge UUID clientAttemptId -> window.open"| GL_Write

  CRX_Bridge --> OriginGate
  GL_Read --> OriginGate
  GL_Write -->|"PIN + Initials Direct from GreenLeaf Origin"| OriginGate
  ZoneA -->|"publisher_funded LLM Stream (Zero Client Auth)"| OriginGate

  OriginGate --> ProxyResolver
  ProxyResolver --> AuthHeaderGate
  ProxyResolver --> ZodSanitizer
  AuthHeaderGate --> RatePinGate
  ZodSanitizer --> RatePinGate
  RatePinGate --> SecretVault
```

### View 5 — End-to-End Federated Savings & Cross-Origin Reservation Sequence Diagram

```mermaid
sequenceDiagram
  autonumber
  actor Visitor as "Visitor (CareBasket Tab)"
  participant CB as "CareBasket UI + Zustand + RuntimeBridge (Headless Engine)"
  participant FW as "Dual-Seam PrivacyFirewall (<=140c + Key-Aware + sly_data)"
  participant LLM as "Zero-Key LLM Gateway (Deferred Commit Otari -> Alias Failover)"
  participant CRX as "CivicRx Peer + Self-Origin /mcp (Origin 2)"
  participant RXG as "RxGuard External Peer (ihnpop.github.io)"
  participant GLW as "GreenLeaf write-window.js (Origin 3 COOP unsafe-none)"
  participant API as "services/api + MongoDB OCC Tx + Hardened SSE"
  actor Board as "GreenLeaf SSE Board (Pharmacist Tab)"

  Visitor->>CB: "Select CarePack / Note Pills + Set sly_data + Click Find Safe Plan"
  CB->>LLM: "POST /api/llm/v1/chat/completions (Zero API Key, alibaba/qwen3.8-flash)"
  LLM-->>CB: "Commit 200 SSE ONLY on first valid choices[0].delta (<4s Otari or Alias Failover)"
  CB->>CB: "carebasket_concierge delegates string request to internal assistance_navigator"
  CB->>FW: "Inspect CivicRx/RxGuard compact calls (both onConsent AND transport dispatch)"
  FW-->>CB: "PASS (<=140c, Key-Aware RxCUI Safe, 0 PII)"
  CB->>Visitor: "Display 1 Consent Card for CivicRx and 1 Consent Card for RxGuard"
  Visitor->>CB: "Click Allow (or Always Allow)"
  CB->>CRX: "Run civicrx_commons -> calls same-origin CivicRx /mcp (Zero 2nd Card)"
  CRX-->>CB: "AB-Rated Generics, NADAC Benchmarks, Coarse FPL Subsidy Matches"
  CB->>RXG: "Run rxguard_commons (6000 ms AbortController peer GET timeout)"
  RXG-->>CB: "Drug Interactions, Boxed Warnings, and FDA Recall Status"
  CB->>CB: "CruseFormSanitizer filters CRUSE UI -> Pure React 19 JSX Render"
  CB->>Visitor: "AgentWriteDiffGate stages pendingDiff card -> Visitor clicks Apply Plan"
  Visitor->>CB: "Click Reserve at GreenLeaf (or approve agent reserve_pickup_basket <=140c rxcui x qty)"
  CB->>CB: "RuntimeBridge injects CSPRNG crypto.randomUUID() clientAttemptId into unknownOutcomeSlice"
  CB->>GLW: "Sync window.open() launches write-window.js (Asserts window.top === window)"
  GLW->>API: "POST /api/pharmacy/quotes (Verify Stock, OCC version, NADAC*qty + USD 4.00/item)"
  API-->>GLW: "200 OK Locked Quote + Inventory Versions"
  Visitor->>GLW: "Enter 4-Digit Pickup PIN + Optional Initials -> Confirm 24-Hour Hold"
  GLW->>API: "POST /api/pharmacy/reservations (Idempotency-Key=clientAttemptId, Sorted rxcui OCC)"
  API->>API: "Acquire 15s Fenced leaseToken -> Tx (Sorted rxcui, scrypt Semaphore, Mint GL-7K4M9P2X, Complete Idempotency)"
  API-->>GLW: "201 Created {boardEntryId, reservationCode: GL-7K4M9P2X, maskedCode: GL-****2X, expiresAt}"
  API-->>Board: "Post-Commit SSE id: epoch-seq event: reservation.created (Masked GL-****2X Only)"
  GLW-->>CB: "postMessage receipt -> Zustand holds full GL-7K4M9P2X privately (LLM sees GL-****2X only)"
  Visitor->>CB: "Confirm compile_doctor_subsidy_packet (reads full GL-7K4M9P2X locally from Zustand)"
  CB-->>Visitor: "Render Printable Packet + RFC 8785 JCS Canonical Preimage + SHA-256 Verify Button"
```

### View 6 — Degraded-Mode & Unknown-Outcome Recovery Flow Diagram

```mermaid
flowchart TD
  StartFlow["Federated Request, LLM Turn, or Cross-Origin Mutation Initiated"] --> FailureType{"Which Fault Occurred?"}

  FailureType -->|"NIH RxNorm or openFDA Timeout > 3500 ms or 429/5xx"| FedFallback["CivicRx Adapter Trips Half-Open Circuit (30s after 5 Fails)"]
  FedFallback --> ServeSeeded["Serve MongoDB rx_lookup_cache or Seeded drugs_nadac (sourceMode: SEEDED_FALLBACK)"]

  FailureType -->|"Primary Otari Fails or Stalls > 4000 ms Before First Valid Delta"| LlmFailover["LlmGatewayService Translates Model Alias (qwen/qwen3.8-flash or gemini-2.5-flash) Before Header Commit"]
  LlmFailover -->|"Backup Valid Delta Arrives"| StreamBackup["Commit 200 SSE and Stream Failover Chunks"]
  LlmFailover -->|"Both Fail Pre-Commit or 429 Quota"| OfflineWorkspace["Return Clean 502 JSON / 429 text/plain + CORS -> Pre-AI Workspace + BYOK"]
  FailureType -->|"Upstream Drops Post-Commit or Hits 45000 ms"| MidDrop["Emit SSE LLM_STREAM_INTERRUPTED + [DONE] (Abort Upstream on req.close)"]

  FailureType -->|"RxGuard Fetch > 6000 ms, Bridge Frame > 10000 ms, or Cancel Clicked"| PeerTimeout["RuntimeBridge AbortController Cancels GET / Turn"]
  PeerTimeout --> FailClosedWarn["Continue Savings Plan + Display Pharmacist Verification Warning for Skipped Safety Check"]

  FailureType -->|"write-window.js Network Drop, 3-Min Timeout, or postMessage Loss"| UnknownState["Classify as status: unknown + Store clientAttemptId (STRICTLY ZERO AUTO-RETRY)"]
  UnknownState --> LookupButton["Visitor Clicks Check Hold Status (GreenLeaf Window or CareBasket Recovery Panel)"]
  LookupButton --> CapCheck["GET /api/pharmacy/reservations/by-idempotency/:clientAttemptId (128-bit UUID Capability)"]
  CapCheck -->|"200 found: true"| HydrateReceipt["Hydrate Original GL-XXXXXXXX Receipt and Masked Board State Safely"]
  CapCheck -->|"202 pending: true (IN_FLIGHT)"| WaitPoll["Prompt Visitor Hold Is Still Processing -> Re-Check in 2 Seconds"]
  CapCheck -->|"200 found: false (Lease Expired/Rolled Back)"| SafeRetry["Inform Visitor No Hold Was Created -> Offer Fresh New Reservation Attempt"]

  FailureType -->|"MongoDB OCC Version Conflict or Exhausted WriteConflict 112"| OccReject["Release Fenced leaseToken Lock + Return 409 OCC_VERSION_CONFLICT with currentResource"]
  OccReject --> RequotePrompt["Prompt Visitor to Review Updated Stock/Price Before Submitting New Attempt"]
```

---

## Origin & Route Security Header Matrix (`OPP-S2-001` & `OPP-S2-011`)

CDN routing rules (`vercel.json` / Cloudflare Pages `_headers`) MUST define **non-overlapping path blocks** (never applying wildcard `/*` HTML `frame-ancestors 'none'` over `/bridge/*` or `/runtime/*`) and disable SPA `/index.html` fallback for missing machine/agent paths (returning real `404`):

| Route / Asset Class | `Cross-Origin-Opener-Policy` | `Cross-Origin-Resource-Policy` | `Access-Control-Allow-Origin` | `X-Frame-Options` | `Content-Security-Policy` (Prod vs Local Dev) |
|---|---|---|---|---|---|
| **Main HTML Pages (`/`, `/index.html` across Origins 1, 2, 3)** | `same-origin-allow-popups` *(Preserves `window.opener` for `GreenLeaf` popup)* | `same-origin` | Omit | Omit *(Enforced via CSP `frame-ancestors 'none'`)* | **Prod:** `default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https:; frame-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; require-trusted-types-for 'script'; trusted-types agentify-website`<br>**Local Dev Only:** Permit `http:` scheme inside `connect-src` & `frame-src` (no invalid `http://[::1]:*`) |
| **Bridge Assets (`/bridge/action-bridge.html`, `/bridge/*`)** | `unsafe-none` *(Prevents Browsing Context Group severing `window.opener`)* | `cross-origin` | Omit *(No credentials)* | **Omit (`0` header)** | **Explicit replacement header WITHOUT `frame-ancestors`:** `default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https:; base-uri 'self'; object-src 'none'; require-trusted-types-for 'script'; trusted-types agentify-website` (`http:` added in local dev only) |
| **Sandbox Worker (`/runtime/sandbox-worker.js`)** | Omit | `cross-origin` | Omit | Omit | `default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'` |
| **Public Agent Artifacts (`/agent-manifest.json`, `/*.network.json`, `/links.json`, `/agent-mcp.json`, `/.well-known/nsdeploy*.json`, `/*.js`)** | Omit | `cross-origin` | `*` *(on manifests, `.network.json`, `links.json`, `agent-mcp.json`, `.well-known/*`)* | Omit | Inherited static policy (`nosniff`, HSTS) |
| **API: `/api/llm/v1/*` (`GET /models`, `POST /chat/completions`, `OPTIONS`)** | Disabled in `Helmet` | `cross-origin` | Exact owned origins (`CareBasket`, `CivicRx`, `GreenLeaf`) + `Vary: Origin` | Disabled in `Helmet` | Disabled in `Helmet`; `OPTIONS` returns `204` with `Access-Control-Allow-Methods: GET, POST, OPTIONS` and `Access-Control-Allow-Headers: Content-Type, Authorization, X-Correlation-Id` |
| **API: `/mcp`, `/api/civicrx/*`, `/api/pharmacy/inventory`, `/api/pharmacy/quotes`, `/api/health/*`** | Disabled in `Helmet` | `cross-origin` | `*` *(No credentials)* | Disabled in `Helmet` | Disabled in `Helmet`; `OPTIONS /mcp` allows `Content-Type, Accept, Mcp-Session-Id, X-Correlation-Id` |
| **API: `/api/pharmacy/reservations*`, `/board/*`, `/events`** | Disabled in `Helmet` | `cross-origin` | Exact `GreenLeaf` origin (`CareBasket` + `GreenLeaf` on `by-idempotency`) + `Vary: Origin` | Disabled in `Helmet` | SSE routes additionally emit `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`, bypass compression |

---

## Per-Agent Neuro SAN Character Budget Allocation (`OPP-S2-009`)

Cognizant's runtime exposes all `website_*` actions declared on a site to every agent inside that site (`network_design.md` line 44) and appends ~`2,000` characters of CRUSE/tool guidance to front agents (`~400` chars to internal specialists). Every owned agent stays strictly `< 5,000` expanded `.hocon` instruction characters and well below the `< 16,000` single-call `CALL_BUDGET` ceiling (`< 10,000` actual):

| Owned Agent (`Network`) | Expanded `.hocon` Instructions | Runtime CRUSE + Tool Guidance | Visible Tool Schemas Count & Size | Total Single-Call `CALL_BUDGET` | Headroom Below `16,000` |
|---|---|---|---|---|---|
| **`carebasket_concierge`** (`carebasket_desk`) | `<= 3,900` chars *(incl. `{grounding_rules}`, `{partner_rules}`, `{cruse_rules}`)* | `~2,000` chars | `4` `website_*` (`~3,200` chars) + `assistance_navigator` (`~250`) + `GreenLeaf` + `RxGuard` (`~400`) = `~3,850` chars | **`~9,750` chars** | `6,250` chars (`39%`) |
| **`assistance_navigator`** (`carebasket_desk`) | `<= 1,800` chars *(No `{cruse_rules}`)* | `~400` chars *(Website tool note only)* | `4` `website_*` injected by runtime (`~3,200` chars) + `CivicRx` partner tool (`~200` chars) = `~3,400` chars | **`~5,600` chars** | `10,400` chars (`65%`) |
| **`civicrx_advisor`** (`civicrx_commons`) | `<= 2,500` chars | `~2,000` chars | `1` non-overlapping `website_get_civicrx_page_facts` (`~450` chars) + `3` same-origin `/mcp` tools (`~1,850` chars) = `~2,300` chars | **`~6,800` chars** | `9,200` chars (`58%`) |
| **`greenleaf_pharmacist_desk`** (`greenleaf_pharmacy`) | `<= 2,600` chars | `~2,000` chars | `check_stock_and_price` (`~700`) + `get_pickup_board_summary` (`~350`) + bridge `reserve_pickup_basket` (`~950`) = `~2,000` chars | **`~6,600` chars** | `9,400` chars (`59%`) |

---

## Detailed Component Specification Table

Every deployable application, shared workspace package, and backend service layer is bounded to explicit ownership, contracts, scaling, and recovery behaviors:

| Component / Module | Owner | Public Interface | Data Owned | Dependencies | Scaling Model | Failure Mode | Health Signal | Recovery Behavior |
|---|---|---|---|---|---|---|---|---|
| `apps/carebasket-web` (`Origin 1`) | Frontend / CareBasket Squad | HTTPS SPA + `/agent-manifest.json`, `/carebasket_desk.network.json`, `/links.json`, `/agent-mcp.json`, `/.well-known/nsdeploy*.json`, `/site.js`, `/site-actions.js`, `/bridge/action-bridge.html`, `/runtime/*` | Browser-tab Zustand state (`basketSlice`, `slyDataSlice`, `unknownOutcomeSlice`, `pendingDiffQueue[]`, private `GL-XXXXXXXX`) + component-local `NoteRedactorPanel` `useState` preview (`0` persisted bytes) | `@carebasket/ui-kit`, `@carebasket/runtime-bridge`, `@carebasket/privacy-firewall`, `@carebasket/contracts`, dynamic `/runtime/index.js`, `services/api`, peers | Global Static Edge CDN (`0 ms` cold start, immutable hashed assets + strict unhashed Rollup entries) | LLM gateway unreachable, popup blocked, peer fetch stall | CDN HTTP `200`, Playwright/Spec §6 boot check (`window.__nsweb`) | Pre-AI workspace operates locally; sync `window.open` retry fallback; `6,000 ms` peer GET abort + `10,000 ms` bridge timeout + Cancel button |
| `apps/civicrx-web` (`Origin 2`) | Frontend / CivicRx Squad | HTTPS SPA + `/agent-manifest.json` (`allowed_peers` includes self-origin), `/civicrx_commons.network.json`, `/links.json`, `/agent-mcp.json`, `/.well-known/nsdeploy*.json`, `/site.js`, `/site-actions.js`, `/bridge/action-bridge.html`, `/bridge/bridge-actions.js` (`get_civicrx_page_facts`, `*`), `/runtime/*`, authenticated edge proxy `/mcp` | Ephemeral search/filter/equivalence/subsidy UI state (`CivicRxStore`) | `@carebasket/ui-kit`, `@carebasket/runtime-bridge` (`./action-adapter`), `@carebasket/contracts`, dynamic `/runtime/index.js`, `services/api` | Global Static Edge CDN + Edge `/mcp` proxy adding `X-Edge-Proxy-Secret` | API latency spike or NIH/openFDA slow upstream | CDN HTTP `200`, `check_partner.mjs` clean pass | Displays `sourceMode: "SEEDED_FALLBACK"` badge with effective NADAC date |
| `apps/greenleaf-web` (`Origin 3`) | Frontend / GreenLeaf Squad | HTTPS SPA + `/agent-manifest.json`, `/greenleaf_pharmacy.network.json`, `/links.json`, `/agent-mcp.json`, `/.well-known/nsdeploy*.json`, `/site.js`, `/site-actions.js`, `/bridge/action-bridge.html`, `/bridge/reserve-popup.html`, `/bridge/bridge-actions.js`, `/bridge/write-window.js` + static `/bridge/write-window.css`, `/runtime/*`, SSE board client | Ephemeral GreenLeaf storefront UI + `sessionStorage` active `clientAttemptId` inside open popup | `@carebasket/ui-kit`, `@carebasket/runtime-bridge` (`./action-adapter`), `@carebasket/contracts`, dynamic `/runtime/index.js`, `services/api` | Global Static Edge CDN; client-side `EventSource` auto-reconnect | SSE disconnect, `reservationVersion` gap, framed popup attempt, socket drop | CDN HTTP `200`, `EventSource.readyState === OPEN` | `window.top === window` abort; `EventSource` `Last-Event-ID` snapshot resync; version-gap `GET` re-fetch; *"Check Hold Status"* (`202` wait / `200` hydrate) |
| `@carebasket/contracts` | Platform Contracts Owner | TypeScript types & Zod `.strict()` schemas for REST, `/mcp`, SSE, `website_*`, `bridge`, CRUSE (`./cruse`), error envelopes, and static `SEEDED_*_RXCUIS` | Zero runtime state (compile-time & validation schemas only) | `zod` | Bundled tree-shaken library | Schema mismatch at boundary | TypeScript `strict` check (`verify:type`) | Fail-closed `400 VALIDATION_ERROR` with exact field path |
| `@carebasket/privacy-firewall` | Security & Privacy Squad | `ClinicalNoteRedactor`, Key-Aware `EgressFirewallPolicy`, `PiiPatternScanner`, `CompactQueryFormatter`, `FplBracketNormalizer`, `JcsReceiptSigner` | Transient in-memory `redactedPiiSpans[]` & RFC 8785 session ledger entries | **`dependencies: {}` (0 runtime deps)**, browser Web Crypto `crypto.subtle` | Pure synchronous client JS (`<= 25 ms` p95) | Unlabeled PII edge case or >140-char payload | Unit + parity test suite (`FR-002`, `SEC-001`, `PRIV-006`) | Returns actionable `EGRESS_TOO_LONG (<N>/140 chars)` or `EGRESS_FIREWALL_BLOCKED`; key-aware RxCUI context prevents subsidy false positives |
| `@carebasket/runtime-bridge` | Agent Runtime Integration Squad | `EngineBootAdapter`, `RuntimeSessionController`, `TransportEgressInterceptor` (pre-`alwaysAllowed` `requestConsent` + scoped `fetch`/bridge iframe), FIFO `AgentWriteDiffGate`, Per-Invocation `SpecialistWriteGuard`, Normalized `CruseFormSanitizer`, `WriteWindowLauncher`, lightweight `./action-adapter` (`<= 15 KB` bridge cap) | `pendingDiffQueue[]`, per-invocation agent context, `clientAttemptId` tracking, `StoreBridgeRegistry` | `@carebasket/contracts`, `@carebasket/privacy-firewall`, dynamic `/runtime/index.js` | In-browser per-tab adapter | Always-allow bypass attempt, parallel specialist write race, PII CRUSE form, stalled peer fetch, dropped write | Unit + Spec §6 + `ui-boundary-guard` checks | Pre-`alwaysAllowed` + scoped hooks block leaks; returns `{ ok: false }` (never throws); normalized key/title PII scan; injects CSPRNG `clientAttemptId`; aborts peer GET at `6,000 ms` |
| `@carebasket/ui-kit` | Frontend Design System Squad | `AccessibilityModeProvider`, `StackedCardReflow`, `ConsentCardModal`, `StagedDiffCard`, `DoctorPacketPrintLayout` | UI accessibility mode preference (`STANDARD` vs `LARGE_PLAIN`) | React 19, Tailwind semantic tokens (`DESIGN.md`), `@carebasket/contracts` | Bundled UI library (`<= 220 KB` app gzip budget) | Viewport overflow on zoom, focus loss on Consent Card | `axe-core` WCAG 2.2 AA (`0` critical/serious) | Automatic `< 768px` / `>= 150%` zoom stacked card reflow; deterministic focus restore |
| `services/api` — `LlmGatewayService` & Adapters | Backend / AI Gateway Squad | `OPTIONS`/`GET /api/llm/v1/models`, `POST /api/llm/v1/chat/completions` (Deferred-Commit SSE) | `rate_limit_buckets` (`callerIpHmac` + token quota + persistent `llm:global:<UTC_YYYY_MM_DD>`) | `ILlmProviderClient` (`OtariSseAdapter` + `FailoverSseAdapter`, both with dedicated `CircuitBreaker`s), `SseLineFramer`, `ModelAliasTranslator`, `IRateLimitRepository`, Global CORS | Single active Node 22 instance (`replicas: 1` MVP; MongoDB-shared quotas ready for scale-out) | Otari stall `> 4,000 ms`, keepalive stall, `429`/`5xx`, mid-stream drop, client disconnect | `/api/health/ready` (`llmGateway`), `llmPrimaryRequests` vs `llmFailoverRequests` | Deferred `200` commit on first valid delta; `502` JSON / `429 text/plain` + CORS pre-commit; `LLM_STREAM_INTERRUPTED` post-commit; separated `clientDisconnectSignal` aborts upstream without tripping breaker |
| `services/api` — `DrugCatalogService`, `SubsidyMatcherService` & `/mcp` | Backend / Civic Data Squad | `POST`/`GET /mcp` (Authenticated 2-Hop Edge Secret OR Direct 1-Hop), `GET /api/civicrx/drugs/*`, `POST /api/civicrx/subsidies/evaluate` | Read/cache access to `drugs_nadac`, `rx_lookup_cache`, `assistance_programs` | `IRxNormClient`, `IOpenFdaClient` (`NihRxNormAdapter`, `OpenFdaAdapter`), `McpJsonRpcService`, `IDrugRepository` / `IAssistanceRepository` / `IRxCacheRepository` | Single active Node 22 instance behind `/mcp` CORS & `CivicRx` authenticated edge proxy | NIH/openFDA timeout (`> 3,500 ms`), `429`/`5xx`, forged `X-Forwarded-Client-Ip` | `/api/health/ready` (`drugsSeeded >= 40`), `rxCacheHitCount` / `rxCacheMissCount` | Half-open circuit breaker (`30s` open after `5` fails) serves `rx_lookup_cache` or `SEEDED_FALLBACK`; `EDGE_PROXY_SECRET` + `IClock` prevent IP spoofing |
| `services/api` — `ReservationHoldService`, `StageBoardReadyUseCase` & `UpdateHoldStatusUseCase` | Backend / Pharmacy Transactions Squad | `GET /inventory`, `POST /quotes`, `POST /reservations`, `GET /reservations*`, `PATCH /board/:id/stage-ready`, `PATCH /reservations/:code/status` | `pharmacy_inventory` (`version` OCC), `pickup_reservations`, `idempotency_records` (`15s` fenced `leaseToken`) | `IInventoryRepository`, `IReservationRepository`, `IIdempotencyRepository`, `HoldTransactionRunner`, `PinLockoutService` (`scrypt` max-4 semaphore, `403 PIN_INVALID`, lockout reset), `ISseBroker` | Single-primary Atlas M0 (`maxPoolSize: 10`, `100 ops/sec` cap) + Single active Node 22 replica (`replicas: 1`) | Multi-item `WriteConflict` (`112`), expired lease race, `by-idempotency` `IN_FLIGHT`, PIN brute-force / `scrypt` DoS | `/api/health/ready` (`inventorySeeded >= 20`), `occConflictCount`, `expirySweepReleasedUnits` | Sorted-`rxcui` locking; fenced `leaseToken` + resource-scoped `requestHash` + `releaseLeaseOnFailure` across `4xx`/`5xx`; `202 pending: true` on active `IN_FLIGHT`; non-rolled-back failed PIN pipeline (preserving `lockedUntil > now`); max-`4` `scrypt` semaphore |
| `services/api` — `SingleNodeSseBroker` & `ReservationExpirySweeper` | Backend / Realtime Ops Squad | `GET /api/pharmacy/events` (`text/event-stream`, `id: <streamEpoch>-<seq>`, `X-Accel-Buffering: no`, `req.setTimeout(0)`, `ISseClientSink`) | 5-min in-memory SSE event ring buffer (`max 500` frames), `streamEpoch` boot token | `IReservationRepository`, `IInventoryRepository`, `IClock` | Single-active-instance (`replicas: 1` MVP; `5` conns/IP, `200` global cap; Change Streams + lease path documented for `CTRL-17`) | Proxy buffering, Node `300s` timeout, slow-client heap bloat, stale `Last-Event-ID` | `activeSseClients`, `expirySweepReleasedUnits`, p95 flush `<= 150 ms` | Immediate `res.flushHeaders()` + `event: snapshot` on epoch/seq miss; compression excluded; `writableLength > 65_536` drop; 3-tier CAS sweep emitting post-commit `reservation.updated` & `inventory.updated` SSE |
| **MongoDB Atlas M0** | Platform Data Squad | MongoDB Wire Protocol TLS (`MONGODB_URI` private connection) | `drugs_nadac`, `rx_lookup_cache`, `assistance_programs`, `pharmacy_inventory`, `pickup_reservations`, `idempotency_records`, `rate_limit_buckets` | Atlas M0 `3-node PSS` Replica Set (`wiredTiger`) | `512 MB` storage ceiling (`< 150 MB` enforced), `100 ops/sec` CRUD cap, `maxPoolSize: 10`, `IXSCAN` indexes | Pool saturation, transient replica election (`code 112`), storage growth | `ping <= 500 ms` on `/api/health/ready`, zero `COLLSCAN` explain plans | TTL indexes (`24h` caches/buckets/idempotency; `expiresAt + 72h` `purgeAt` on reservations); explicit `startTransaction`/`commitTransaction`/`abortTransaction` (`maxConflictRetries = 2` within `3s`) -> `TransactionConflictExhaustedError` |

---

## Cross-cutting decisions

| Decision | Requirement IDs | ADR | Owner | Status |
|---|---|---|---|---|
| **Zero-Login, Origin-Scoped Tab Isolation + 3-Host Loopback Cookie Separation + Non-Overlapping `COOP`/`CORP`/Valid CSP3 Matrix** | `SYS-001`, `SYS-005`, `SYS-006`, `PRIV-001`, `PRIV-002`, `OPS-008` | [ADR-001](./adr/ADR-001-hybrid-cdn-mern-multi-origin-topology.md) | Platform Architect | ACCEPTED |
| **Hybrid Multi-Entry Rollup CDN (`site.js`, `site-actions.js`, `bridge/*.js`, unhashed CSS, non-SPA `404`), Self-Origin `/mcp` + Dual-Mode Proxy IP & Single-Replica MVP (`CTRL-17` Scale-Out Path)** | `SYS-002`, `SYS-004`, `SYS-005`, `NFR-001`, `NFR-002`, `SEC-006`, `SEC-010`, `OPS-005` | [ADR-001](./adr/ADR-001-hybrid-cdn-mern-multi-origin-topology.md) | Platform Architect | ACCEPTED |
| **Publisher-Funded Zero-Key LLM Gateway (`alibaba/qwen3.8-flash`) with `OPTIONS` `Authorization` Preflight, Two-Phase Deferred SSE Commit, `req.on("close")` Abort, Alias Failover & MongoDB Daily Caps** | `SYS-008`, `SYS-009`, `SYS-020`, `FR-020`, `NFR-004`, `SEC-004`, `SEC-005` | [ADR-002](./adr/ADR-002-publisher-funded-llm-gateway-with-alias-failover.md) | AI Gateway Lead | ACCEPTED |
| **Browser-Local `sly_data` Vault (`allow_sly_data: []`), Ephemeral `0`-Byte Clinical Note Redactor, Dual-Seam Transport Firewall (`"Always allow"` Immune) & JSON Key-Aware RxCUI Exemption** | `SYS-010`, `FR-002`, `FR-003`, `FR-004`, `SEC-001`, `PRIV-002`, `PRIV-003`, `PRIV-008` | [ADR-003](./adr/ADR-003-client-side-privacy-vault-and-egress-firewall.md) | Security & Privacy Lead | ACCEPTED |
| **Headless `Engine` + React CRUSE Sanitizer, Non-Throwing `SpecialistWriteGuard`, Staged Diff Gate, Masked `get_workspace_state` & RFC 8785 JCS Receipt** | `SYS-007`, `FR-006`, `FR-007`, `FR-009`, `SEC-009`, `PRIV-006` | [ADR-003](./adr/ADR-003-client-side-privacy-vault-and-egress-firewall.md) | Security & Privacy Lead | ACCEPTED |
| **Top-Level `write-window.js` (`COOP: unsafe-none`, `window.top === window`), Bridge-Injected CSPRNG `clientAttemptId` & Compact `rxcui x qty` Delegation** | `SYS-012`, `SYS-013`, `SYS-017`, `FR-017`, `FR-024`, `SEC-002`, `PRIV-005` | [ADR-004](./adr/ADR-004-cross-origin-write-window-occ-and-leased-idempotency.md) | Transactions Lead | ACCEPTED |
| **Sorted-`rxcui` ACID OCC (`code 112` -> `409`), `leaseToken`-Fenced Atomic-Tx Idempotency (`202 pending`), 3-Tier CAS Sweep (`+72h` TTL), `scrypt` Semaphore (`<= 4`) & Non-Rolled-Back PIN Lockouts** | `SYS-014`, `FR-022`, `FR-023`, `NFR-008`, `PRIV-007`, `SEC-003`, `SEC-008` | [ADR-004](./adr/ADR-004-cross-origin-write-window-occ-and-leased-idempotency.md) | Transactions Lead | ACCEPTED |
| **Hardened Masked SSE (`streamEpoch-seq`, `X-Accel-Buffering: no`, `req.setTimeout(0)`, Slow-Socket Drop), `stage-ready` Provenance & Immutable CI Rollback (`RTO <= 15m`, `RPO = 0`)** | `SYS-015`, `SYS-019`, `SYS-020`, `SYS-021`, `FR-018`, `NFR-003`, `NFR-011`, `OPS-001`–`OPS-008` | [ADR-004](./adr/ADR-004-cross-origin-write-window-occ-and-leased-idempotency.md) | Platform SRE | ACCEPTED |

---

## Failure analysis

Every critical path enforces deterministic deadlines, bounded retries, and safe fallback states with zero duplicate side effects:

| Critical Flow | Timeouts | Retry Policy & Budget | Circuit Breaking | Overload / `429` Behavior | Partial-Failure & Unknown-Outcome Behavior | Reconciliation & Operator Action |
|---|---|---|---|---|---|---|
| **Zero-Key SSE LLM Chat Completions (`POST /api/llm/v1/chat/completions`)** | `4,000 ms` primary first-valid-delta trigger; `45,000 ms` total stream deadline | `1` automatic server-side failover from **Mozilla Otari** to backup (`OpenRouter` / `Gemini Flash`) using Model Alias Map **only** before first valid `choices[0].delta` JSON chunk commits `200` headers; `0` retries post-commit | `5` consecutive primary failures open Otari breaker for `30 seconds` (routing immediately to backup, then half-open probe) | `TRUST_PROXY_HOPS=1` sliding window (`20 req/min`, `150/day`, `<= 60,000` tokens/IP/day) + MongoDB-persisted global daily cap (<= \$5.00/day) -> `429 text/plain` + CORS + `Retry-After: 60` | Pre-commit double fail returns clean `502` JSON + CORS; post-commit upstream drop emits `LLM_STREAM_INTERRUPTED` + `[DONE]`; `req.on("close")` aborts upstream `fetch()` immediately | Operator monitors `llmDailyBudgetUsedPct` & `llmFailoverRequests` via `/api/health/ready`; rotates provider keys or adjusts cap env var without redeploy |
| **CivicRx Federal Drug Enrichment (`RxNorm` & `openFDA` via REST / `/mcp`)** | `3,500 ms` `AbortSignal.timeout` per federal API call; `2,000 ms` warm API ceiling | `0` synchronous network retries on timeout or `429`/`5xx` (immediate fallback preserves p95 `<= 1,800 ms`) | Independent `RxNormAdapter` and `OpenFdaAdapter` breakers: `5` consecutive faults open for `30 seconds` before single half-open test | Verified `/mcp` edge proxy (`X-Edge-Proxy-Secret` + `X-Forwarded-Client-Ip`) isolates `60 req/min` buckets per real client IP; trips breaker cleanly on upstream `429` | Serves MongoDB `rx_lookup_cache` (if stale hit exists) or seeded `drugs_nadac` records explicitly labeled `provenance.sourceMode: "SEEDED_FALLBACK"` | `rxCacheMissCount` & circuit metrics logged via correlation IDs; operator runs idempotent `seed` refresh when upstream schemas update |
| **Browser Cross-Origin Peer Composition (`CivicRx`, `RxGuard`, `GreenLeaf` Read)** | `6,000 ms` `AbortController` on peer HTTP `fetch()` in `@carebasket/runtime-bridge` (excluding `/api/llm/*` & 3-min write window); `10,000 ms` Cognizant hidden iframe fallback | `0` automatic cross-origin retries on declined Consent Cards or timeouts; agent may self-compact once on local `EGRESS_TOO_LONG` (`<= 140` chars) before network contact | Per-turn runtime budgets: max `4` partner calls (`1` per network URL), `24` agent calls, depth `5`, `90s` turn execution | Over-budget calls fail deterministically (`Skipped <label>: ...`); dual-seam transport guard blocks `"Always allow"` leaks (`SEC-001`) | Visitor *Decline*, `6,000 ms` fetch abort, `10,000 ms` bridge timeout, or *"Cancel Waiting Turn"* completes partial savings plan + displays pharmacist safety disclaimer | Zero server reconciliation needed; RFC 8785 session privacy receipt logs `DECLINED` / `TIMEOUT_SKIPPED` outcome accurately |
| **GreenLeaf Cross-Origin Hold (`write-window.js` -> `POST /api/pharmacy/reservations`)** | `180,000 ms` (`3 min`) write-window user budget; `3,000 ms` backend transaction deadline | **Browser: `0` automatic retries** (`status: "unknown"` with bridge-injected `clientAttemptId`). **Server:** `MongoSessionTransactionManager` explicit `startTransaction` loop (`maxConflictRetries = 2` within `3,000 ms`, sorted `rxcui`) | Exhausted `WriteConflict` (`code 112`) throws `TransactionConflictExhaustedError` -> `409 OCC_VERSION_CONFLICT` with post-abort `currentResource`; `maxPoolSize: 10` | `10 req/min` in-memory IP HMAC sliding throttle -> `429`; active duplicate `Idempotency-Key` within `15s` fenced `leaseToken` -> `409 IDEMPOTENCY_IN_FLIGHT` | `GET /by-idempotency/:clientAttemptId` returns `202 pending: true` during active `IN_FLIGHT` lease (`leaseExpiresAt > now`), `200 found: true` on committed hold, or `200 found: false` if rolled back/expired; `releaseLeaseOnFailure` runs on all post-lease `4xx`/`5xx` | Visitor clicks *"Check Hold Status"* (`by-idempotency`); `ReservationExpirySweeper` restores unclaimed stock after `24h` (`boot` + `60s` + lazy) and emits post-commit SSE |
| **Pharmacist Live SSE Board & PIN Verification (`GET /events`, `PATCH /status`)** | `15,000 ms` SSE heartbeat cadence; `req.setTimeout(0)` (`> 300s`); `15-min` IP-scoped PIN lockout (`5` failures) | Native `EventSource` reconnect with `Last-Event-ID: <streamEpoch>-<seq>`; `0` client mutation retries on `409`/`429` | Max `5` SSE conns per IP HMAC & `200` global SSE cap; slow sockets (`writableLength > 65_536`) disconnected; max `4` concurrent `scrypt` semaphore | `10 req/min` on status/stage-ready; non-transactional atomic `$inc` persists failed PIN counts (`429 PIN_LOCKED_OUT`) without rollback; `pinLockoutsByIp` pruned/capped (`<= 100` keys) | Stale `streamEpoch` or evicted `seq` forces `event: snapshot`; `reservationVersion` gap triggers `GET /reservations`; expired hold lazily restored (`409 RESERVATION_EXPIRED`) | Pharmacist verifies full `GL-XXXXXXXX` + `4`-digit PIN or enters `X-Pharmacist-Token` (`DEMO_PHARMACIST_TOKEN`) to complete, cancel, or unlock `20`-fail global ceiling |

---

## Architecture validation

- [x] **Public contracts are versioned:** REST, `/mcp` (`2025-03-26`), SSE (`streamEpoch-seq`), `agent-manifest.json`, `links.json` (`version: 1`), `nsdeploy` `.well-known` metadata, and `@carebasket/contracts` Zod schemas declare explicit versions and backward-compatibility invariants (`SRS.md` §7).
- [x] **Modules do not import another module's internals:** Frontend apps consume only public package exports along a strict unidirectional DAG (`apps/* -> @carebasket/ui-kit | @carebasket/runtime-bridge -> @carebasket/privacy-firewall (0 runtime deps) -> @carebasket/contracts`), multi-entry Rollup builds (`preserveEntrySignatures: "strict"`, `optimizeDeps.exclude`) load `/runtime/index.js` dynamically from `originUrl` without static `/runtime/*` imports in `packages/*`, and `services/api` enforces strict 4-layer OOP Dependency Inversion (`Layer 2 -> Pure Layer 2/3 Ports <- Layer 4`, `NFR-001`).
- [x] **Trust boundaries map to security controls:** Browser memory `sly_data` (`PRIV-002`), dual-seam pre-card + transport-level key-aware firewall (`SEC-001`), headless `Engine` + non-throwing `SpecialistWriteGuard` + `AgentWriteDiffGate` + `CruseFormSanitizer` (`SEC-009`), non-overlapping `COOP`/`CORP`/valid-CSP3 headers (`SEC-007`), `OPTIONS` `Authorization` CORS preflight + `400` gate (`SEC-004`, `SEC-006`), `write-window.js` `window.top === window` + exact `callerOrigins` (`SEC-002`), dual-mode proxy IP resolution (`TRUST_PROXY_HOPS=1` vs `/mcp` `X-Edge-Proxy-Secret`), and `scrypt` semaphore + non-rolled-back `(code, callerIpHmac)` PIN lockout (`SEC-003`) cover every boundary crossing.
- [x] **Data flows map to classification and retention:** Zero PII/PHI in MongoDB or logs (`PRIV-004`); `raw_clinical_notes` never persisted (`0` bytes, `PRIV-008`); full `GL-XXXXXXXX` withheld from LLM `website_get_workspace_state` (`maskedCode` only, `PRIV-005`); coarse 5-tier FPL k-anonymization (`PRIV-003`); `24h` TTL on `rx_lookup_cache`, `idempotency_records`, `rate_limit_buckets`; `24h` transactional expiry + `expiresAt + 72h` `purgeAt` on `pickup_reservations` (`PRIV-007`); RFC 8785 JCS `SHA-256` local audit seal (`PRIV-006`).
- [x] **Capacity and cost assumptions are current:** Global CDN free/hobby tier (`>= 99.9%`), single-active-replica Node 22 container (`>= 99.5%`, `RTO <= 15m`, `RPO = 0`, Change Streams + distributed lease path documented for `CTRL-17`), MongoDB Atlas M0 `< 150 MB` (`< 30%` of `512 MB` ceiling, `IXSCAN` verified), and MongoDB-persisted daily publisher LLM spend cap (<= \$5.00/day + `<= 60,000` tokens/IP/day + `req.on("close")` abort).
- [x] **Every critical dependency has degradation and recovery behavior:** Otari -> alias-translated OpenRouter/Gemini `< 4s` pre-delta -> `502`/`429` + pre-AI workspace + BYOK; NIH/openFDA `3,500 ms` -> `rx_lookup_cache` / `SEEDED_FALLBACK`; peer `6,000 ms` fetch abort / `10,000 ms` bridge timeout + Cancel -> partial plan + warning; `write-window.js` drop -> `"unknown"` zero-retry + bridge-minted `clientAttemptId` (`202 pending` / `200 found`); `WriteConflict` `112` -> `409 OCC_VERSION_CONFLICT` with `currentResource`.
