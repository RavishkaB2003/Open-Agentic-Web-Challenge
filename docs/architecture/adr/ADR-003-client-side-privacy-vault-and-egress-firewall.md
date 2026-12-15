# ADR-003 — Client-Side Privacy Vault, Dual-Seam Key-Aware 140-Char Egress Firewall & Headless Runtime-Bridge Guards

- Status: ACCEPTED
- Date: 2026-12-08
- Owners: Security & Privacy Lead, Agent Runtime Integration Squad
- Requirement/control IDs: `SYS-007`, `SYS-010`, `SYS-016`, `FR-002`, `FR-003`, `FR-004`, `FR-006`, `FR-007`, `FR-008`, `FR-009`, `NFR-009`, `SEC-001`, `SEC-009`, `PRIV-002`, `PRIV-003`, `PRIV-006`, `PRIV-008`, `CTRL-03`, `CTRL-04`, `CTRL-05`
- Supersedes: None

## Context

Browser-executed federated healthcare assistance presents six interconnected security and unmodified-runtime hazards uncovered across Stage 1 and Stage 2 reviews:
1. Cognizant's Consent Card truncates request previews at `140` chars (`linking.md`) while forwarding the full payload; furthermore, once a visitor clicks `"Always allow"`, `runtime/engine.js` skips `engine.onConsent` on subsequent turns—meaning an `onConsent`-only egress check can be bypassed;
2. Naive numeric income word-boundary checks falsely block `/mcp` JSON arrays containing matching 5-digit RxCUIs (e.g., `{"rxcuis":["31407"]}` when `household_income === 31407`), while rigid regexes block `500mg`, `Omeprazole 20 mg DR`, or `St John's Wort`;
3. `website_get_workspace_state` previously returned unmasked `reservationCode` (`GL-XXXXXXXX`), leaking a private capability claim code into external LLM prompts (`linking.md` forbids forwarding booking codes);
4. Stock `runtime/ui.js` (`mountApp`) renders CRUSE components directly without a sanitization hook and executes `effect: "write"` tools silently with zero confirmation dialog, while exposing all `website_*` actions to specialist agents (`assistance_navigator`);
5. Throwing inside a `website_*` refusal causes `runtime/` to report `"unknown outcome"` (`SKILL.md` line 95), whereas policy blocks must return structured `{ ok: false }` refusals cleanly; and
6. Pasted clinical notes require ephemeral `<= 50 ms` redaction with zero persistent bytes (`0` bytes in `sly_data`/storage), paired with offline-verifiable RFC 8785 (JCS) `SHA-256` privacy receipts.

## Decision drivers

- Zero PII/PHI (`household_income`, allergies, names, DOBs, MRNs, raw notes, or unmasked `GL-XXXXXXXX` claim codes) ever leaves `CareBasket`'s browser tab or reaches LLMs / partners (`PRIV-002`, `PRIV-008`).
- Unbypassable deterministic enforcement **both** pre-Consent-Card and post-`"Always allow"` at the transport/dispatch seam without altering `public/runtime/*` (`SEC-001`, `NFR-001`).
- Headless `Engine` integration allowing React 19 JSX rendering + `CruseFormSanitizer` + Trusted Types compliance without `dangerouslySetInnerHTML`.
- Non-throwing deterministic `SpecialistWriteGuard`, `AgentWriteDiffGate`, and JSON key-aware RxCUI firewall rules (`SEC-009`, `SEC-001`).

## Options considered

1. **Option A — Stock `runtime/ui.js` (`mountApp`) + `onConsent`-Only Guard:** Bypassed by `"Always allow"`, exposes CRUSE `form` phishing directly into DOM, exposes full `GL-XXXXXXXX` to LLMs, and falsely triggers on RxCUI arrays or silently runs `write` tools.
2. **Option B — Fork/Patch Cognizant's `public/runtime/*` Files:** Violates Cognizant `bundle_and_hosting.md` ("Copy the skill's `runtime/` folder without changes") and breaks conformance audits.
3. **Option C (Selected) — Headless `Engine` + Dual-Seam Transport Firewall + JSON Key-Aware Policy + Non-Throwing `@carebasket/runtime-bridge` Guards + RFC 8785 Sealing:** Enforces every privacy, sanitization, and write-confirmation invariant deterministically in `@carebasket/privacy-firewall` and `@carebasket/runtime-bridge` while leaving `public/runtime/*` 100% untouched.

## Decision

We adopt **Option C** across `packages/privacy-firewall`, `packages/runtime-bridge`, and `apps/carebasket-web`:
1. **Ephemeral In-Memory Clinical Note Redaction (`ClinicalNoteRedactor` & `NoteRedactorPanel`):** Processes pasted clipboard text solely within a transient function scope (`<= 50 ms`), stripping labeled headers, salutation/signature names (`Hi|Hello|Dear <Capitalized Name>`), DOBs, phones, emails, addresses, SSNs, and MRNs, holding `ephemeralNotePreview` strictly inside `NoteRedactorPanel`'s React component-local `useState` plus transient volatile `redactedPiiSpans[]` callback state, and returning only allowlist-matched catalog medication pills (`0` bytes in `SlyDataVault`, `sly_data`, `sessionStorage`, or `localStorage`).
2. **`sly_data` Vault, `allergyClassTags` & Masked Workspace State:**
   - Household `income`, `size`, `insurance_tier`, and `allergies` stay in browser-local `SlyDataVault` / `sly_data` (`allow_sly_data: []`), locally k-anonymized via `FplBracketNormalizer` into 5 coarse FPL brackets. Class-allergy alerts (`allergyClassTags`) display mandatory pharmacist-verification disclaimers.
   - `website_get_workspace_state` returns **only** `greenleafHold: { hasHold: true, maskedCode: "GL-****XX", expiresAt, lockedTotalCents } | null` to the LLM; full private `GL-XXXXXXXX` stays inside `CareBasket`'s Zustand store (`unknownOutcomeSlice`) where local `compile_doctor_subsidy_packet` reads it directly for printing.
