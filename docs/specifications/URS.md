# User Requirements Specification (URS) — CareBasket Federated Prescription Savings Ecosystem

## 1. Document Control & Normative Metadata

| Field | Value |
|---|---|
| **Document ID** | `CB-SPEC-URS-001` |
| **Standard Alignment** | ISO/IEC/IEEE 29148:2018 (Stakeholder & User Requirements Specification) |
| **Interoperability Profile** | Cognizant Worldwide Agentic Web MVP Profile 0.3 (`worldwide-agentic-web-mvp-0.3`, 18 Nov 2026) |
| **Version** | `1.0.0` (Reconciled Canonical Baseline) |
| **Status** | Stage 1 Reconciled (`PROPOSITION -> OPPOSITION -> FINALIZER`) |
| **Companion Specifications** | [SYSRS.md](./SYSRS.md) (`CB-SPEC-SYSRS-001`), [SRS.md](./SRS.md) (`CB-SPEC-SRS-001`), [DEBATE_LEDGER.md](../reviews/DEBATE_LEDGER.md) |
| **System Under Specification** | CareBasket Federated Open Agentic Web Ecosystem (`CareBasket`, `CivicRx Commons`, `GreenLeaf Community Pharmacy`, and external peer `RxGuard Commons`) |
| **Clinical & Financial Safety Boundary** | Decision-support & public price/subsidy transparency desk; not an Electronic Health Record (EHR), not a HIPAA Covered Entity portal, not a clinical prescriber, and not a payment processor |

---

## 2. Purpose, Problem Statement & Scope

### 2.1 Problem Statement
Patients managing chronic illnesses and family caregivers coordinating multi-drug regimens face three compounding barriers on today's web:
1. **Fragmented Pricing & Missed Generic/Subsidy Relief:** Brand-name retail cash quotes frequently exceed `$300` to `$900` per month even when FDA Orange Book AB-rated bio-equivalent generics cost under `$15` under CMS National Average Drug Acquisition Cost (NADAC) benchmarks, or when Medicare Extra Help (Low-Income Subsidy, LIS) and Manufacturer Patient Assistance Programs (PAPs) cover the medication. Discovering and cross-referencing generic equivalence, clinical interaction safety, subsidy rules, and independent pharmacy stock currently requires navigating five or more disconnected websites.
2. **Surveillance Middlemen & Privacy Leakage:** Mainstream prescription coupon portals monetize sensitive health histories by requiring account sign-ups, phone numbers, tracking cookies, and ad pixels before revealing out-the-door prices, leaking chronic disease profiles to data brokers.
3. **Technical Barriers in Early Agentic Websites:** Early browser-based agentic web prototypes routinely ask everyday visitors to understand Large Language Model (LLM) routers, create developer accounts, and paste API keys before the interface functions—excluding older adults, busy caregivers, and non-technical workers who need multi-site agentic assistance most.

### 2.2 System Purpose & Scope
The **CareBasket Federated Prescription Savings Ecosystem** delivers a **zero-login, zero-API-key, privacy-preserving multi-origin prescription savings co-pilot** built on the existing web using Cognizant's browser-executed Neuro SAN architecture and a zero-PII MERN backend:

1. **Origin 1 — `CareBasket` (*Patient & Caregiver Prescription Savings Desk*):** A guided visual workspace and 2-agent browser network (`carebasket_desk`: `carebasket_concierge` + `assistance_navigator`) where visitors assemble medication baskets via 1-click Care Packs, pill autocomplete, or ephemeral locally PII-redacted prescription note paste; set private household parameters in a browser-local `sly_data` vault; run 1-click multi-origin savings plans; explicitly confirm any agent-proposed basket or plan changes via staged diff cards; review plain-English Consent Cards guarded by a deterministic 140-character PII egress firewall; and generate a printable/phone-ready **Doctor Generic-Switch & Subsidy Action Packet** sealed with an RFC 8785 canonical JSON SHA-256 privacy receipt.
2. **Origin 2 — `CivicRx Commons` (*Public Generic Equivalence & Co-Pay Subsidy Authority*):** An open civic data peer exposing FDA Orange Book AB-rated generic equivalence, CMS NADAC acquisition benchmarks, live NIH RxNorm / openFDA drug normalization, and Medicare LIS / Manufacturer PAP eligibility rules to both human visitors and any peer agentic website (`callerOrigins: ["*"]` read bridge + same-origin routed public CORS `/mcp` endpoint).
3. **Origin 3 — `GreenLeaf Community Pharmacy` (*Independent Local Pharmacy Storefront*):** A clearly labeled reference independent community pharmacy publishing transparent cost-plus pricing (`CMS NADAC unit cost * quantity + $4.00 flat dispensing fee per prescription line item`), live MongoDB inventory with Optimistic Concurrency Control (OCC), cross-origin own-window pickup holds (`write-window.js` + 4-digit pickup PIN with zero PII traversing any AI model, returning a private 40-bit `GL-XXXXXXXX` claim code and unknown-outcome recovery handle), and a live Server-Sent Events (SSE) **Pharmacist Pickup Board** displaying masked hold identifiers (`GL-****XX`).
4. **External Community Peer — `RxGuard Commons` (`https://ihnpop.github.io/rxguard-commons/rxguard_commons`):** A live third-party Agentic Web peer dynamically composed in the caller's browser to check clinical drug-drug interactions, boxed warnings, and active FDA recalls.

### 2.3 Explicit Exclusions (Out of Scope)
To maintain clinical safety, regulatory clarity, and consumer honesty, the ecosystem explicitly does **not**:
- Diagnose medical conditions, alter physician prescriptions without prescriber sign-off, or dispense controlled substances;
- Collect, transmit, or persist Protected Health Information (PHI), patient names, email addresses, phone numbers, Social Security Numbers, street addresses, raw clinical notes, or credit card / payment details;
- Require patient login accounts, tracking cookies, or mandatory visitor-supplied LLM API keys;
- Process online financial payments or insurance claim adjudication (GreenLeaf reservations hold shelf inventory for in-store payment and pharmacist verification upon presentation of a valid prescription).

