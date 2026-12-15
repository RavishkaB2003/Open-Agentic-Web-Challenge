# System Requirements Specification (SYSRS) — CareBasket Federated Prescription Savings Ecosystem

## 1. Document Control & Normative References

| Field | Value |
|---|---|
| **Document ID** | `CB-SPEC-SYSRS-001` |
| **Standard Alignment** | ISO/IEC/IEEE 29148:2018 (System Requirements Specification) & C4 System Context |
| **Upstream Baseline** | [URS.md](./URS.md) (`CB-SPEC-URS-001`: `URS-001` through `URS-018`) |
| **Companion Documents** | [SRS.md](./SRS.md) (`CB-SPEC-SRS-001`), [DATABASE_DESIGN.md](../database/DATABASE_DESIGN.md) (`CB-DB-DESIGN-001`), [DEBATE_LEDGER.md](../reviews/DEBATE_LEDGER.md) |
| **Normative Interoperability Profile** | Cognizant Worldwide Agentic Web MVP Profile 0.3 (`worldwide-agentic-web-mvp-0.3`, 18 Nov 2026) and Reference Runtime Hosting Rules |
| **Version** | `1.2.0` (Stages 1–4 Reconciled Canonical Baseline) |
| **Status** | Stage 4 Harmonized (`PROPOSITION -> OPPOSITION -> FINALIZER`) |

---

## 2. System Boundary & Multi-Origin Federated Topology

### 2.1 System Boundary Definition
The **CareBasket Federated Ecosystem** operates across **three owned web origins**, **one shared zero-PII MERN backend service origin**, **one live external community Agentic Web peer**, **two U.S. federal open health data APIs**, and **two OpenAI-compatible tool-calling LLM inference providers**.

Crucially, per Cognizant MVP Profile 0.3 Tenet 2 ("Browser Execution and Site Composition"), **there is no server-side multi-agent orchestrator**. Every published Neuro SAN agent network executes inside the visitor's own web browser JavaScript runtime (`runtime/engine.js` and `runtime/runner.js`). Server infrastructure is strictly bounded to:
1. Delivering immutable static web applications and public agent artifacts over global HTTPS CDN;
2. Providing a zero-key publisher-funded streaming SSE LLM inference proxy with automatic model-translated provider failover;
3. Serving authoritative U.S. public medication pricing/subsidy datasets and a stateless CORS Streamable HTTP `/mcp` server (proxied same-origin on `CivicRx Commons` and directly callable by peer developers); and
4. Enforcing ACID Optimistic Concurrency Control (OCC), `15s`-leased `Idempotency-Key` deduplication, 4-digit PIN cryptographic hashing with IP-scoped lockouts, 3-tier transactional inventory expiry restoration, and real-time Server-Sent Events (SSE) synchronization with masked pickup codes (`GL-****XX`).

### 2.2 Four-Origin Federated Agentic Web & Backend Topology

| Node / Origin | Production Origin Pattern | Local 3-Host Loopback Origin (Cookie-Isolated) | Agent Network & Front Agent | Role & Boundary Ownership |
|---|---|---|---|---|
| **Origin 1: CareBasket** (*Owned CDN App*) | `https://carebasket.<domain>` | `http://localhost:5173` | `carebasket_desk` (Front: `carebasket_concierge`; Specialist: `assistance_navigator`) | Flagship patient & caregiver workspace; bound to `localhost` locally so 1-click OpenRouter OAuth callbacks work reliably while maintaining cookie isolation; owns browser-local `sly_data` vault, deterministic JS PII & `140`-char egress firewall, staged diff confirmation (`@carebasket/runtime-bridge`), local `website_*` actions (`availability: "local"`), closed `allowed_peers` federation, and RFC 8785 Doctor Action Packet. |
| **Origin 2: CivicRx Commons** (*Owned CDN App + Same-Origin `/mcp` Proxy*) | `https://civicrx.<domain>` (and `/mcp` same-origin edge proxy) | `http://127.0.0.1:5174` (and `/mcp` dev proxy) | `civicrx_commons` (Front: `civicrx_advisor`) | Public generic equivalence & co-pay subsidy authority; declares self-origin inside `allowed_peers`, publishes non-overlapping `get_civicrx_page_facts` bridge (`callerOrigins: ["*"]`), and proxies `/mcp` (`civicrx_lookup_equivalence`, `civicrx_nadac_quote`, `civicrx_match_subsidies`) via `X-Edge-Proxy-Secret` to `services/api` so `assistance_navigator -> civicrx_commons -> /mcp` triggers **one** Consent Card per Cognizant `linking.md`. |
| **Origin 3: GreenLeaf Community Pharmacy** (*Owned CDN App*) | `https://greenleaf.<domain>` | `http://[::1]:5175` | `greenleaf_pharmacy` (Front: `greenleaf_pharmacist_desk`) | Reference local independent pharmacy storefront; publishes open stock/price read bridge (`callerOrigins: ["*"]`), CareBasket-restricted own-window write bridge (`bridge/write-window.js`, `confirmsInWindow: true`, `window.top === window`), and live SSE Pharmacist Pickup Board displaying masked `GL-****XX` holds. |
| **Peer 4: RxGuard Commons** (*External Community Peer*) | `https://ihnpop.github.io/rxguard-commons/rxguard_commons` | `https://ihnpop.github.io/rxguard-commons/rxguard_commons` | `rxguard_commons` (External Publisher) | Third-party community Agentic Web peer loaded dynamically into CareBasket's browser runtime (`callerOrigins: ["*"]`) under bounded `6,000 ms` fetch timeouts for drug-drug interactions, boxed warnings, and FDA recall audits. |
| **MERN Backend & Persistence** (*Owned Service + DB*) | `https://api.carebasket.<domain>` + `MongoDB Atlas (M0)` | `http://127.0.0.1:8787` + Local/Atlas MongoDB Replica Set | Service Origin (Zero Agent UI) | Node.js 22+ Express API hosting `/api/llm/v1/*` zero-key SSE proxy, `/mcp` JSON-RPC 2.0 backend, `/api/civicrx/*` drug/subsidy endpoints, `/api/pharmacy/*` sorted-RxCUI OCC transactional holds + SSE `/api/pharmacy/events`, backed by zero-PII MongoDB Atlas collections. |
| **External Federal Health APIs** (*External Gov Systems*) | `https://rxnav.nlm.nih.gov` & `https://api.fda.gov` | Same (`CORS: *` HTTPS) | Unmanaged U.S. Federal APIs | NIH National Library of Medicine RxNorm REST API (`RxCUI` & ingredient normalization) and U.S. FDA openFDA Drug NDC/Label/Enforcement endpoints, consumed with MongoDB 24h TTL caching and deterministic seeded fallback. |
| **External LLM Inference Providers** (*External AI Upstreams*) | Primary: `https://api.otari.ai/api/v1`; Backup: `https://openrouter.ai/api/v1` (or Gemini OpenAI-compat) | Same (Server-proxied default; Direct CORS in BYOK) | Unmanaged Inference Routers | Execute OpenAI-compatible streaming Chat Completions with function/tool calling; primary funded via publisher proxy (`publisher_funded: true`) with canonical-to-provider model alias translation; optional direct browser access in visitor `byok_router` mode. |