3. **Dual-Seam Key-Aware `<= 140`-Char Egress Firewall (`EgressFirewallPolicy`):**
   - Federated AI turns cap at `maxItems: 6` using compact canonical strings (`<= 140` chars).
   - **Dual-Seam Enforcement:** Runs **both** inside `engine.requestConsent` (wrapped *before* `engine`'s internal `alwaysAllowed` cache shortcut) **and** at the outbound execution transport seam (`@carebasket/runtime-bridge` wrapping `window.fetch` for `/mcp` JSON-RPC payloads & peer manifests, and hidden bridge `<iframe>` `postMessage` targets scoped by `peerOrigin` — never monkeypatching global `MessageChannel` used by React 19's scheduler), ensuring session `"Always allow"` caching **never** bypasses `EgressFirewallPolicy`.
   - **JSON Key-Aware RxCUI Exemption:** Structural tokens under JSON keys `rxcui`, `rxcuis`, `fromRxcui`, or `toGenericRxcui` (and active basket catalog RxCUIs) are exempted from numeric `household_income` word-boundary collisions (e.g., `{"rxcuis":["31407"]}` passes even if `household_income === 31407`), while currency-prefixed `$31407`, unmatched numbers `>= 1000`, `redactedPiiSpans[]`, `sly_data` allergies, and pharmacology-safe address regexes (excluding `DR|ER|SR|XR|CR|IR|LA` and `St John`) still block with actionable `EGRESS_TOO_LONG (<N>/140 chars)` / `EGRESS_FIREWALL_BLOCKED` messages.
4. **Cognizant `boot()` Lifecycle, Non-Throwing `SpecialistWriteGuard`, FIFO `AgentWriteDiffGate` & Normalized `CruseFormSanitizer`:**
   - `CareBasket` boots Cognizant's official `runtime/index.js` (`boot("#agent-app", { originUrl, sandboxWorkerUrl })`) via `@carebasket/runtime-bridge` (`EngineBootAdapter` + `AssistantMount` preserving OpenRouter/Otari OAuth PKCE, `onActionConfirm`, `setActionWindowPrompt`, and `[data-ns-slot="settings"]`), passing `turnResult.cruse` through `CruseFormSanitizer` (scanning normalized keys + `title`/`description`/`autocomplete`/`password` against PII/PINs and blocking bundled irreversible actions) before rendering pure React 19 JSX (`0` `dangerouslySetInnerHTML`).
   - `@carebasket/runtime-bridge` tracks per-invocation agent identity across serialized tool invocations (eliminating parallel tool-call stack races): `SpecialistWriteGuard` blocks non-front specialists (`assistance_navigator`) from write/irreversible actions by returning `{ ok: false, errorCode: "SPECIALIST_WRITE_FORBIDDEN", message }` (**never throwing**, preventing `"unknown outcome"` misreporting). `AgentWriteDiffGate` queues `carebasket_concierge` writes (`upsert_medication_basket`, `apply_savings_plan`) into `pendingDiffQueue[]` via FIFO promise-chain mutex behind explicit visitor *Apply Changes to My Basket* confirmation, returning `{ ok: false, errorCode: "VISITOR_DECLINED_CHANGE", message }` on decline.
5. **Scoped `6,000 ms` Peer Fetch Timeout & RFC 8785 Receipt:**
   - `TransportEgressInterceptor` applies `6,000 ms` `AbortController` timeouts to peer HTTP `fetch()` calls (explicitly bypassing `/api/llm/*` and `byok_router`), while hidden bridge iframes rely on Cognizant's `10,000 ms` fallback + instant *"Cancel Waiting Turn"* abort. `JcsReceiptSigner` seals the session ledger with JCS `SHA-256` + 1-click verification.

## Security, privacy, reliability, cost, and portability consequences

- **Security & Privacy:** Eliminates `"Always allow"` egress bypasses, LLM `GL-XXXXXXXX` leakage, CRUSE DOM phishing, and silent specialist/prompt-injected mutations while keeping `public/runtime/*` unmodified.
- **Reliability:** Key-aware RxCUI exemption eliminates spurious `EGRESS_FIREWALL_BLOCKED` failures on `/mcp` subsidy checks; non-throwing refusals preserve Cognizant `runtime/` state machine integrity.
- **Cost & Portability:** Zero server compute overhead; `@carebasket/privacy-firewall` runs deterministically in `<= 25 ms` p95 across evergreen browsers.

## Validation and rollback/revisit trigger

- **Validation:** Unit and integration tests covering `UAC-003`, `UAC-004`, `UAC-007`, `UAC-008`, `UAC-015`, `ISO-01`–`ISO-03`, `ISO-10`, `ISO-14` (`"Always allow"` still blocked by transport firewall; `{"rxcuis":["31407"]}` passes when income=`31407` while `"$31407"` blocks; `get_workspace_state` emits `maskedCode` only; `SpecialistWriteGuard` & declined diff return `{ ok: false }` cleanly without throwing).
- **Rollback / Revisit Trigger:** Update compact canonical templates or `maxItems` if future Cognizant runtime increases the `140`-character Consent Card preview ceiling.