---

## 3. Definitions, Acronyms & Abbreviations

| Term | Definition |
|---|---|
| **AB-Rated Generic** | An FDA Orange Book therapeutic equivalence designation indicating a generic drug product is pharmaceutically equivalent and bio-equivalent to its Reference Listed Drug (RLD) brand counterpart. |
| **Allergy Class Tag** | Normalized pharmacological cross-reactivity identifier (`penicillin`, `cephalosporin`, `sulfa`, `nsaid`, `statin`, `ace_inhibitor`, etc.) stored on catalog drugs so class allergies (e.g., Penicillin -> Amoxicillin) trigger deterministic local warnings. |
| **BYOK (`byok_router`)** | Bring Your Own Key mode under Cognizant MVP Profile 0.3 Tenet 3, enabling a visitor to supply their own LLM router URL, model identifier, and credential stored strictly in origin-scoped browser storage. |
| **CMS NADAC** | Centers for Medicare & Medicaid Services National Average Drug Acquisition Cost—the authoritative U.S. public benchmark measuring retail community pharmacy invoice acquisition cost per unit. |
| **Consent Card** | An interactive browser-runtime approval prompt presented before any third-party origin contact, identifying the partner label, destination host origin, and complete outbound request text (`<= 140` characters). |
| **CRUSE** | Context-Reactive User Experience generative UI components (`choice`, `report`, `table`, `form`) proposed by the front agent and sanitized/rendered by the browser runtime bridge. |
| **FPL Bracket** | Coarse Federal Poverty Level tier (`FPL_UNDER_135`, `FPL_135_150`, `FPL_150_250`, `FPL_250_400`, `FPL_OVER_400`) computed locally in the browser from household income and household size so exact dollar income never leaves the visitor's device. |
| **LIS** | Medicare Part D Extra Help (Low-Income Subsidy), a federal program reducing prescription co-pays for qualifying beneficiaries. |
| **Masked Board Code** | Public pickup board label (`GL-****XX` + opaque `boardEntryId`) displayed on GreenLeaf's open SSE Pickup Board so onlookers cannot harvest full `GL-XXXXXXXX` claim codes to brute-force or lock out legitimate patients' PINs. |
| **MCP** | Model Context Protocol (JSON-RPC 2.0 over Streamable HTTP) providing typed, grounded data/tool access to agent networks. |
| **PAP** | Manufacturer or foundation Patient Assistance Program providing free or reduced-cost medications to qualifying uninsured or underinsured individuals. |
| **RFC 8785 (JCS)** | JSON Canonicalization Scheme providing deterministic UTF-8 serialization so any auditor can independently recompute and verify the Doctor Action Packet's SHA-256 privacy receipt digest. |
| **RxCUI** | RxNorm Concept Unique Identifier assigned by the U.S. National Library of Medicine (NIH) to normalize clinical drug names, active ingredients, strengths, and dose forms. |
| **`sly_data`** | Browser-local private context container defined in Cognizant MVP Profile 0.3 §1.2 and §5 that remains outside model chat transcripts and is deny-by-default across agent-site boundaries. |
| **`write-window.js`** | Cross-origin own-window confirmation transport (`confirmsInWindow: true`) allowing a visitor to complete an irreversible reservation directly in a top-level popup on the partner pharmacy's origin without passing personal details or PINs through any agent or LLM. |

---

## 4. Stakeholder & User Personas

### 4.1 Persona P1 — Arthur (Age 72, Retired Machinist Managing Chronic Care; Non-Tech-Savvy Older Patient)
- **Context & Goals:** Takes four daily medications for Type 2 Diabetes and hypertension on a fixed Medicare income. Struggles with small fonts, dense pharmacy insurance terminology ("tier 3 formulary non-preferred", "bio-equivalence"), and cluttered chat widgets. Wants to lower his `$280/month` pharmacy bill without creating accounts or typing long prompts.
- **Pain Points & Constraints:** Cannot configure API keys or understand what an "LLM router" is; wears bifocals and experiences hand tremor on small mobile tap targets; distrusts websites asking for his Social Security Number, phone number, or email address; gets confused if multiple repetitive popups ask permission for the same data lookup.
- **Key Needs:** Zero-setup entry (`URS-001`), 1-click *Type 2 Diabetes* / *Senior Refill* Care Packs (`URS-002`), 1-click *Large-Type & Plain-English Mode* with responsive stacked cards (`URS-006`), deterministic visual price cards (`URS-005`), single clean Consent Card per external site (`URS-008`), explicit confirmation before an AI modifies his basket (`URS-007`), and a large-print Doctor Generic-Switch Packet he can hand directly to his physician (`URS-015`).

### 4.2 Persona P2 — Maya (Age 41, Working Parent & Family Caregiver for Aging Mother)
- **Context & Goals:** Coordinates hospital discharge prescriptions and monthly refills for her 76-year-old mother during a 15-minute lunch break on an iPhone (`375px` viewport, iOS Safari). Copies discharge medication notes from a patient portal message and needs to verify drug interaction and class-allergy safety, generic alternatives, and local same-day pharmacy stock.
- **Pain Points & Constraints:** Copied clinic notes contain her mother's full name, date of birth, MRN, and clinic phone number—Maya refuses to paste raw notes into cloud AI chatbots or have raw notes persisted in browser storage. Needs fast mobile card reflow, iOS-Safari-compatible popup launch, and an immediate pharmacy hold she can pick up after work.
- **Key Needs:** Ephemeral client-side PII-redacting prescription note paste with allowlist-only medication pill extraction (`URS-003`), browser-locked `sly_data` household sliders and pharmacological class allergy chips (`URS-004`), 1-click *"Find My Lowest-Cost Safe Plan"* co-pilot (`URS-007`), `RxGuard Commons` interaction screening (`URS-012`), and anonymous `GreenLeaf` pickup reservation with a 4-digit PIN and unknown-outcome status check (`URS-014`).