> [!IMPORTANT]
> **Why Local Development Assigns `localhost` to CareBasket and `127.0.0.1` / `[::1]` to Sibling Peers:** Cognizant's `runtime/byok.js` mirrors saved BYOK settings into a host-scoped cookie across ports on the same loopback hostname, AND OpenRouter's 1-click OAuth flow guarantees `localhost` callback URLs on any port (`providers.md`) while `127.0.0.1` callbacks remain unverified. Binding `CareBasket` to `http://localhost:5173`, `CivicRx Commons` to `http://127.0.0.1:5174`, and `GreenLeaf Community Pharmacy` to `http://[::1]:5175` guarantees both 3-host cookie isolation and reliable local OpenRouter OAuth verification.

### 2.3 System Context Diagram (C4 Level 1 & Federated Origin Boundaries)

```mermaid
flowchart TB
  subgraph Users["Human & Developer Actors"]
    Patient["Older Patient / Caregiver / Uninsured Worker (Browser Visitor)"]
    Pharmacist["GreenLeaf Pharmacist (Live SSE Board & Counter Pickup)"]
    PeerDev["Peer Agentic Website Developer / Hackathon Evaluator"]
  end

  subgraph BrowserBoundary["Visitor Web Browser Security Boundary (Tab-Scoped Execution)"]
    CBOrigin["Origin 1: CareBasket (localhost:5173 / CDN) — 2-Agent Neuro SAN + sly_data + Firewall + Diff Confirm"]
    CRXBridge["Origin 2: CivicRx Commons (127.0.0.1:5174 / CDN) — civicrx_commons + Same-Origin /mcp + Read Bridge (*)"]
    GLBridge["Origin 3: GreenLeaf Pharmacy ([::1]:5175 / CDN) — Read Bridge (*) + Top-Level write-window.js"]
    RXGPeer["External Origin 4: RxGuard Commons (ihnpop.github.io/rxguard-commons)"]
  end

  subgraph BackendBoundary["Zero-PII MERN Backend Boundary (Node.js 22 + Express + MongoDB Atlas M0)"]
    LLMProxy["Zero-Key SSE LLM Gateway (/api/llm/v1/chat/completions + Model Alias Map)"]
    CivicSvc["CivicRx REST & Streamable HTTP /mcp Handler"]
    PharmSvc["GreenLeaf Sorted-RxCUI OCC Stock, scrypt PIN, 3-Tier Sweep & SSE Service"]
    Mongo[("MongoDB Atlas M0 (drugs_nadac + allergyClassTags, assistance_programs, pharmacy_inventory, pickup_reservations, TTL caches)")]
  end

  subgraph ExternalSystems["External Unmanaged Systems"]
    Otari["Mozilla Otari API (Primary Tool-Calling LLM: alibaba/qwen3.8-flash)"]
    BackupLLM["OpenRouter (qwen/qwen3.8-flash) / Gemini Flash (Automatic Failover LLM)"]
    NIH["NIH NLM RxNorm REST API (rxnav.nlm.nih.gov)"]
    FDA["U.S. FDA openFDA REST API (api.fda.gov)"]
  end

  Patient -->|"Zero-Login HTTPS UI, Diff Confirm & Consent Cards"| CBOrigin
  Patient -->|"Direct 4-Digit PIN & Hold Confirm (window.top === window)"| GLBridge
  Pharmacist -->|"Live Masked SSE Stream & PIN/Token Pickup Verification"| PharmSvc
  PeerDev -->|"check_partner.mjs / Bridge (*) / /mcp"| CRXBridge
  PeerDev -->|"Stock Read Bridge (*)"| GLBridge

  CBOrigin -->|"1 Consent Card -> Manifest, Bridge & Same-Origin /mcp"| CRXBridge
  CBOrigin -->|"Consent Card + clientAttemptId -> write-window.js"| GLBridge
  CBOrigin -->|"Consent Card + 6s AbortController Timeout -> Bridge"| RXGPeer
  CBOrigin -->|"publisher_funded: true SSE Tool Calls"| LLMProxy

  CRXBridge -->|"Same-Origin /mcp & Public Drug/Subsidy Reads"| CivicSvc
  GLBridge -->|"Quotes, Idempotent OCC Holds & Recovery Lookup"| PharmSvc

  LLMProxy -->|"Primary Streaming Request"| Otari
  LLMProxy -->|"Failover + Model Alias Translation (< 4s)"| BackupLLM
  CivicSvc -->|"Indexed Queries & 24h TTL Cache"| Mongo
  CivicSvc -->|"Live RxCUI & NDC Enrichment (3.5s Timeout)"| NIH
  CivicSvc -->|"Live Label & Enforcement Lookup (3.5s Timeout)"| FDA
  PharmSvc -->|"Sorted-RxCUI ACID Tx, OCC & SSE epoch-seq"| Mongo
```

---

## 3. Structured System Requirements (`SYS-001` – `SYS-022`)

### 3.1 Federated Architecture & Cognizant MVP Profile 0.3 System Invariants

#### `SYS-001` — Four-Origin Federated Agentic Web Topology
The system SHALL deploy as three independent owned HTTPS origins (`CareBasket`, `CivicRx Commons`, and `GreenLeaf Community Pharmacy`) interoperable with external third-party HTTPS Agentic Web peer `RxGuard Commons` (`https://ihnpop.github.io/rxguard-commons/rxguard_commons`) and backed by a shared HTTPS MERN API origin (`services/api` + MongoDB Atlas). Local development SHALL bind simultaneously across three distinct cookie-isolated loopback hosts: `CareBasket` on `http://localhost:5173`, `CivicRx Commons` on `http://127.0.0.1:5174`, and `GreenLeaf Community Pharmacy` on `http://[::1]:5175`, with `services/api` on `http://127.0.0.1:8787`.

#### `SYS-002` — Cognizant MVP Profile 0.3 Public Artifact Publication
Each of the three owned agent origins SHALL publish at its public root:
1. `agent-manifest.json` (`deployment.mode: "static"`, `peer_policy.mode: "closed"`, explicit `allowed_peers`, `llm_router`, `networks[]`, `actions.bridge: "./bridge/action-bridge.html"`, `actions.agentTools[]`, `linking: { protocol, imports: [], exports }`, and `agent_mcp`);
2. A resolved, data-only Neuro SAN `<network>.network.json` compiled deterministically from `<network>.hocon` via `build_network.mjs` containing zero local file includes, zero environment variable substitutions, zero Python/coded `toolbox` or `web_fetch` server tools, zero `demo_mode` flags, `linking.imports: []` (zero symbolic link slots), exact full partner network URLs in `.hocon` `tools` + `link_labels`, and plain string delegation (`request` parameter) without AAOSA `Determine`/`Fulfill` overhead;
3. `links.json` (`version: 1`), `agent-mcp.json`, and the exact discovery files generated by `build_network.mjs` under `.well-known/`: `.well-known/<protocol_name>.json` and `.well-known/<protocol_name>-agent.json` (corresponding to `.well-known/nsdeploy.json` and `.well-known/nsdeploy-agent.json` for `<protocol_name>` = `nsdeploy` per `runtime/README.md`, matched by `/.well-known/nsdeploy*.json` in CDN header rules);
4. An unmodified copy of Cognizant's browser `runtime/` JavaScript modules; and
5. `bridge/action-bridge.html` and `bridge/agent-manifest.json` generated by `build_network.mjs`, paired with `bridge/bridge-actions.js` (and `bridge/write-window.js` on Origin 3) where cross-origin capabilities are shared.

#### `SYS-003` — Agent Instruction & Single-Call Character Budgets
Across every owned Neuro SAN `.hocon` network:
1. Each agent's fully expanded `instructions` string (after single-pass `commondefs.replacement_strings` substitution) SHALL measure strictly `< 5,000` UTF-16 characters;
2. Every single LLM invocation payload assembled by the browser runtime (expanded system instructions + runtime CRUSE/website tool guidance + serialized JSON Schemas for all tools visible to that agent) SHALL measure strictly `< 16,000` characters (`CALL_BUDGET`); and
3. `metadata.sample_queries` in `<network>.hocon` (4 to 6 standalone queries including one honest unsupported-capability refusal query) SHALL match `networks[0].sample_queries` in `agent-manifest.json` byte-for-byte.

#### `SYS-004` — Per-Turn Browser Runtime Execution Budgets, Cycle Prevention & 2nd-Hop Rules
The browser runtime SHALL enforce hard per-turn execution bounds for every visitor message or 1-click co-pilot turn:
- **Maximum Partner Network Calls:** `4` total cross-origin partner calls per turn, with at most `1` call to any single partner network URL;
- **Maximum Agent Invocations:** `24` total agent invocations per turn across caller and loaded peer networks;
- **Maximum Composition Depth:** `5` nested network hops (counting the caller origin as depth `1`);
- **Maximum Elapsed Turn Execution Time:** `90 seconds` wall-clock runtime budget, checked prior to starting each agent or partner call, **excluding** wall-clock time spent waiting for visitor input on Consent Cards or own-origin action confirmation windows;
- **Cycle & Denied-Origin Protection:** Immediate deterministic refusal (`Skipped ...` or visible tool error) on composition cycles, invalid manifests, exact-name mismatches, or origins absent from the active network's `allowed_peers`; and
- **2nd-Hop `callerOrigins` Alignment:** Because every browser-executed network runs inside the top-level visitor tab (`CareBasket`), any 2nd-hop partner read bridge validates `callerOrigins` against the top-page `CareBasket` origin (or `"*"` for public civic data).