### 4.3 Persona P3 — Mateo (Age 29, Uninsured Gig-Economy Delivery Worker with Asthma)
- **Context & Goals:** Pays 100% out-of-pocket cash for maintenance and rescue inhalers plus allergy medication. Needs transparent out-the-door cash prices (not bait-and-switch coupon estimates) and wants to know if he qualifies for Manufacturer Patient Assistance Programs (PAPs) without putting his exact income into a commercial database.
- **Pain Points & Constraints:** Anxious about financial surveillance; frequently switches between cellular connections with variable latency or intermittent packet drops during checkout.
- **Key Needs:** Local FPL-bracket anonymization (`URS-004`, `URS-011`), transparent `GreenLeaf` NADAC + `$4.00` per-item dispensing-fee shelf quotes (`URS-013`), plain-English Consent Cards showing exact outbound text (`URS-008`), graceful fallback if he declines contacting any external site (`URS-009`), and zero-duplicate `"Check Hold Status"` recovery if cellular connectivity drops mid-reservation (`URS-014`).

### 4.4 Persona P4 — Dr. Priya Nair, PharmD (Independent Pharmacist at GreenLeaf Community Pharmacy)
- **Context & Goals:** Operates a transparent independent community pharmacy competing fairly against opaque PBM markups. Wants patients to see real shelf inventory and fair NADAC-based cash prices, and wants incoming reservation holds to appear live on her counter screen without exposing patient PHI over web chat or allowing online trolls watching the public board to lock out real customers' pickup PINs.
- **Pain Points & Constraints:** Cannot honor stale quotes if the last unit of a strength was just reserved by another customer; needs simple PIN verification (using the customer's full `GL-XXXXXXXX` receipt code + 4-digit PIN) or pharmacist operator token verification at the counter when a patient arrives with their paper/electronic prescription.
- **Key Needs:** Accurate live stock & OCC versioned holds with automatic expiry stock release (`URS-013`, `URS-014`) and a DoS-resilient real-time SSE Pharmacist Pickup Board displaying masked hold codes (`GL-****XX`) with shelf-staging and PIN/operator-verified completion (`URS-016`).

### 4.5 Persona P5 — Elena (Independent Peer Agentic Website Developer)
- **Context & Goals:** Building a community elder-care resource website conforming to Cognizant MVP Profile 0.3. Wants her browser agent network to query `CivicRx Commons` for public generic drug prices/subsidies and check `GreenLeaf Community Pharmacy` stock without custom bilateral backend integrations.
- **Pain Points & Constraints:** Needs strict CORS `*` headers on public manifests/networks/`.well-known/nsdeploy*.json`, clean `bridge/action-bridge.html` framing, documented JSON Schemas on `bridge-actions.js` and `/mcp`, and fast static CDN responses so `check_partner.mjs` never times out.
- **Key Needs:** Standards-compliant public manifests, bridges, and `/mcp` tools (`URS-010`, `URS-013`, `URS-018`).

### 4.6 Persona P6 — Cognizant Open Agentic Web Challenge Evaluator / Judge
- **Context & Goals:** Evaluates whether the ecosystem solves a meaningful real-world problem for non-technical users while demonstrating genuine multi-origin agentic composition, Tenet 1–3 portability, BYOK credential isolation, `sly_data` privacy, user-owned writes, and all 7 Spec §6 Interoperability Checks.
- **Pain Points & Constraints:** Dislikes toy single-origin demos disguised as multi-agent apps, hardcoded `demo_mode` hallucinations, silent unconfirmed page writes, developer clutter polluting consumer screens, or broken setup flows requiring obscure keys.
- **Key Needs:** Instant zero-key live evaluation (`URS-001`), optional 1-click BYOK verification including `localhost` OpenRouter OAuth (`URS-017`), split-screen live cross-origin pharmacy hold -> SSE board proof (`URS-014`, `URS-016`), independently verifiable RFC 8785 SHA-256 privacy receipt (`URS-015`), and deterministic `node --test` Spec §6 conformance proof (`URS-018`).

---

## 5. Operational Environment & Non-Tech-Savvy Accessibility Philosophy

### 5.1 Zero-Friction Consumer Operational Environment
1. **Zero Login & Zero Tracking:** Visitors access all three web applications via standard desktop or mobile web browsers (`375px` smartphones, `768px` tablets, `1440px+` laptops/desktops) over HTTPS without registration, passwords, email verification, or cookie consent walls.
2. **Zero API-Key Configuration (`publisher_funded: true`):** Every visitor session works out of the box using publisher-funded streaming tool-calling inference with automatic provider and model-alias failover. Technical terminology ("Neuro SAN", "HOCON", "MCP", "sly_data", "Otari", "token budget") never appears in default consumer copy.
3. **Pre-AI Deterministic Responsiveness:** The Guided Visual Workspace is a first-class interactive healthcare tool, not an empty chat box. Adding medications or moving household sliders immediately computes and displays deterministic generic matches, NADAC benchmarks, pharmacological class allergy flags, and local subsidy brackets before a single AI call runs.

### 5.2 Accessibility & Cognitive Clarity Mandate
1. **WCAG 2.2 Level AA Baseline:** Minimum `4.5:1` contrast ratio for normal text (`7:1` in Large-Type mode), `3:1` for interactive controls and focus indicators, `>= 44x44 CSS px` interactive hit areas (`>= 48x48 CSS px` in Large-Type mode), complete keyboard operability (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`), semantic landmarks, and screen-reader `aria-live="polite"` announcements for dynamic plan updates, pending basket-change cards, and Consent Cards.
2. **1-Click Large-Type & Plain-English Mode with Card Reflow:** A prominent top-bar toggle increases base body font size to `20px` with generous line-height (`1.6`), automatically reflows multi-column medication tables into readable vertical stacked cards on viewports `< 768px` or `>= 150%` zoom (preventing horizontal overflow even at `375px` width with `40px` effective zoomed text), and replaces clinical/regulatory terms with everyday plain-English phrasing (for example, translating *"FDA Orange Book AB-Rated Therapeutic Equivalent"* into *"FDA-verified identical active medicine that works the same way in the body"*).
3. **Motion Safety (`prefers-reduced-motion`):** All workspace transitions, progress indicators, and live SSE board highlights automatically disable non-essential motion and use instant opacity swaps when the operating system or browser reports `prefers-reduced-motion: reduce`.

---

## 6. Structured User Requirements (`URS-001` – `URS-018`)

### `URS-001` — Zero-Login, Zero-API-Key Instant Entry
- **Statement:** The ecosystem SHALL allow any visitor to open `CareBasket`, `CivicRx Commons`, or `GreenLeaf Community Pharmacy` and immediately search medications, inspect savings, and invoke the AI co-pilot without creating an account, signing in, dismissing cookie banners, or entering an LLM API key.
- **Personas:** P1 (Arthur), P2 (Maya), P3 (Mateo), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Eliminates the primary abandonment barrier for older patients and non-technical caregivers while showcasing publisher-funded Tenet 3 default inference.

### `URS-002` — 1-Click Guided Care Packs & Medication Pill Autocomplete
- **Statement:** `CareBasket` SHALL provide curated 1-click **Common Care Packs** (*Type 2 Diabetes Starter*, *Heart & Blood Pressure*, *Asthma & Daily Allergy*, *Senior Monthly Maintenance*) alongside a debounced medication pill search input supporting brand names, generic names, strengths, dosage forms, and supply quantities (`30`, `60`, or `90` units/days).
- **Personas:** P1 (Arthur), P2 (Maya), P3 (Mateo).
- **Priority:** Essential / Mandatory.
- **Rationale:** Lets visitors assemble realistic multi-drug regimens in under 5 seconds without spelling complex pharmaceutical names from memory.

### `URS-003` — Ephemeral Client-Side PII-Redacting Prescription Note Paste
- **Statement:** `CareBasket` SHALL allow visitors to paste clinical or discharge prescription text into an ephemeral local intake box that immediately strips personal identifiers (labeled and salutation names, dates of birth, phone numbers, email addresses, street addresses, SSNs, and medical record numbers) inside browser memory without persisting raw or redacted note text to `sessionStorage`/`localStorage`, displays an assistive-redaction notice alongside candidate catalog-matched medication pills, and transfers **only** visitor-confirmed medication pills into the workspace basket.
- **Personas:** P2 (Maya), P1 (Arthur).
- **Priority:** Essential / Mandatory.
- **Rationale:** Enables caregivers copying portal discharge notes to extract medications rapidly while guaranteeing via an allowlist pill bridge that unredacted free-text notes never persist on disk or enter any AI prompt.

### `URS-004` — Visual Browser-Local Private Household Sliders & Class Allergy Chips (`sly_data` Vault)
- **Statement:** `CareBasket` SHALL provide visual household context controls—annual household income slider (`$0` to `$150,000+`), household size stepper (`1` to `8`), insurance coverage tier selector (*Uninsured / Cash*, *Medicare Part D*, *Commercial High-Deductible*, *Medicaid / State Plan*), and curated pharmacological drug-class & ingredient allergy chips (*Penicillin / Beta-Lactam*, *Sulfa / Sulfonamide*, *NSAID / Aspirin*, *Statin*, *ACE Inhibitor*, etc.)—inside a clearly badged *"Locked on Your Device"* vault stored strictly in browser-local `sly_data`, accompanied by a 1-click *"Clear All My Data"* control.
- **Personas:** P1 (Arthur), P2 (Maya), P3 (Mateo).
- **Priority:** Essential / Mandatory.
- **Rationale:** Makes Cognizant MVP Profile 0.3 `sly_data` tangible to non-technical visitors while enabling accurate local FPL subsidy calculation and deterministic class cross-reactivity allergy warnings (such as flagging `Amoxicillin` when `Penicillin` is selected).

### `URS-005` — Instant Deterministic Visual Price, Equivalence & Class-Allergy Comparison (Pre-AI Usable)
- **Statement:** Whenever a visitor modifies their medication basket or household sliders, `CareBasket` SHALL immediately display deterministic CMS NADAC benchmark costs, FDA Orange Book AB-rated generic equivalents, estimated monthly savings versus typical retail brand cash prices, local ingredient/class allergy cross-reactivity flags (with non-prescriber pharmacist verification disclaimer), and preliminary subsidy matches without requiring the visitor to wait for an AI conversation turn.
- **Personas:** P1 (Arthur), P2 (Maya), P3 (Mateo).
- **Priority:** Essential / Mandatory.
- **Rationale:** Guarantees instant responsiveness and 100% core utility even on slow connections or during upstream LLM provider degradation.

### `URS-006` — 1-Click Large-Type & Plain-English Caregiver Accessibility Mode
- **Statement:** `CareBasket` SHALL provide a persistent 1-click *Large-Type & Plain-English Mode* toggle in the primary header that scales body typography to at least `20px`, enlarges interactive controls to at least `48x48 CSS px`, reflows multi-column comparison tables into stacked vertical cards on narrow/zoomed screens, and switches clinical/regulatory labels into plain sixth-grade reading-level explanations while meeting WCAG 2.2 AA and `prefers-reduced-motion`.
- **Personas:** P1 (Arthur), P2 (Maya).
- **Priority:** Essential / Mandatory.
- **Rationale:** Directly serves older adults with visual or cognitive load constraints and busy mobile caregivers at up to `200%` browser zoom.

### `URS-007` — 1-Click "Find My Lowest-Cost Safe Plan" Co-Pilot, User-Confirmed Writes & CRUSE Cards
- **Statement:** `CareBasket` SHALL provide a prominent 1-click *"Find My Lowest-Cost Safe Plan"* co-pilot button (in addition to free-text conversational input) that orchestrates `carebasket_concierge` and internal specialist `assistance_navigator`, presents an explicit visitor-confirmed medication/plan diff card before any agent-initiated write mutates the visitor's basket or applied plan, and renders accessible, PII-sanitized CRUSE follow-up choice and summary cards in plain language.
- **Personas:** P1 (Arthur), P2 (Maya), P3 (Mateo), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Couples multi-agent orchestration to a guided visual workspace while enforcing Cognizant MVP Profile 0.3 user-owned writes against silent indirect prompt injection.

### `URS-008` — Plain-English Cross-Origin Consent Cards with Complete `<= 140`-Char Request Visibility
- **Statement:** Before `CareBasket` contacts any external partner origin (`CivicRx Commons`, `GreenLeaf Community Pharmacy`, or `RxGuard Commons`), the visitor SHALL be presented with a single keyboard-accessible Consent Card per partner origin displaying the partner's human-readable name, exact destination origin, purpose of contact, and the **complete** compact outbound request string (strictly `<= 140` characters supporting multi-drug Care Packs with zero hidden truncation and zero personal identifiers), with explicit *Allow Once*, *Always Allow This Session*, and *Decline* actions.
- **Personas:** P1 (Arthur), P2 (Maya), P3 (Mateo), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Eliminates both double-card confusion and the 140-character preview truncation blind spot so visitors can verify with 100% certainty that only anonymized drug identifiers, quantities, or FPL brackets leave their tab.

### `URS-009` — Graceful Continuation When a Visitor Declines a Partner Site or Peer Stalls
- **Statement:** If a visitor selects *Decline* on any cross-origin Consent Card—or cancels/times out a non-responsive external peer—`CareBasket` SHALL respect that boundary immediately without contacting the declined origin, explain plainly which partner check was skipped, and complete the remaining parts of the visitor's savings plan using approved origins and local data.
- **Personas:** P3 (Mateo), P1 (Arthur), P6 (Evaluator).
- **Priority:** High.
- **Rationale:** Proves genuine user agency and bounded fault isolation across federated sites rather than coercive "all-or-nothing" walls or frozen chat turns.

### `URS-010` — Authoritative Generic Equivalence & CMS NADAC Price Transparency
- **Statement:** Visitors and peer agent networks querying `CivicRx Commons` SHALL receive grounded U.S. medication records identifying RxNorm active ingredients (`rxcui`), FDA Orange Book AB-rated therapeutic equivalence status, CMS NADAC per-unit pharmacy acquisition cost benchmarks, and data provenance dates—never fabricated or ungrounded prices.
- **Personas:** P1 (Arthur), P3 (Mateo), P5 (Elena), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Grounds prescription savings claims in verifiable federal public datasets (CMS NADAC, FDA Orange Book, NIH RxNorm, openFDA).

### `URS-011` — Anonymized Co-Pay Assistance & Medicare Extra Help (LIS / PAP) Matching
- **Statement:** Visitors SHALL receive matched eligibility guidance, estimated monthly co-pay caps, and required documentation checklists for Medicare Part D Extra Help (LIS) and Manufacturer Patient Assistance Programs (PAPs) evaluated strictly from coarse FPL brackets and insurance tiers without transmitting exact household income or personal identity to `CivicRx Commons` or any backend server.
- **Personas:** P1 (Arthur), P2 (Maya), P3 (Mateo).
- **Priority:** Essential / Mandatory.
- **Rationale:** Captures hundreds of dollars per month in legitimate assistance relief while upholding strict financial privacy.

### `URS-012` — Clinical Drug-Drug Interaction & FDA Recall Safety Screening
- **Statement:** When evaluating a multi-medication basket or proposing an AB-rated generic substitution, `CareBasket` SHALL offer cross-origin safety verification via the live external community peer `RxGuard Commons` (`ihnpop.github.io`), surfacing any drug-drug interactions, FDA boxed warnings, or active recalls with clear guidance to consult the prescribing clinician or pharmacist.
- **Personas:** P2 (Maya), P1 (Arthur), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Prevents cost optimization in isolation from medication safety and demonstrates real interoperability with an external third-party community peer.

### `URS-013` — Transparent Local Independent Pharmacy Stock & Out-the-Door Pricing
- **Statement:** Visitors and peer networks SHALL be able to query `GreenLeaf Community Pharmacy` for real-time inventory availability and transparent item-by-item out-the-door cash pricing (`CMS NADAC unit cost * quantity + $4.00 flat dispensing fee per prescription line item`), clearly distinguishing in-stock items, low-stock warnings, and out-of-stock medications.
- **Personas:** P2 (Maya), P3 (Mateo), P4 (Dr. Nair), P5 (Elena).
- **Priority:** Essential / Mandatory.
- **Rationale:** Connects public NADAC benchmark awareness to a concrete, reservable community pharmacy option with unambiguous per-item cost-plus pricing.

### `URS-014` — Zero-Model-PII Cross-Origin Pharmacy Pickup Hold (`write-window.js`, 4-Digit PIN & Unknown-Outcome Check)
- **Statement:** When a visitor asks to reserve their prescription basket at `GreenLeaf Community Pharmacy`, `CareBasket` SHALL launch a top-level confirmation popup hosted directly on `GreenLeaf`'s own origin (`write-window.js`) from a synchronous user gesture, where the visitor reviews locked item prices, sets a 4-digit pickup PIN (and optional 2–3 letter counter initials) directly with `GreenLeaf` without passing those details through any AI agent, receives a private 40-bit anonymous reservation claim code (`GL-XXXXXXXX`), 24-hour hold expiration timestamp, and locked total receipt, and can verify hold status without duplicate reservations via a non-PII attempt identifier if network connectivity drops mid-submission.
- **Personas:** P2 (Maya), P3 (Mateo), P4 (Dr. Nair), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Demonstrates secure cross-origin write composition (`confirmsInWindow: true`), mobile Safari popup reliability, Optimistic Concurrency Control on shared stock, zero-model-PII transactional safety, and end-to-end unknown-outcome recovery.

### `URS-015` — Printable & Phone-Ready Doctor Generic-Switch & Subsidy Action Packet with Verifiable SHA-256 Receipt
- **Statement:** Upon explicit visitor confirmation, `CareBasket` SHALL compile a 1–2 page printable (`@media print`) and mobile-readable **Doctor Generic-Switch & Subsidy Action Packet** containing: (a) current vs proposed AB-rated generic medications for prescriber authorization, (b) matched LIS/PAP subsidy checklists, (c) `RxGuard` safety screening & local class-allergy notes, (d) `GreenLeaf` full private pickup claim code (`GL-XXXXXXXX`) and locked quote (when applicable), and (e) a tamper-evident SHA-256 privacy receipt displaying both the 64-hex digest, the RFC 8785 canonical JSON ledger preimage, and a 1-click local verification check confirming zero PII left the browser.
- **Personas:** P1 (Arthur), P2 (Maya), P3 (Mateo), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Bridges digital price discovery to real-world physician visits and pharmacy pickup counters while making the zero-PII cryptographic receipt independently verifiable by any auditor.

### `URS-016` — Live DoS-Resilient Pharmacist SSE Pickup Board & PIN-Verified Ready Workflow
- **Statement:** `GreenLeaf Community Pharmacy` SHALL display an open, real-time **Pharmacist Pickup Board** powered by Server-Sent Events (SSE) where newly created pickup holds appear live with masked public identifiers (`GL-****XX` + counter initials) without exposing full claim codes to onlookers, and where a pharmacist or evaluator can stage holds from `RESERVED` to `READY_FOR_PICKUP` on the board and complete or cancel holds (`COMPLETED` / `CANCELLED`) by presenting the customer's full `GL-XXXXXXXX` receipt code + 4-digit PIN (or an interactive pharmacist operator token) protected against cross-IP lockout denial-of-service.
- **Personas:** P4 (Dr. Nair), P2 (Maya), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Provides unmistakable visual proof of real MERN multi-origin persistence and real-time shared queue synchronization while preventing anonymous board viewers from locking out real patients' pickup PINs.

### `URS-017` — Discreet Bring-Your-Own-AI (`byok_router`) Control for Privacy & Power Users
- **Statement:** Without cluttering the primary non-technical experience, each owned site SHALL offer a discreet *"Bring Your Own AI"* pill enabling visitors to connect OpenRouter OAuth, Mozilla Otari OAuth, or any custom HTTPS/loopback OpenAI-compatible API key and model, verify active router ownership, and delete saved credentials in one click, while guaranteeing that loaded peer networks never receive the visitor's key.
- **Personas:** P5 (Elena), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Satisfies Cognizant MVP Profile 0.3 Tenet 3 and Spec §6 BYOK isolation checks while keeping default UX 100% zero-config for everyday patients.

### `URS-018` — Consumer-Clean Interface & Open Peer Developer Interoperability
- **Statement:** All three live web applications SHALL present a 100% consumer-clean user interface free of developer debug drawers, raw JSON dumps, or spec-check footers, while exposing complete, standards-compliant Agentic Web public files (`agent-manifest.json`, `.network.json`, `links.json`, `agent-mcp.json`, `.well-known/nsdeploy*.json`, `bridge/`) and automated `node --test` verification suites documented in `README.md`.
- **Personas:** P1 (Arthur), P5 (Elena), P6 (Evaluator).
- **Priority:** Essential / Mandatory.
- **Rationale:** Honors healthcare product polish for patients while giving peer developers and judges frictionless programmatic verification.

---

## 7. End-to-End User Journey Diagrams

### 7.1 Guided Patient & Caregiver Multi-Origin Savings Journey

```mermaid
flowchart TD
  Start["Visitor Opens CareBasket (Zero Login, Zero API Key)"] --> ModeCheck{"Needs Larger Text or Simpler Terms?"}
  ModeCheck -->|"Clicks 1-Click Toggle"| LargeMode["Activate 20px Large-Type, Plain-English & Card Reflow"]
  ModeCheck -->|"Standard View"| Intake["Select 1-Click Care Pack, Search Pill, or Paste Note"]
  LargeMode --> Intake
  Intake --> Redact["Ephemeral Redactor Strips PII in Memory -> Confirm Drug Pills Only"]
  Redact --> Sliders["Adjust Household Income, Size, Tier & Class Allergies in sly_data Vault"]
  Sliders --> PreAI["Instant Deterministic NADAC, AB-Generic, Class-Allergy & Subsidy Preview"]
  PreAI --> Copilot["Visitor Clicks Find My Lowest-Cost Safe Plan"]
  Copilot --> Firewall["JS Egress Firewall Verifies Compact Request <= 140 Chars & Zero PII"]
  Firewall --> ConsentCivic["Single Plain-English Consent Card per Peer: CivicRx & RxGuard"]
  ConsentCivic -->|"Allow"| FederatedRead["Browser Runs Peer Agents on CareBasket Zero-Key LLM Router"]
  ConsentCivic -->|"Decline One or Both"| PartialPlan["Continue Gracefully Using Approved & Local Data"]
  FederatedRead --> DiffConfirm["Visitor Reviews & Confirms Staged Savings Plan Diff Card"]
  PartialPlan --> DiffConfirm
  DiffConfirm --> PlanView["Updated Visual Savings Plan + Sanitized CRUSE Cards"]
  PlanView --> HoldChoice{"Reserve Cash Basket at GreenLeaf Pharmacy?"}
  HoldChoice -->|"Yes (User Tap)"| ConsentGL["Consent Card -> GreenLeaf Top-Level write-window.js Popup"]
  ConsentGL --> PinEntry["Visitor Enters 4-Digit Pickup PIN Directly on GreenLeaf Origin"]
  PinEntry --> HoldReceipt["Private GL-XXXXXXXX Receipt Returned; Public SSE Board Shows Masked GL-****XX"]
  HoldChoice -->|"Skip Hold"| PacketConfirm["Visitor Confirms Doctor Generic-Switch & Subsidy Packet"]
  HoldReceipt --> PacketConfirm
  PacketConfirm --> PrintOut["Print / Save Doctor Packet with RFC 8785 JCS SHA-256 Privacy Receipt"]
```

### 7.2 Cross-Origin Zero-Model-PII Reservation & DoS-Safe Live Pharmacist Board Sequence

```mermaid
sequenceDiagram
  autonumber
  actor V as "Maya (Caregiver Visitor)"
  participant CB as "CareBasket Tab (Origin 1 + sly_data + Firewall)"
  participant LLM as "Zero-Key SSE LLM Router (Otari + Model-Mapped Failover)"
  participant CRX as "CivicRx Commons Peer + Same-Origin /mcp (Origin 2)"
  participant RXG as "RxGuard Commons External Peer (ihnpop.github.io)"
  participant GLW as "GreenLeaf write-window.js (Origin 3 Top-Level Window)"
  participant API as "MERN Pharmacy API + Sorted MongoDB Transaction"
  actor PH as "Dr. Nair (Pharmacist Live SSE Board)"

  V->>CB: "Paste discharge note + set sly_data sliders/allergies + click Find Safe Plan"
  CB->>CB: "Ephemeral PII redaction; confirm drug pills; compute FPL_150_250 locally"
  CB->>LLM: "Stream carebasket_concierge + assistance_navigator (No user API key)"
  CB->>CB: "Firewall verifies compact CivicRx & RxGuard requests <= 140 chars & 0 PII"
  CB->>V: "Show 1 Plain-English Consent Card for CivicRx & 1 for RxGuard"
  V->>CB: "Approve Consent Cards"
  CB->>CRX: "Load civicrx_commons -> calls same-origin /mcp (no 2nd card)"
  CB->>RXG: "Load rxguard_commons -> check interactions & FDA recalls"
  CB->>V: "Show Staged Savings Plan Diff Card -> Visitor clicks Apply Plan"
  V->>CB: "Click Reserve Basket at GreenLeaf Community Pharmacy"
  CB->>CB: "Mint non-PII clientAttemptId (UUID v4) & check request <= 140 chars"
  CB->>V: "Show Consent Card + Synchronous Open GreenLeaf Window button"
  V->>GLW: "Tap Open -> Launches GreenLeaf Top-Level Window (window.top === window)"
  GLW->>API: "Pre-validate stock & CMS NADAC + USD 4.00/item fee quote"
  V->>GLW: "Review locked total + enter 4-digit Pickup PIN directly on GreenLeaf"
  GLW->>API: "POST /api/pharmacy/reservations (Idempotency-Key=clientAttemptId, OCC, PIN)"
  API->>API: "Sorted-RxCUI ACID Tx: lock stock, scrypt PIN, mint 40-bit GL-7K4M9P2X + boardEntryId"
  API-->>PH: "SSE reservation.created (id: epoch-seq) -> Board shows masked GL-****2X live"
  API-->>GLW: "201 Created (full private GL-7K4M9P2X, expiresAt, lockedTotalCents)"
  GLW-->>CB: "postMessage receipt {ok: true, reservationCode: GL-7K4M9P2X, expiresAt, lockedTotalCents}"
  V->>CB: "Confirm compile_doctor_subsidy_packet"
  CB-->>V: "Render Printable Doctor Packet + RFC 8785 JCS SHA-256 Zero-PII Receipt"
```

---

## 8. Testable User Acceptance Criteria (`UAC-001` – `UAC-018`)

| UAC ID | Traces To | Given / When / Then Testable Acceptance Criterion |
|---|---|---|
| `UAC-001` | `URS-001` | **Given** a fresh incognito browser session with empty `localStorage`, zero cookies, and no API key configured, **when** the visitor opens `CareBasket` and clicks *"Find My Lowest-Cost Safe Plan"* on a Care Pack, **then** the full multi-agent workflow executes to completion without displaying any login prompt, cookie banner, or API-key setup modal. |
| `UAC-002` | `URS-002` | **Given** the empty `CareBasket` workspace, **when** the visitor clicks the *Type 2 Diabetes Starter* Care Pack or types `"Januv"` into medication search, **then** the basket populates with normalized medications (brand, generic equivalent hint, RxCUI, strength, quantity selector) within `150 ms` for Care Packs and `<= 300 ms` after debounce for autocomplete. |
| `UAC-003` | `URS-003` | **Given** pasted clinical text `"Hi Evelyn Carter, DOB 04/12/1949, MRN 994821, Ph (555) 234-9876, 142 Oak St, ev.carter@example.com — Take Eliquis 5mg twice daily #60 and Lipitor 20mg daily #30"`, **when** pasted into the prescription note intake box, **then** all 6 PII spans are replaced with `[REDACTED_*]` placeholders in `< 50 ms` locally with zero network calls, zero bytes of the raw or redacted note are written to `sessionStorage` or `localStorage`, and **only** confirmed `Eliquis 5mg (#60)` + `Lipitor 20mg (#30)` catalog pills enter the basket. |
| `UAC-004` | `URS-004` | **Given** a visitor sets annual household income to `$28,500`, household size to `2`, insurance tier to `MEDICARE_PART_D`, and allergy chip to `Penicillin`, **when** adding `Amoxicillin 500mg` and inspecting browser DevTools Network requests across an entire federated session, **then** a deterministic beta-lactam class-allergy warning banner renders locally, zero HTTP requests, Consent Cards, or peer bridges contain `28500` or `Penicillin`, and clicking *"Clear All My Data"* resets every field and session store in `< 50 ms`. |
| `UAC-005` | `URS-005` | **Given** network access to `/api/llm/*` is simulated offline, **when** a visitor selects a Care Pack and adjusts the household income slider and allergy chips, **then** the workspace still renders accurate AB-rated generic options, CMS NADAC unit benchmarks, estimated monthly savings, class-allergy flags, and local FPL subsidy tier badges deterministically. |
| `UAC-006` | `URS-006` | **Given** `CareBasket` rendered on a `375x667` mobile viewport at `200%` text zoom, **when** the visitor clicks the *Large-Type & Plain-English* toggle (with `prefers-reduced-motion: reduce` enabled), **then** root body text scales to `>= 20px` (`40px` zoomed), interactive buttons measure `>= 48x48 CSS px`, comparison tables reflow into vertical cards with zero horizontal overflow, CSS animations reduce to instant transitions, and automated `axe-core` WCAG 2.2 AA audit reports `0` critical or serious violations. |
| `UAC-007` | `URS-007` | **Given** a populated medication basket, **when** the visitor clicks *"Find My Lowest-Cost Safe Plan"* (or an untrusted peer text attempts to instruct a silent basket edit), **then** `carebasket_concierge` delegates internally to `assistance_navigator`, stages any proposed basket/plan write behind an explicit visitor *Apply Changes* diff confirmation card before mutating canonical state, and renders PII-sanitized CRUSE follow-up cards without exposing raw JSON. |
| `UAC-008` | `URS-008` | **Given** a 4-drug Care Pack turn requesting data from `CivicRx Commons` and `RxGuard Commons`, **when** each Consent Card opens, **then** only one Consent Card opens for `CivicRx Commons` (its same-origin `/mcp` call triggers no duplicate card), zero bytes were sent to that partner prior to the card appearing, keyboard focus lands on the Consent Card header, and the compact request string is `<= 140` characters (100% un-truncated) with zero `sly_data` or PII tokens and zero false-positive dosage blocks. |
| `UAC-009` | `URS-009` | **Given** a multi-origin savings turn where the visitor clicks *Allow* for `CivicRx Commons` and *Decline* for `RxGuard Commons` (or cancels a stalled peer check after `6,000 ms`), **when** the turn completes, **then** zero network requests reach the declined origin, the assistant explicitly notes that cross-site interaction screening was skipped, and generic/subsidy savings results still render cleanly. |
| `UAC-010` | `URS-010` | **Given** a brand-name query such as `Atorvastatin / Lipitor 20mg` or `Rosuvastatin / Crestor 10mg`, **when** queried on `CivicRx Commons` UI, bridge, or `/mcp`, **then** the response includes the verified NIH RxNorm `rxcui`, FDA Orange Book `AB` equivalence rating, CMS NADAC per-unit dollar cost, and effective dataset date. |
| `UAC-011` | `URS-011` | **Given** an anonymized bracket `FPL_UNDER_135` and tier `MEDICARE_PART_D` (or `UNINSURED_CASH`), **when** `assistance_navigator` queries `CivicRx Commons`, **then** the returned plan lists matching Medicare Extra Help (LIS) or Manufacturer PAP programs, eligibility summary, and required application documents without ever receiving exact dollar income. |
| `UAC-012` | `URS-012` | **Given** a basket containing two interacting drugs (for example, `Warfarin` and `Aspirin` / NSAID), **when** the visitor approves contacting `RxGuard Commons`, **then** `RxGuard`'s network runs in the visitor's browser on CareBasket's active router and surfaces a prominent clinical interaction warning card advising prescriber/pharmacist review. |
| `UAC-013` | `URS-013` | **Given** a medication basket queried against `GreenLeaf Community Pharmacy`, **when** `check_stock_and_price` runs, **then** each line item shows exact available stock count, CMS NADAC unit cost, quantity, flat `$4.00` dispensing fee per prescription line item, and exact out-the-door cash total. |
| `UAC-014` | `URS-014` | **Given** a visitor chooses to reserve an in-stock basket at `GreenLeaf`, **when** they tap *Open GreenLeaf Window* (launching synchronously without popup-blocker interception), enter PIN `4829`, and click *Confirm 24-Hour Pickup Hold*, **then** `4829` is transmitted exclusively from `GreenLeaf`'s top-level origin to `/api/pharmacy/reservations`, inventory decrements transactionally, `CareBasket` receives `{ ok: true, reservationCode: "GL-XXXXXXXX", expiresAt, lockedTotalCents }` with zero PIN exposure in chat/LLM logs, and any simulated post-submit disconnect offers a zero-retry *"Check Hold Status"* lookup via `clientAttemptId`. |
| `UAC-015` | `URS-015` | **Given** a completed savings plan, **when** the visitor confirms *Create Doctor Generic-Switch & Subsidy Packet* and triggers print preview or verification, **then** `@media print` formats a clean 1–2 page black-on-white clinical summary containing the brand-to-generic switch table, PAP/LIS checklist, safety notes, private `GL-XXXXXXXX` pickup claim code, the 64-hex SHA-256 privacy receipt digest, and the RFC 8785 canonical JSON ledger preimage whose in-browser verification button confirms an exact SHA-256 match. |
| `UAC-016` | `URS-016` | **Given** `CareBasket` open in Browser Window A and `GreenLeaf Community Pharmacy` Pickup Board open in Browser Window B, **when** Visitor A completes a pickup hold in `write-window.js`, **then** Window B displays the new masked `GL-****XX` card via SSE within `< 500 ms` on local/CI loopback (`<= 1,000 ms` nominal WAN) without exposing the full `GL-XXXXXXXX` code on the public stream, allows non-destructive `RESERVED -> READY_FOR_PICKUP` shelf-staging on the board, requires full `GL-XXXXXXXX` + PIN (or operator `X-Pharmacist-Token`) for `COMPLETED`/`CANCELLED`, and scopes 5-attempt PIN lockouts by caller IP so a remote attacker cannot lock out the pharmacy counter. |
| `UAC-017` | `URS-017` | **Given** a visitor opens the discreet *"Bring Your Own AI"* pill and connects OpenRouter OAuth (on `localhost` or HTTPS) or saves a custom HTTPS `byok_router` API key, **when** a cross-origin turn loads `CivicRx Commons` and `RxGuard Commons`, **then** CSP `connect-src` allows the custom HTTPS router, the key is sent strictly to `byok_router` (never to `CareBasket`'s server or peer origins), and clicking *Delete Setup* completely purges the key from browser storage. |
| `UAC-018` | `URS-018` | **Given** production builds of all 3 origins, **when** inspected visually and tested via `node --test`, **then** zero developer/spec-debug drawers exist in the consumer DOM while automated suites pass `build_network.mjs --check`, `check_partner.mjs`, and all 7 Cognizant Spec §6 Interoperability Checks with zero failures. |