#### `SYS-005` — Public Artifact CORS, `COOP`/`CORP`, Non-SPA `404` & Unframed Action Bridge HTTP Headers
Each owned origin's HTTP/CDN server SHALL enforce non-overlapping route header rules:
1. `Access-Control-Allow-Origin: *` and `Cross-Origin-Resource-Policy: cross-origin` (with zero credential requirements) on `GET` and `OPTIONS` responses for `/agent-manifest.json`, `/<network>.network.json`, `/links.json`, `/agent-mcp.json`, and `/.well-known/*.json` (covering `.well-known/nsdeploy.json` and `.well-known/nsdeploy-agent.json`), plus explicit non-SPA `404` responses (never falling back to `/index.html`) for missing machine/agent paths;
2. Zero `Access-Control-Allow-Origin: *` wildcard headers on mutating business endpoints;
3. Main HTML pages (`/`, `/index.html`) SHALL send `Cross-Origin-Opener-Policy: same-origin-allow-popups` (preserving `window.opener` for `GreenLeaf` popups); and
4. `/bridge/action-bridge.html` and `/bridge/*` SHALL send `Cross-Origin-Opener-Policy: unsafe-none`, `Cross-Origin-Resource-Policy: cross-origin`, zero `X-Frame-Options` headers, and an explicit replacement `Content-Security-Policy` header excluding `frame-ancestors` (never inheriting a `/*` wildcard `frame-ancestors 'none'` rule) so peer caller hidden iframes and `window.open()` popups operate cleanly, while `write-window.js` enforces top-level window execution (`window.top === window`) in script.

#### `SYS-006` — Sandboxed Web Worker, Multi-Entry Rollup Compilation, Vite-External Trusted Types & Valid CSP3
Each owned origin SHALL serve `/runtime/sandbox-worker.js` with the exact HTTP header:
`Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'`
Main application production HTML documents SHALL enforce valid W3C CSP Level 3 directives (omitting invalid IPv6 literals such as `http://[::1]:*`):
`default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https:; frame-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; require-trusted-types-for 'script'; trusted-types agentify-website`
*(Local Vite dev servers MAY expand `connect-src` and `frame-src` with scheme `http:` and Fast Refresh HMR isolation strictly for local 3-host loopback testing while preserving strict `https:` production CSP verbatim in `_headers`/`vercel.json`.)* Furthermore, Vite builds SHALL compile `site.ts`, `site-actions.ts`, and `bridge/*.ts` as multi-entry Rollup endpoints (`preserveEntrySignatures: "strict"`, `optimizeDeps.exclude` on `@carebasket/*`) emitting deterministic unhashed filenames alongside static `public/bridge/write-window.css` and `public/bridge/reserve-popup.html` while keeping `public/runtime/*` unmodified and dynamically imported via `originUrl/runtime/index.js` (`trusted-types.js` imported once without `?v=`).

#### `SYS-007` — CareBasket Two-Agent Architecture, Headless `Engine` Guards & Single-Card `CivicRx` Routing
Origin 1 (`CareBasket`) SHALL publish a two-agent network (`carebasket_desk`) executed headlessly via `Engine` (`runtime/engine.js`) with React 19 JSX UI rendering and deterministic non-throwing `@carebasket/runtime-bridge` policy guards:
1. **`carebasket_concierge` (Front Agent):** Owns visitor conversation, sanitized React-rendered CRUSE UI component proposals (`CruseFormSanitizer`), local `website_*` read/write/irreversible workspace actions, and compact `<= 140`-char cross-origin partner delegation to `GreenLeaf` (`rxcui x qty` strings) and `RxGuard`. Because Cognizant's stock `runtime/` executes `effect: "write"` without a dialog, `@carebasket/runtime-bridge` SHALL intercept agent-initiated `upsert_medication_basket` and `apply_savings_plan` mutations behind an explicit visitor-confirmed staged diff card (returning `{ ok: false, errorCode: "VISITOR_DECLINED_CHANGE" }` cleanly without throwing on decline) before mutating canonical state.
2. **`assistance_navigator` (Internal Specialist Agent):** Invoked via plain `request` string delegation by `carebasket_concierge` to resolve AB-rated generic equivalence, CMS NADAC unit prices, and anonymized FPL-bracket LIS/PAP eligibility via `CivicRx Commons` (`civicrx_commons`). Both `.hocon` instructions and `@carebasket/runtime-bridge` (`SpecialistWriteGuard`) SHALL block `assistance_navigator` from executing any `website_*` write/irreversible tool by returning `{ ok: false, errorCode: "SPECIALIST_WRITE_FORBIDDEN" }` (never throwing). Calling `civicrx_commons` (whose `allowed_peers` lists its own origin for its 3 same-origin `/mcp` tools plus non-overlapping `get_civicrx_page_facts`) SHALL present **one** Consent Card to the visitor.

---

### 3.2 Pluggable Inference, Privacy Boundaries & Transactional Safety

#### `SYS-008` — Publisher-Funded Zero-Key SSE LLM Gateway with Deferred Header Commit & Model-Translated Failover
The system SHALL configure `llm_router` in each owned site's `agent-manifest.json` with `publisher_funded: true`, `mock: false`, `base_url` pointing to the MERN backend's OpenAI-compatible SSE proxy (`https://<api-origin>/api/llm/v1`), and `byok_router` set to a distinct direct provider URL (`https://api.otari.ai/api/v1`). The backend SSE proxy SHALL restrict publisher-funded calls strictly to the owned networks' declared canonical model (`alibaba/qwen3.8-flash`), route primary tool-calling requests to **Mozilla Otari**, hold HTTP headers uncommitted until the first valid `choices[0].delta` JSON chunk arrives (ignoring SSE `: ...` keepalives), automatically fail over within `4,000 ms` to a configured backup tool-calling provider (`OpenRouter` -> `qwen/qwen3.8-flash` or `Gemini Flash` -> `gemini-2.5-flash`) if primary fails prior to header commit (returning clean `502` JSON / `429 text/plain` + CORS if both fail pre-commit), emit explicit `LLM_STREAM_INTERRUPTED` + `[DONE]` on mid-stream drops, and abort upstream `fetch()` immediately on `req.on("close")` client disconnects.

#### `SYS-009` — Router-Only Credential Disclosure & Peer Router Inheritance
When `CareBasket` (or any caller) loads a peer network (`CivicRx Commons`, `GreenLeaf Community Pharmacy`, or `RxGuard Commons`), the peer network SHALL execute locally inside the caller's browser tab using the caller's active default or BYOK LLM router. Peer origins SHALL NEVER receive the visitor's BYOK API key, SHALL NEVER receive `Authorization` headers, and SHALL NOT override the caller's active LLM router or execution limits. Conversely, `/api/llm/v1/chat/completions` SHALL deterministically reject (`400 Bad Request`) any incoming request carrying a client `Authorization` header.

#### `SYS-010` — Ephemeral Clipboard Redaction, `sly_data` Isolation & Pharmacology-Safe `<= 140`-Char Egress Firewall
1. **Ephemeral Prescription Note Intake:** Pasted clinical/discharge notes SHALL be PII-redacted strictly in transient browser memory (`<= 50 ms`), NEVER persisted as `raw_clinical_notes` in `sly_data`, `sessionStorage`, or `localStorage`, and NEVER forwarded to any LLM or peer; only visitor-confirmed allowlist catalog medication pills enter the basket.
2. **Browser-Local `sly_data` Vault:** Private household context (`household_income`, `household_size`, `insurance_tier`, `allergies`) SHALL remain strictly in browser-local `sly_data` (`allow_sly_data: []`), with `allergyClassTags` providing deterministic pharmacological class cross-reactivity warnings paired with pharmacist-verification disclaimers.
3. **Dual-Seam Key-Aware `<= 140`-Char Egress Firewall:** Deterministic JavaScript SHALL inspect every outbound partner network request and cross-origin MCP call **both** inside `engine.requestConsent` (*before* `Engine`'s internal `alwaysAllowed` shortcut triggers) **and** at the outbound execution transport seam (`@carebasket/runtime-bridge` wrapping `window.fetch` for `/mcp` & peer manifests and scoped hidden bridge `<iframe>` `postMessage` targets—zero global `MessageChannel` hooks—ensuring `"Always allow"` never bypasses `SEC-001`), using compact canonical wire templates supporting up to `6` drugs per federated AI turn (`<= 140` chars, returning `EGRESS_TOO_LONG`), JSON key-aware RxCUI context exemptions (`rxcui`, `rxcuis`, `fromRxcui`, `toGenericRxcui` and active basket RxCUIs), and token-boundary / PII-span matching avoiding false positives on drug dosages (`500mg`), `DR`/`ER`, or `St John's`. Furthermore, `website_get_workspace_state` SHALL return only `maskedCode` (`GL-****XX`) to LLMs while full `GL-XXXXXXXX` stays in browser Zustand memory for local `compile_doctor_subsidy_packet`.

#### `SYS-011` — CivicRx Hybrid Authoritative Data & Same-Origin Streamable HTTP `/mcp` Server
Origin 2 (`CivicRx Commons`) and the MERN backend SHALL serve grounded U.S. prescription data combining:
- Deterministic MongoDB-seeded **CMS NADAC** per-unit drug acquisition costs, **FDA Orange Book** AB-rated therapeutic equivalence groups, `allergyClassTags`, and versioned **Medicare Part D Extra Help (LIS)** & **Manufacturer PAP** eligibility rules; and
- Live enrichment against **NIH RxNorm** (`https://rxnav.nlm.nih.gov/REST/...`) and **openFDA** (`https://api.fda.gov/drug/...`) cached in MongoDB with a 24-hour TTL.
These capabilities SHALL be exposed symmetrically via `CivicRx Commons` UI, non-overlapping `get_civicrx_page_facts` bridge (`bridge/bridge-actions.js`, `callerOrigins: ["*"]`, `effect: "read"`), and a stateless CORS-enabled (`Access-Control-Allow-Origin: *`) Streamable HTTP JSON-RPC 2.0 `/mcp` endpoint (`civicrx_lookup_equivalence`, `civicrx_nadac_quote`, `civicrx_match_subsidies`) routed both via an authenticated `X-Edge-Proxy-Secret` edge proxy on `CivicRx Commons` (`https://civicrx.<domain>/mcp` / `http://127.0.0.1:5174/mcp` for single-Consent-Card peer execution with `CivicRx`'s own origin in `allowed_peers`) and directly on `services/api` for open MCP clients.

#### `SYS-012` — Cross-Origin Pharmacy Bridge Read & Top-Level Own-Origin Write Window Protocol
Origin 3 (`GreenLeaf Community Pharmacy`) SHALL expose two cross-origin bridge capabilities:
1. `check_stock_and_price`: `effect: "read"`, `availability: "bridge"`, `callerOrigins: ["*"]`, executed inside a hidden iframe without page DOM dependencies; and
2. `reserve_pickup_basket`: `effect: "irreversible"`, `availability: "bridge"`, `callerOrigins: ["<CareBasket Origin>"]` (exact origin allowlist, never `"*"`), `confirmsInWindow: true`, implemented via `bridge/write-window.js` with a 3-minute (`180,000 ms`) visitor completion window. Pre-validation failures return structured refusal reasons prior to rendering the form; `write-window.js` SHALL assert `window.top === window` to defeat clickjacking, accept non-PII `clientAttemptId` (UUID v4) from `CareBasket`, verify transparent pricing (`CMS NADAC unit cost * quantity + USD 4.00 flat dispensing fee per prescription line item`), collect the 4-digit pickup PIN and optional counter initials directly on GreenLeaf's own origin, and return only `{ ok: true, reservationCode, maskedCode, expiresAt, lockedTotalCents, reservationVersion, lineItems }` (where `reservationCode` is a 40-bit Crockford Base32 `GL-XXXXXXXX` token returned exclusively to `write-window.js` and `CareBasket`'s private receipt).

#### `SYS-013` — Fail-Closed Unknown-Outcome Write Semantics & Bridge-Injected `clientAttemptId` Recovery
In conformance with Cognizant MVP Profile 0.3 §3.1 and §5:
1. Any write/irreversible action or mutating HTTP call experiencing a timeout, window communication drop, or network disconnect **after** execution begins SHALL report `{ status: "unknown", clientAttemptId }` rather than `"failed"` or `"succeeded"`;
2. The browser runtime SHALL NEVER automatically retry an unknown-outcome write; and
3. `@carebasket/runtime-bridge` (Origin 1) SHALL locally mint/overwrite CSPRNG `crypto.randomUUID()` `clientAttemptId` (never trusting LLM-generated UUIDs or packing UUIDs into `<= 140`-char partner strings) immediately prior to launching `write-window.js` (Origin 3), and `write-window.js` SHALL pass it as `Idempotency-Key`, enabling **both** GreenLeaf's window and CareBasket's post-drop recovery button to poll `GET /api/pharmacy/reservations/by-idempotency/:clientAttemptId` (handling `202 pending: true` while `IN_FLIGHT` and `200` on completion/rollback) without risking duplicate inventory holds.

#### `SYS-014` — Sorted-RxCUI Transactional OCC, Fenced `15s`-Leased Idempotency & 3-Tier Inventory Expiry Sweep
Every multi-item pickup reservation, status mutation, and expiry sweep on `GreenLeaf Community Pharmacy` SHALL execute inside an explicit MongoDB multi-document ACID transaction (`MongoSessionTransactionManager.withTransaction`, driving explicit `startTransaction`/`commitTransaction`/`abortTransaction` with `maxConflictRetries = 2` within `3,000 ms`, banning `session.withTransaction()`) under a single active `services/api` MVP instance (`replicas: 1`):
1. Reject duplicate `rxcui` entries and acquire inventory locks in ascending lexicographical `rxcui` order to prevent multi-item WiredTiger AB/BA deadlocks;
2. Enforce OCC via integer `version` predicates (`expectedVersion` / `If-Match`) and exact quoted NADAC price verification, mapping exhausted `WriteConflict` (`code 112`) errors via `TransactionConflictExhaustedError` -> HTTP `409 OCC_VERSION_CONFLICT` with fresh post-abort `currentResource` stock;
3. Deduplicate requests via an atomic `15,000 ms`-leased `IN_FLIGHT` -> `COMPLETED` idempotency state machine fenced by a CSPRNG `leaseToken` (`leaseExpiresAt`) and resource-scoped `requestHash` (`method + canonicalPath + ifMatch + body`), executing `COMPLETED` atomically **inside `MongoSessionTransactionManager.withTransaction`** and releasing `{ scopedKey, state: "IN_FLIGHT", leaseToken }` on all post-lease `4xx`/`5xx` failures; and
4. Restore expired hold units (`24h` hold TTL) automatically via a CAS transactional sweep executing at startup, every `60 seconds`, and lazily on read/patch (`purgeAt = expiresAt + 72 hours`), broadcasting SSE events strictly post-commit (including `reservation.updated` / `inventory.updated` on expiry sweeps).

#### `SYS-015` — Real-Time Hardened Masked Pharmacist Pickup Board Synchronization via SSE (`streamEpoch-seq`)
The MERN backend SHALL broadcast committed holds, status transitions (`RESERVED`, `READY_FOR_PICKUP`, `COMPLETED`, `CANCELLED`, `EXPIRED`), and inventory `version` updates over `GET /api/pharmacy/events`:
1. Public SSE frames and reservation lists SHALL expose **only** `boardEntryId` (UUID v4) and masked display label `maskedCode` (`GL-****XX`), never full `GL-XXXXXXXX` claim codes;
2. Every non-heartbeat SSE frame SHALL emit `id: <streamEpoch>-<monotonicSeq>`, immediately pushing a fresh `event: snapshot` whenever a reconnecting client's `Last-Event-ID` mismatches `streamEpoch` or references an evicted sequence, and clients SHALL re-fetch on `reservationVersion` gaps;
3. SSE streams SHALL emit `X-Accel-Buffering: no`, `Cache-Control: no-cache, no-transform`, bypass HTTP compression, set `req.setTimeout(0)` (avoiding Node's `300s` idle cutoffs), emit `15s` heartbeats, cap sockets (`5` per IP HMAC, `200` global), and drop slow sockets (`res.writableLength > 65_536`); and
4. SSE propagation SHALL satisfy server commit-to-SSE-socket-flush p95 `<= 150 ms`, local/CI dual-browser E2E commit-to-DOM-render `< 500 ms`, and nominal WAN commit-to-DOM-render `<= 1,000 ms` (`1,500 ms` degraded ceiling).

---

### 3.3 Hardware, Browser, Network, Performance, Capacity & Operational Constraints

#### `SYS-016` — Degraded-Mode Resilience, Scoped Browser Fetch Timeouts & Offline-AI Fallback
The system SHALL remain functional under partial external outages:
1. If **NIH RxNorm** or **openFDA** times out (`> 3,500 ms`) or returns HTTP `429`/`5xx`, `CivicRx` SHALL immediately serve normalized records from MongoDB `rx_lookup_cache` or seeded `drugs_nadac` benchmarks tagged with `sourceMode: "SEEDED_FALLBACK"` and effective timestamp;
2. If **Mozilla Otari** fails, the SSE LLM proxy SHALL fail over automatically via model alias translation to the backup provider; if **all** LLM providers are unreachable or daily publisher quota is exhausted, the Guided Visual Workspace on `CareBasket` SHALL continue performing deterministic drug search, AB-generic matching, NADAC savings math, local FPL subsidy matching, and printable summary export while offering BYOK connection; and
3. Without altering `public/runtime/*`, `@carebasket/runtime-bridge` SHALL apply a scoped `6,000 ms` `AbortController` timeout on cross-origin peer HTTP `fetch()` requests (explicitly excluding `/api/llm/*` SSE streams and 3-minute `write-window.js` interactions; hidden bridge iframes rely on Cognizant's `10,000 ms` timeout) alongside a prominent *"Cancel Waiting Turn"* UI control, failing closed with a pharmacist-review warning if `RxGuard Commons` stalls or is unreachable.

#### `SYS-017` — Hardware, Evergreen Browser, Responsive Card Reflow & Synchronous Mobile Popups
All three frontend origins SHALL execute purely in standard client browsers without plugins on consumer hardware (`>= 2 GB` RAM smartphones, tablets, and desktops):
- **Supported Browsers:** Chrome / Edge (Chromium, latest 2 major versions), Firefox (latest 2 major versions), and Safari / iOS WebKit (latest 2 major versions) supporting ES2022 modules, Web Workers, `fetch` ReadableStream SSE, `postMessage`, and Web Crypto `crypto.subtle`;
- **Responsive Card Reflow & Print:** Fluid layouts from `375px` mobile portrait (`375x667`) through `768px` tablet (`768x1024`) to `1440px+` desktop (`1440x900`) automatically reflowing multi-column medication comparison and CRUSE `table` grids into stacked vertical cards below `768px` or when Large-Type / `>= 150%` zoom is active (zero horizontal overflow even at `375px` with `40px` zoomed text), plus `@media print` Letter/A4 pagination and RFC 8785 (JCS) canonical SHA-256 preimage verification; and
- **iOS WebKit Popup Reliability:** Launching `write-window.js` SHALL invoke `window.open()` synchronously on the visitor's direct click of the *"Open GreenLeaf Window"* button (zero preceding `await`) with an explicit inline fallback retry action if blocked.

#### `SYS-018` — Inclusive Accessibility & Adaptive Readability System Invariant
All three web origins SHALL conform to **WCAG 2.2 Level AA**, supporting full keyboard navigation, deterministic focus restoration on Consent Cards and modal windows, `aria-live` state announcements, `prefers-reduced-motion: reduce` motion suppression, and `CareBasket`'s 1-click *Large-Type (`>= 20px` body, `>= 48x48 CSS px` targets) & Plain-English Mode*.

#### `SYS-019` — System Latency & Throughput Performance Targets
Under nominal operating conditions (up to `50` concurrent active visitors across the ecosystem), the system SHALL satisfy these explicitly bounded latency percentiles:

| System Operation / Path | Measurement Boundary | p50 Target | p95 Target | Hard Timeout / Ceiling |
|---|---|---|---|---|
| **CDN Static App & Public Agent Artifacts (`agent-manifest.json`, `.network.json`, `bridge/`)** | Edge CDN TTFB from HTTPS request receipt to first byte | `<= 80 ms` | `<= 250 ms` | `2,000 ms` (`0 ms` cold start) |
| **Client-Side Note PII Redaction & Egress Firewall Inspection** | Synchronous JS execution inside browser tab | `<= 8 ms` | `<= 25 ms` | `50 ms` synchronous local |
| **CivicRx Indexed Drug / Equivalence / Subsidy Read (REST & `/mcp`, warm/seeded)** | Express request ingress to JSON/JSON-RPC response flush | `<= 120 ms` | `<= 400 ms` | `2,000 ms` |
| **CivicRx Cold Federal Enrichment Read (NIH RxNorm / openFDA miss)** | Express ingress including external HTTPS fetch to response | `<= 650 ms` | `<= 1,800 ms` | `3,500 ms` (then seeded fallback) |
| **GreenLeaf ACID Multi-Item OCC Pickup Reservation (`POST /api/pharmacy/reservations`)** | Express ingress through MongoDB `withTransaction` commit to `201` flush | `<= 180 ms` | `<= 600 ms` | `3,000 ms` |
| **Pharmacist SSE Board Commit-to-Socket-Flush / Local & WAN Render** | Server commit to SSE flush (`<= 150 ms` p95); local/CI DOM render (`< 500 ms`); nominal WAN DOM render (`<= 1,000 ms`) | `<= 150 ms` (flush) | `<= 500 ms` (local/CI) / `<= 1,000 ms` (WAN) | `1,500 ms` degraded ceiling |
| **Zero-Key SSE LLM Gateway Time-To-First-Token (TTFT, primary Otari)** | Gateway POST receipt to first upstream `chat.completion.chunk` SSE frame | `<= 900 ms` | `<= 2,200 ms` | `4,000 ms` failover trigger |

#### `SYS-020` — Availability SLOs, RTO/RPO, Zero-PII Storage Ceiling & Free-Tier Cost Budget
1. **Availability SLOs & Recovery Objectives:** Static frontend and public agent artifact origins hosted on global HTTPS CDN SHALL achieve `>= 99.9%` monthly availability (`0 ms` cold start for `check_partner.mjs` and peer callers); the MERN API gateway SHALL achieve `>= 99.5%` monthly availability, with `RTO <= 15 minutes` via immutable release rollback and `RPO = 0` for idempotent version-controlled catalog data / transient 24h holds.
2. **MongoDB Atlas M0 Capacity Budget:** Total persisted MongoDB footprint across all 7 collections and indexes SHALL remain `< 150 MB` (`< 30%` of the `512 MB` MongoDB Atlas M0 free-tier storage limit) with zero patient PII/PHI documents.
3. **Publisher Inference Cost Ceiling:** The zero-key SSE LLM gateway SHALL enforce `TRUST_PROXY_HOPS`-verified (`1` hop direct; `EDGE_PROXY_SECRET`-verified `X-Forwarded-Client-Ip` on `/mcp` edge rewrites) per-IP rate quotas (`20 req/min`, `150 req/day`, `<= 60,000` estimated tokens/IP/day), `messages.length <= 32`, `max_tokens <= 1,200`, strict single canonical model enforcement, and a MongoDB-persisted (`rate_limit_buckets`) hard daily publisher spend/token cap (default `` `<= $5.00/day` `` equivalent token ceiling), failing closed to HTTP `429` (`text/plain` + CORS) with clear instructions to switch to optional `byok_router`.

#### `SYS-021` — Transport Security, Scoped Lockouts, Operator Token Boundary & Zero-PII Observability
All production endpoints SHALL enforce HTTPS/TLS 1.2+ with HSTS, Helmet security headers (explicitly disabling `COOP`/`CSP`/`X-Frame-Options` defaults on API JSON/SSE routes and setting `CORP: cross-origin`), strict Zod trust-boundary validation, `scrypt` hashing behind a max-`4` concurrency semaphore for 4-digit pickup PINs with non-rolled-back 5-attempt 15-minute lockouts scoped strictly per `(reservationCode, callerIpHmac)` (plus a 20-attempt global ceiling), non-destructive `RESERVED -> READY_FOR_PICKUP` staging (`stagedBy` tagged) paired with full-code+PIN or server-only `X-Pharmacist-Token` (`DEMO_PHARMACIST_TOKEN`, never shipped in Vite client bundles) for `COMPLETED`/`CANCELLED`/unlock actions, rotating salted HMAC IP hashes for rate limiting, correlation-ID structured JSON logging with zero PII/prompt/credential retention, and `/api/health/live` + `/api/health/ready` operational probes.

#### `SYS-022` — Consumer-Clean Production Surface & Automated Spec §6 Conformance Suite
Production UI builds across all three origins SHALL contain zero developer/debug drawers, zero mock flags, and zero `ui-harness/` code, while repository CI / `node --test` suites deterministically verify `build_network.mjs --check`, `check_partner.mjs`, `GreenLeaf` bridge-only `testActionsMatchManifest`, all 7 Cognizant MVP Profile 0.3 §6 Interoperability Checks, egress firewall guarantees, and sorted-RxCUI ACID OCC conflict handling.

---

## 4. Upstream Traceability Matrix (`URS-###` -> `SYS-###`)

| User Requirement ID | User Requirement Title | Satisfying System Requirement IDs |
|---|---|---|
| `URS-001` | Zero-Login, Zero-API-Key Instant Entry | `SYS-001`, `SYS-008`, `SYS-019`, `SYS-020` |
| `URS-002` | 1-Click Guided Care Packs & Medication Pill Autocomplete | `SYS-011`, `SYS-017`, `SYS-019` |
| `URS-003` | Ephemeral Client-Side PII-Redacting Prescription Note Paste | `SYS-010`, `SYS-019` |
| `URS-004` | Visual Browser-Local Private Household Sliders & Class Allergy Chips (`sly_data` Vault) | `SYS-010`, `SYS-020` |
| `URS-005` | Instant Deterministic Visual Price, Equivalence & Class-Allergy Comparison (Pre-AI Usable) | `SYS-011`, `SYS-016`, `SYS-019` |
| `URS-006` | 1-Click Large-Type & Plain-English Caregiver Accessibility Mode | `SYS-017`, `SYS-018` |
| `URS-007` | 1-Click "Find My Lowest-Cost Safe Plan" Co-Pilot, User-Confirmed Writes & CRUSE Cards | `SYS-002`, `SYS-003`, `SYS-004`, `SYS-007`, `SYS-008` |
| `URS-008` | Plain-English Cross-Origin Consent Cards with Complete `<= 140`-Char Request Visibility | `SYS-004`, `SYS-007`, `SYS-010`, `SYS-018` |
| `URS-009` | Graceful Continuation When a Visitor Declines a Partner Site or Peer Stalls | `SYS-004`, `SYS-007`, `SYS-016` |
| `URS-010` | Authoritative Generic Equivalence & CMS NADAC Price Transparency | `SYS-002`, `SYS-005`, `SYS-011`, `SYS-016` |
| `URS-011` | Anonymized Co-Pay Assistance & Medicare Extra Help (LIS / PAP) Matching | `SYS-007`, `SYS-010`, `SYS-011` |
| `URS-012` | Clinical Drug-Drug Interaction & FDA Recall Safety Screening | `SYS-001`, `SYS-004`, `SYS-007`, `SYS-009`, `SYS-016` |
| `URS-013` | Transparent Local Independent Pharmacy Stock & Out-the-Door Pricing | `SYS-001`, `SYS-005`, `SYS-012`, `SYS-014` |
| `URS-014` | Zero-Model-PII Cross-Origin Pharmacy Pickup Hold (`write-window.js`, 4-Digit PIN & Unknown-Outcome Check) | `SYS-012`, `SYS-013`, `SYS-014`, `SYS-017`, `SYS-021` |
| `URS-015` | Printable & Phone-Ready Doctor Generic-Switch & Subsidy Action Packet with Verifiable SHA-256 Receipt | `SYS-007`, `SYS-010`, `SYS-017`, `SYS-018` |
| `URS-016` | Live DoS-Resilient Pharmacist SSE Pickup Board & PIN-Verified Ready Workflow | `SYS-014`, `SYS-015`, `SYS-019`, `SYS-021` |
| `URS-017` | Discreet Bring-Your-Own-AI (`byok_router`) Control for Privacy & Power Users | `SYS-001`, `SYS-006`, `SYS-008`, `SYS-009`, `SYS-021` |
| `URS-018` | Consumer-Clean Interface & Open Peer Developer Interoperability | `SYS-002`, `SYS-003`, `SYS-005`, `SYS-006`, `SYS-020`, `SYS-022` |
