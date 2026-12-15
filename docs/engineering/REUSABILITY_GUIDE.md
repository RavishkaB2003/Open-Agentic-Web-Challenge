---
schema_version: 1
document_status: RECONCILED
document_id: CB-ENG-REUSE-001
stage: stage-3
---

# Shared Workspace Packages & Cross-Origin Reusability Guide (`CB-ENG-REUSE-001`)

## 1. Document Control & Reuse Philosophy

| Field | Value |
|---|---|
| **Document ID** | `CB-ENG-REUSE-001` |
| **Companion Architecture Spec** | [CODE_STRUCTURE_AND_CLASSES.md](./CODE_STRUCTURE_AND_CLASSES.md) (`CB-ENG-CLASSES-001`) |
| **Upstream Reconciled Baselines** | [SRS.md](../specifications/SRS.md) (`CB-SPEC-SRS-001`), [SYSTEM.md](../architecture/SYSTEM.md) (`CB-ARCH-SYS-001`), [TENANCY.md](../architecture/TENANCY.md), [ADR-001](../architecture/adr/ADR-001-hybrid-cdn-mern-multi-origin-topology.md)–[ADR-004](../architecture/adr/ADR-004-cross-origin-write-window-occ-and-leased-idempotency.md), [DEBATE_LEDGER.md](../reviews/DEBATE_LEDGER.md) |
| **Package Manager & Compiler** | `pnpm` Workspaces + TypeScript 5.x Project References (`composite: true`, `tsc -b`) |
| **Simplicity Floor** | `ponytail` evidence-based YAGNI — extract only genuine multi-consumer invariants without reducing security, validation, accessibility, or verification |

The CareBasket ecosystem achieves cross-origin consistency and minimal duplication by extracting **four strictly acyclic workspace libraries** (`packages/contracts`, `packages/privacy-firewall`, `packages/runtime-bridge`, `packages/ui-kit`) shared across the three frontend web origins (`apps/carebasket-web`, `apps/civicrx-web`, `apps/greenleaf-web`), the Express backend (`services/api`), and external Open Agentic Websites.

---

## 2. Acyclic Workspace Package DAG & Zero-Cycle Build Order

### 2.1 Unidirectional Dependency Graph

Every shared package declares strict `"exports"` entrypoints and `"sideEffects": false` inside `package.json`, preventing deep imports into internal module files (`@carebasket/*/src/*`), keeping `@carebasket/privacy-firewall` **100% zero-runtime-dependency** (`dependencies: {}`), and providing a lightweight `@carebasket/runtime-bridge/action-adapter` subpath (`<= 15 KB` gzipped transitive chunk cap on `bridge-actions.js`) for hidden cross-origin iframes.

```mermaid
flowchart TD
  Contracts["@carebasket/contracts (Zod .strict() DTOs, CRUSE, Error Envelopes, Static Catalog RxCUIs)"]
  Firewall["@carebasket/privacy-firewall (Zero Runtime Deps; Structural Types + import type Only)"]
  UIKit["@carebasket/ui-kit (Semantic CSS Tokens, AccessibilityModeProvider, StackedCardReflow, Modals, Print Shell)"]
  BridgeAction["@carebasket/runtime-bridge/action-adapter (StoreBridgeRegistry, createZustandActionAdapter, SpecialistWriteGuard)"]
  BridgeFull["@carebasket/runtime-bridge (RuntimeSessionController, EngineBootAdapter, TransportEgressInterceptor, DiffGate, CruseSanitizer, WriteWindowLauncher)"]

  CB["apps/carebasket-web (Origin 1 localhost:5173)"]
  CRX["apps/civicrx-web (Origin 2 127.0.0.1:5174)"]
  GL["apps/greenleaf-web (Origin 3 ::1:5175)"]
  API["services/api (Node 22 Express 4-Layer OOP API)"]
  ExtPeer["External Open Agentic Website (Drop-In Zero-Dep Privacy Firewall Consumer)"]

  UIKit --> Contracts
  BridgeFull --> Firewall
  BridgeFull --> Contracts
  BridgeFull --> BridgeAction

  CB --> UIKit
  CB --> BridgeFull
  CB --> BridgeAction
  CB --> Firewall
  CB --> Contracts

  CRX --> UIKit
  CRX --> BridgeFull
  CRX --> BridgeAction
  CRX --> Contracts

  GL --> UIKit
  GL --> BridgeFull
  GL --> BridgeAction
  GL --> Contracts

  API --> Contracts
  Firewall -.->|"import type & devDependencies parity tests only"| Contracts
  ExtPeer -.->|"Zero-Third-Party-Dependency Drop-In ESM"| Firewall
```

### 2.2 Topological Build Order & Cycle-Detection Gate

1. **Level 0 (`@carebasket/contracts` & `@carebasket/privacy-firewall`):**
   - `@carebasket/contracts` depends solely on pinned `zod`.
   - `@carebasket/privacy-firewall` declares **`"dependencies": {}`** (zero runtime dependencies, using native `crypto.subtle` and self-contained TypeScript structural types; `@carebasket/contracts` appears strictly in `"devDependencies"` for type-conformance tests). Both Level 0 packages compile cleanly in parallel!
2. **Level 1 (`@carebasket/ui-kit`):** Depends on `@carebasket/contracts` and `react` (`peerDependencies`). Compiles cleanly after `@carebasket/contracts`.
3. **Level 2 (`@carebasket/runtime-bridge`):** Depends on `@carebasket/contracts`, `@carebasket/privacy-firewall`, and `zustand/vanilla` (`peerDependencies`). Its lightweight `"./action-adapter"` export isolates `StoreBridgeRegistry`, `createZustandActionAdapter`, and `SpecialistWriteGuard` from `Engine`, `privacy-firewall`, and `CruseFormSanitizer` so hidden peer bridge frames never pay full `Engine` + firewall bundle overhead.
4. **Level 3 (`services/api` and `apps/*`):** `services/api` consumes `@carebasket/contracts` only (never UI or browser DOM libraries); all three Vite frontend apps consume `@carebasket/contracts`, `@carebasket/ui-kit`, and `@carebasket/runtime-bridge` (`carebasket-web` also imports `@carebasket/privacy-firewall` directly for transient note redaction, FPL k-anonymization, and RFC 8785 verification).
5. **Automated Cycle & Bundle-Budget Gate:** CI executes `tsc -b tsconfig.json` (which refuses project-reference cycles at compile time), `dpdm --circular --exit-code circular:1` across `packages/*/src` and `services/api/src`, `<= 220 KB` gzipped initial bundle cap on app HTML entries (`NFR-005`), and **`<= 15 KB` gzipped** cap on `dist/bridge/bridge-actions.js` + transitive static chunks (`OPP-S3-010`).

---

## 3. Detailed Public API & Reuse Specifications

### 3.1 `@carebasket/contracts` — Single Source of Schema & Error Truth

**Package Role:** Eliminates schema drift between Express validation (`services/api`), Streamable HTTP `/mcp` handlers, Neuro SAN `website_*` / `bridge` actions, CRUSE presentations, SSE frames, and React UI stores.

#### Subpath Exports Map (`packages/contracts/package.json`)

```json
{
  "name": "@carebasket/contracts",
  "version": "1.0.0",
  "type": "module",
  "sideEffects": false,
  "exports": {
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" },
    "./common": { "types": "./dist/common.d.ts", "import": "./dist/common.js" },
    "./drugs": { "types": "./dist/drugs.d.ts", "import": "./dist/drugs.js" },
    "./pharmacy": { "types": "./dist/pharmacy.d.ts", "import": "./dist/pharmacy.js" },
    "./llm": { "types": "./dist/llm.d.ts", "import": "./dist/llm.js" },
    "./mcp": { "types": "./dist/mcp.d.ts", "import": "./dist/mcp.js" },
    "./agent-actions": { "types": "./dist/agent-actions.d.ts", "import": "./dist/agent-actions.js" },
    "./cruse": { "types": "./dist/cruse.d.ts", "import": "./dist/cruse.js" },
    "./receipt": { "types": "./dist/receipt.d.ts", "import": "./dist/receipt.js" }
  }
}
```

#### Core Exported Schemas, Static Enums & Projections

| Submodule | Exported Zod Schemas & TypeScript Types | Behavioral Invariants Enforced |
|---|---|---|
| `common` | `UuidV4Schema`, `RxCuiSchema` (`^\d{2,12}$`), `AllowedQuantitySchema` (`30 \| 60 \| 90`), `ErrorCodeSchema` (incl. `PIN_INVALID`, `PHARMACIST_TOKEN_MISSING`, `PHARMACIST_TOKEN_INVALID`), `ErrorEnvelopeSchema`, `SEEDED_CATALOG_RXCUIS`, `SEEDED_INVENTORY_RXCUIS` | Rejects unknown keys (`.strict()`); canonical `ErrorEnvelope` carries `code`, `message`, `correlationId`, optional `details`, optional `currentResource`; static `SEEDED_*_RXCUIS` tuples allow `site-actions.ts` / `write-window.ts` JSON Schema enums to compile without reading React DOM mount state (`OPP-S3-003`). |
| `drugs` | `AllergyClassTagSchema`, `FplBracketSchema` (`FplBracket`: `FPL_UNDER_135`..`FPL_OVER_400`), `InsuranceTierSchema` (`InsuranceTier`), `DrugCatalogItemDtoSchema`, `DrugSearchResponseDtoSchema`, `EquivalenceResponseDtoSchema`, `SubsidyEvaluateRequestSchema`, `SubsidyEvaluateResponseDtoSchema`, `SubsidyProgramDtoSchema` | `SubsidyEvaluateRequestSchema` uses `.strict()` so passing `household_income` or PII keys fails immediately with `400 VALIDATION_ERROR` (`ISO-09`); caps `rxcuis` (`1..15`, plus `1..6` helper `AiFederatedRxcuiListSchema`). |
| `pharmacy` | `QuoteRequestSchema`, `QuoteResponseSchema`, `CreateReservationRequestSchema`, `ReservationReceiptSchema` (`GL-XXXXXXXX`), `PublicBoardEntrySchema` (`GL-****XX`), `StageReadyRequestSchema`, `UpdateHoldStatusRequestSchema` (supports `PICKUP_PIN` vs `PHARMACIST_OVERRIDE` + optional `action: "UNLOCK_PIN_LOCKOUT"`), `IdempotencyLookupResponseSchema` (`IdempotencyLookupResponse`), `SseSnapshotPayloadSchema`, `SseReservationEventSchema`, `SseInventoryEventSchema` | `CreateReservationRequestSchema` applies `.superRefine()` rejecting duplicate `rxcui` lines (`OPP-S1-007`), enforces `pickupPin: /^\d{4}$/`, optional `counterInitials: /^[A-Z]{2,3}$/`, and isolates `PublicBoardEntrySchema` (`boardEntryId` + `maskedCode`) from `ReservationReceiptSchema` (`reservationCode`). `IdempotencyLookupResponseSchema` models the exact discriminated union (`found: true` \| `found: false, pending: true` \| `found: false, pending: false`). |
| `llm` | `CanonicalLlmModelSchema` (`z.literal("alibaba/qwen3.8-flash")`), `LlmChatCompletionRequestSchema`, `ModelAliasProviderSchema`, `MODEL_ALIAS_MAP` | Caps `messages` at `<= 32` entries (`OPP-S1-006`) and clamps `max_tokens <= 1200`; exports typed `MODEL_ALIAS_MAP` (`alibaba/qwen3.8-flash` -> `qwen/qwen3.8-flash` / `gemini-2.5-flash`). |
| `mcp` | `JsonRpcRequestSchema`, `JsonRpcResponseSchema`, `CivicRxLookupEquivalenceInputSchema`, `CivicRxNadacQuoteInputSchema`, `CivicRxMatchSubsidiesInputSchema` | Strictly validates Streamable HTTP JSON-RPC 2.0 (`2025-03-26`) payloads across both Express `/mcp` and `civicrx-web` proxy routes. |
| `agent-actions` | `WorkspaceStatePublicOutputSchema` (`greenleafHold` masked to `GL-****XX`!), `UpsertMedicationBasketInputSchema`, `ApplySavingsPlanInputSchema` (`orangeBookRating: z.literal("AB")`), `CompileDoctorPacketInputSchema`, `CheckStockAndPriceInputSchema`, `ReservePickupBasketInputSchema` (optional `clientAttemptId` on LLM side, mandatory after `@carebasket/runtime-bridge` injection), `WebsiteActionResultSchema` (`WebsiteActionResult<T>`), `StagedDiffSummarySchema`, `PendingDiffProposalSchema`, `DiffDecisionSchema` | Ensures 100% contract parity between `agent-manifest.json`, `site-actions.ts`, `bridge-actions.ts`, `write-window.ts`, and `tests/agentified.test.mjs`. |
| `cruse` | `CruseChoiceComponentSchema`, `CruseReportComponentSchema`, `CruseTableComponentSchema`, `CruseFormFieldSchema`, `CruseFormComponentSchema`, `CrusePresentationSchema`, `SanitizedCrusePresentationSchema` (`SanitizedCrusePresentation`) | Strict Zod `.strict()` contracts for React 19 JSX rendering and `CruseFormSanitizer` filtering (`OPP-S3-009`), preventing unvalidated runtime JSON injection into `CopilotCrusePanel.tsx`. |
| `receipt` | `ConsentDecisionSchema` (`ALLOW` \| `ALWAYS` \| `DECLINE` \| `TIMEOUT_SKIPPED` \| `BLOCKED_LOCAL`), `PrivacyLedgerEntrySchema` (`PrivacyLedgerEntry`), `SignedPrivacyReceiptSchema` (`SignedPrivacyReceipt`) | Provides deterministic canonical typing consumed by `JcsReceiptSigner` and `DoctorActionPacketView`. |

---

### 3.2 `@carebasket/privacy-firewall` — Drop-In Zero-Dependency Browser Privacy Guard

**Package Role:** Strictly zero-runtime-dependency (`"dependencies": {}`) browser security engine enforcing `SEC-001`, `FR-002`, `FR-003`, `FR-009`, `PRIV-002`, `PRIV-003`, `PRIV-006`, `PRIV-008`, `OPP-S1-003`, `OPP-S1-009`, `OPP-S1-011`, and `OPP-S2-010`. Uses standard ES modules + native Web Crypto (`crypto.subtle`) so ANY Open Agentic Website can install it without downloading `zod` or workspace monorepo internals.

#### Public Export Signatures (`packages/privacy-firewall/src/index.ts`)

```ts
// Zero runtime dependencies! Type-only structural parity verified in devDependencies tests against @carebasket/contracts.
export type FirewallFplBracket =
  | "FPL_UNDER_135"
  | "FPL_135_150"
  | "FPL_150_250"
  | "FPL_250_400"
  | "FPL_OVER_400";

export type FirewallInsuranceTier =
  | "UNINSURED_CASH"
  | "MEDICARE_PART_D"
  | "COMMERCIAL_HIGH_DEDUCTIBLE"
  | "MEDICAID_STATE";

export interface FirewallSlyDataSnapshot {
  readonly householdIncomeUsd: number;
  readonly householdSize: number;
  readonly insuranceTier: FirewallInsuranceTier;
  readonly allergies: ReadonlyArray<string>;
}

export interface OutboundInspectionInput {
  readonly rawText: string;
  readonly contextJsonKeys?: ReadonlyArray<string>;
  readonly activeCatalogRxcuis: ReadonlySet<string>;
  readonly slyData: FirewallSlyDataSnapshot;
  readonly redactedPiiSpans: ReadonlyArray<string>;
}

export type OutboundInspectionDecision =
  | { readonly allowed: true; readonly charLength: number; readonly normalizedText: string }
  | {
      readonly allowed: false;
      readonly errorCode: "EGRESS_TOO_LONG" | "EGRESS_FIREWALL_BLOCKED";
      readonly message: string;
      readonly charLength: number;
      readonly matchedCategory: "LENGTH" | "INCOME" | "ALLERGY" | "REDACTED_SPAN" | "PII_REGEX";
    };

export interface PiiScanMatch {
  readonly matched: boolean;
  readonly category?: "REDACTED_SPAN" | "PII_REGEX" | "INCOME";
  readonly detail?: string;
}

export class PiiPatternScanner {
  maskClinicalDosagesAndBotanicals(text: string): string;
  scanNormalizedText(
    maskedText: string,
    slyIncomeUsd: number,
    exemptNumericTokens: ReadonlySet<string>,
    redactedPiiSpans: ReadonlyArray<string>
  ): PiiScanMatch;
}

export class CompactQueryFormatter {
  formatCompactPartnerQuery(
    target: "RXGUARD" | "CIVICRX" | "GREENLEAF",
    items: ReadonlyArray<{ rxcui?: string; ingredientDose?: string; quantity?: number }>,
    anonymized?: { fplBracket: FirewallFplBracket; insuranceTier: FirewallInsuranceTier }
  ): string;
}

export class EgressFirewallPolicy {
  static readonly MAX_REQUEST_CHARS = 140;
  constructor(scanner?: PiiPatternScanner, formatter?: CompactQueryFormatter);
  inspectOutboundText(input: OutboundInspectionInput): OutboundInspectionDecision;
  formatCompactPartnerQuery(
    target: "RXGUARD" | "CIVICRX" | "GREENLEAF",
    items: ReadonlyArray<{ rxcui?: string; ingredientDose?: string; quantity?: number }>,
    anonymized?: { fplBracket: FirewallFplBracket; insuranceTier: FirewallInsuranceTier }
  ): string;
}

export interface CatalogTermMatchable {
  readonly rxcui: string;
  readonly displayName: string;
  readonly activeIngredient: string;
  readonly brandExamples: ReadonlyArray<string>;
}

export interface TransientRedactionResult {
  readonly redactedPreview: string;
  readonly extractedPiiSpans: ReadonlyArray<string>;
  readonly matchedCatalogRxcuis: ReadonlyArray<string>;
  readonly elapsedMs: number;
}

export class ClinicalNoteRedactor {
  redactTransient(rawClipboardText: string, catalog: ReadonlyArray<CatalogTermMatchable>): TransientRedactionResult;
}

export class FplBracketNormalizer {
  computeFplBracket(householdIncomeUsd: number, householdSize: number): FirewallFplBracket;
}

export interface PrivacyLedgerEntryPayload {
  readonly seq: number;
  readonly timestampIso: string;
  readonly destinationOrigin: string;
  readonly actionOrPeerName: string;
  readonly outboundPayload: string;
  readonly withheldSlyDataFields: ReadonlyArray<string>;
  readonly consentDecision: "ALLOW" | "ALWAYS" | "DECLINE" | "TIMEOUT_SKIPPED" | "BLOCKED_LOCAL";
}

export interface SignedPrivacyReceiptPayload {
  readonly canonicalPreimage: string;
  readonly sha256Hex: string;
  readonly entryCount: number;
  readonly generatedAtIso: string;
}

export class JcsReceiptSigner {
  canonicalizeRfc8785(value: unknown): string;
  signReceipt(entries: ReadonlyArray<PrivacyLedgerEntryPayload>, subtle?: SubtleCrypto): Promise<SignedPrivacyReceiptPayload>;
  verifyReceipt(canonicalPreimage: string, expectedSha256Hex: string, subtle?: SubtleCrypto): Promise<boolean>;
}
```

#### Key Implementation Rules Inside `@carebasket/privacy-firewall`

1. **Decomposed Single-Responsibility Modules (`<= 65 LOC` each):** Splitting `PiiPatternScanner` (`src/pii-pattern-scanner.ts`), `CompactQueryFormatter` (`src/compact-query-formatter.ts`), and `EgressFirewallPolicy` (`src/egress-firewall-policy.ts`) ensures every file + its unit tests fit within `git-pr-guard.mjs` `<= 100 LOC` slices (`OPP-S3-008`).
2. **Key-Aware Numeric Income Check & Pharmacology-Safe Address Regex:**
   - Rejects any normalized payload `> 140` characters with `"EGRESS_TOO_LONG (<N>/140 chars): shorten to compact canonical format (max 6 drugs)"` so the Neuro SAN agent self-compacts cleanly prior to opening a Consent Card.
   - Walks JSON payloads structurally when `rawText` parses as JSON (preserving `contextJsonKeys` paths) OR inspects plain-text token boundaries:
     - Numeric tokens under JSON keys `rxcui`, `rxcuis`, `fromRxcui`, or `toGenericRxcui` **or** matching `activeCatalogRxcuis` are placed into `exemptNumericTokens` and skipped in `slyData.householdIncomeUsd` numeric collision checks (so `{"rxcuis":["31407"]}` passes even when `householdIncomeUsd === 31407`, satisfying `ISO-14`).
     - Any currency-prefixed token (`\$31407`, `` `$31,407` ``, `USD 31407`) or unexempted word-boundary integer `>= 1000` matching `householdIncomeUsd` blocks immediately with `EGRESS_FIREWALL_BLOCKED`.
   - `PiiPatternScanner.maskClinicalDosagesAndBotanicals` masks `\b\d+\s*(?:mg|mcg|g|ml)\s+(?:DR|ER|SR|XR|CR|IR|LA)\b` and `St\.?\s+John` prior to running street-address regex `\b\d{1,5}\s+(?:[A-Z][a-z]+\s+){1,3}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Ln|Dr|Ct)\.?\b`, preventing false positives on `"Omeprazole 20 mg DR"` and `"St John's Wort"` (`OPP-S1-003`).
   - Checks `redactedPiiSpans[]` strictly against extracted patient identifiers (`Evelyn Carter`, MRN, SSN, phone, email, address) — **never** against catalog drug names (`Metformin`, `Lisinopril`).
3. **Transient In-Memory Note Redaction (`ClinicalNoteRedactor`):**
   - Strips labeled fields (`Patient:`, `Name:`, `Caregiver:`, `Provider:`, `Dr.`), greeting/signature lines (`(?:Hi|Hello|Dear|Sincerely|Thanks),?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}`), DOBs, SSNs, MRNs, emails, phones, and addresses into `[REDACTED_<TYPE>]` within `<= 50 ms`, extracts raw spans into ephemeral `extractedPiiSpans` for transient component/session firewall checking, matches catalog names (`activeIngredient` / `brandExamples`), and drops the raw string immediately with zero storage writes (`0` bytes in `SlyDataVault`, `sly_data`, `sessionStorage`, or `localStorage`).
4. **RFC 8785 (JCS) Canonicalizer (`JcsReceiptSigner`):**
   - Recursively sorts object keys by UTF-16 code units, serializes finite numbers identically to ECMAScript `JSON.stringify`, strips `undefined` object properties, hashes UTF-8 bytes via `crypto.subtle.digest("SHA-256", ...)`, and supports 1-click client verification (`verifyReceipt`) on Doctor Action Packets.

#### Drop-In Adoption Snippet for Any External Open Agentic Website

```ts
import { EgressFirewallPolicy, JcsReceiptSigner } from "@carebasket/privacy-firewall";

const policy = new EgressFirewallPolicy();
const signer = new JcsReceiptSigner();
const activeRxcuis = new Set(["861007", "31407"]);

export function guardPartnerRequest(rawText: string, userIncome: number, allergies: string[]): void {
  const decision = policy.inspectOutboundText({
    rawText,
    activeCatalogRxcuis: activeRxcuis,
    slyData: { householdIncomeUsd: userIncome, householdSize: 2, insuranceTier: "MEDICARE_PART_D", allergies },
    redactedPiiSpans: []
  });
  if (!decision.allowed) throw new Error(`${decision.errorCode}: ${decision.message}`);
}
```

---

### 3.3 `@carebasket/runtime-bridge` — Shared Neuro SAN, Dual-Seam & Write-Window Adapter

**Package Role:** Drives Cognizant's official unmodified `public/runtime/index.js` (`boot`) + `Engine` across all three owned origins (`carebasket-web`, `civicrx-web`, `greenleaf-web`), bridging `site.ts`, `site-actions.ts`, `bridge/bridge-actions.ts`, and `bridge/write-window.ts` with vanilla Zustand stores (`store.getState()`), enforcing pre-`alwaysAllowed` `engine.requestConsent` inspection, scoped `fetch`/bridge iframe transport inspection (zero global `MessageChannel` interference with React 19), race-free per-invocation specialist write prohibition, FIFO queued diff approval, normalized CRUSE sanitization, and synchronous popup launch.

#### Subpath Exports (`packages/runtime-bridge/package.json`)

```json
{
  "name": "@carebasket/runtime-bridge",
  "version": "1.0.0",
  "type": "module",
  "sideEffects": false,
  "exports": {
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" },
    "./action-adapter": { "types": "./dist/action-adapter.d.ts", "import": "./dist/action-adapter.js" }
  }
}
```

> **Bundle-Weight Guarantee (`OPP-S3-010`):** `apps/*/src/bridge/bridge-actions.ts` and `apps/*/src/agent/site-actions.ts` import **only** `"@carebasket/runtime-bridge/action-adapter"` (plus static `import type` types or tiny plain-TS structural checks matching `@carebasket/contracts`), keeping hidden bridge iframe JS downloads `<= 15 KB` gzipped.

#### Exact Canonical Signatures (`packages/runtime-bridge/src/index.ts` & `src/action-adapter.ts`)

```ts
import type { EgressFirewallPolicy, FirewallSlyDataSnapshot } from "@carebasket/privacy-firewall";
import type { IdempotencyLookupResponse, ReservePickupBasketInput } from "@carebasket/contracts/pharmacy";
import type {
  DiffDecision,
  PendingDiffProposal,
  StagedDiffSummary,
  WebsiteActionResult
} from "@carebasket/contracts/agent-actions";
import type { SanitizedCrusePresentation } from "@carebasket/contracts/cruse";

export type OriginKey = "carebasket" | "civicrx" | "greenleaf";

export interface VanillaStoreHandle<TState> {
  getState: () => TState;
  setState: (partial: Partial<TState> | ((state: TState) => Partial<TState>)) => void;
  subscribe: (listener: (state: TState, prevState: TState) => void) => () => void;
}

// Exported from BOTH "." and "./action-adapter"
export class StoreBridgeRegistry {
  static register<TState>(originKey: OriginKey, store: VanillaStoreHandle<TState>): void;
  static get<TState>(originKey: OriginKey): VanillaStoreHandle<TState>;
}

export interface ActionConfirmItem {
  readonly action: string;
  readonly origin: string;
  readonly effect: "read" | "write" | "irreversible";
  readonly arguments: Record<string, unknown>;
}

export interface ConsentPromptPayload {
  readonly kind: string;
  readonly peerLabel: string;
  readonly peerOrigin: string;
  readonly requestText: string;
  readonly est?: { readonly totalTokens?: number; readonly costText?: string | null };
}

export interface ActionWindowPromptInfo {
  readonly peerLabel: string;
  readonly peerOrigin: string;
  readonly actionName: string;
  readonly openWindow: () => void;
}

export interface FirewallContextSnapshot {
  readonly policy: EgressFirewallPolicy;
  readonly slyData: FirewallSlyDataSnapshot;
  readonly redactedPiiSpans: ReadonlyArray<string>;
  readonly activeCatalogRxcuis: ReadonlySet<string>;
}

export interface HeadlessAgentSessionConfig {
  readonly originUrl: string;
  readonly sandboxWorkerUrl: string;
  readonly containerSelector?: string; // Defaults to "#agent-app"
  readonly frontAgentName: string;
  readonly runtimeLoader?: () => Promise<unknown>; // Defaults to dynamic import(new URL("./runtime/index.js", originUrl).href)
  readonly onConsentUi: (prompt: ConsentPromptPayload) => Promise<"allow" | "always" | "decline">;
  readonly onActionConfirm: (items: ReadonlyArray<ActionConfirmItem>) => Promise<boolean>;
  readonly onActionWindowPrompt?: (prompt: ActionWindowPromptInfo) => Promise<void>;
  readonly firewallProvider?: () => FirewallContextSnapshot;
  readonly peerGetTimeoutMs?: number; // Defaults to 6000 ms
}

export interface SanitizedTurnOutcome {
  readonly text: string;
  readonly cruse: SanitizedCrusePresentation | null;
  readonly cancelled: boolean;
}

export class EngineBootAdapter {
  boot(config: HeadlessAgentSessionConfig): Promise<unknown>;
  bindLifecycleHandlers(engine: unknown, config: HeadlessAgentSessionConfig): () => void;
  resolveInvocationAgentName(turnEvent: unknown, frontAgentName: string): string;
}

export class RuntimeSessionController {
  constructor(
    config: HeadlessAgentSessionConfig,
    bootAdapter?: EngineBootAdapter,
    cruseSanitizer?: CruseFormSanitizer
  );
  boot(): Promise<void>;
  submitTurn(promptText: string): Promise<SanitizedTurnOutcome>;
  cancelActiveTurn(): void;
  getCurrentInvocationAgent(): string;
  destroy(): void;
}

export function createHeadlessAgentSession(config: HeadlessAgentSessionConfig): RuntimeSessionController;

export class TransportEgressInterceptor {
  constructor(
    firewallProvider: () => FirewallContextSnapshot,
    excludedBypassOrigins: ReadonlyArray<string>
  );
  wrapEngineRequestConsent(
    engine: unknown,
    onUiConsent: HeadlessAgentSessionConfig["onConsentUi"]
  ): () => void;
  installScopedTransportHooks(peerGetTimeoutMs: number): () => void;
}

export function installTransportEgressHook(options: {
  engine: unknown;
  firewallProvider: () => FirewallContextSnapshot;
  onUiConsent: HeadlessAgentSessionConfig["onConsentUi"];
  peerGetTimeoutMs: number;
  excludedBypassOrigins: ReadonlyArray<string>;
}): () => void;

// Exported from BOTH "." and "./action-adapter"
export class SpecialistWriteGuard {
  constructor(frontAgentName: string, getInvocationAgent: () => string);
  checkWriteAllowed(actionName: string): { allowed: true } | { allowed: false; result: WebsiteActionResult<never> };
}

export interface CareBasketDiffStoreBridge {
  enqueueDiffProposal(proposal: PendingDiffProposal): Promise<DiffDecision>;
  recordUnknownAttempt?(attempt: { clientAttemptId: string; status: "PENDING_WINDOW" | "UNKNOWN"; startedAtIso: string }): void;
}

export class AgentWriteDiffGate {
  constructor(storeHandle: VanillaStoreHandle<CareBasketDiffStoreBridge>);
  requestApproval(proposal: PendingDiffProposal): Promise<DiffDecision>;
}

export interface StructuralValidator<TArgs> {
  parse(raw: unknown): TArgs;
}

// Exported from BOTH "." and "./action-adapter"
export function createZustandActionAdapter<TStoreState>(options: {
  originKey: OriginKey;
  frontAgentName: string;
  getInvocationAgent?: () => string;
  diffGate?: AgentWriteDiffGate;
}): {
  wrapReadAction: <TArgs, TRes>(
    validator: StructuralValidator<TArgs>,
    handler: (args: TArgs, state: TStoreState) => Promise<WebsiteActionResult<TRes>> | WebsiteActionResult<TRes>
  ) => (rawArgs: unknown) => Promise<WebsiteActionResult<TRes>>;
  wrapWriteAction: <TArgs, TRes>(
    actionName: string,
    validator: StructuralValidator<TArgs>,
    buildSummary: (args: TArgs, state: TStoreState) => StagedDiffSummary,
    handler: (args: TArgs, store: VanillaStoreHandle<TStoreState>) => Promise<WebsiteActionResult<TRes>>
  ) => (rawArgs: unknown) => Promise<WebsiteActionResult<TRes>>;
};

export class CruseFormSanitizer {
  sanitize(rawCruse: unknown): SanitizedCrusePresentation | null;
}

export interface WriteWindowLaunchParams {
  readonly greenLeafWriteUrl: string; // e.g., https://greenleaf.<domain>/bridge/reserve-popup.html
  readonly careBasketOrigin: string;
  readonly quotedTotalCents: number;
  readonly items: ReservePickupBasketInput["items"];
  readonly onPopupBlockedFallback: (retryLaunchFn: () => void) => void;
}

export type WriteWindowOutcome =
  | { readonly status: "completed"; readonly receipt: Record<string, unknown> }
  | { readonly status: "cancelled"; readonly reason: string }
  | { readonly status: "unknown"; readonly clientAttemptId: string };

export class WriteWindowLauncher {
  constructor(storeHandle: VanillaStoreHandle<CareBasketDiffStoreBridge>);
  launchSync(params: WriteWindowLaunchParams): Promise<WriteWindowOutcome>;
  pollIdempotencyStatus(apiBaseUrl: string, clientAttemptId: string): Promise<IdempotencyLookupResponse>;
}
```

#### Critical Bridge Mechanics (`OPP-S3-001`, `OPP-S3-002`, `OPP-S3-003`, `OPP-S3-005`, `OPP-S3-009`)

1. **Real `boot()` Lifecycle & OAuth/Settings Preservation (`OPP-S3-001`):**
   - `EngineBootAdapter.boot` loads Cognizant's unmodified `runtime/index.js` dynamically via `new URL("./runtime/index.js", config.originUrl).href` (injectable via `runtimeLoader` in Node 22 tests, eliminating static `/runtime/*` resolution crashes!), awaits `boot(containerSelector, { originUrl, sandboxWorkerUrl })` so OpenRouter/Otari OAuth PKCE callbacks, EU Otari gateway routing (`otk_v1_eu_`), and `[data-ns-slot="settings"]` panel rendering work identically to Cognizant `runtime/README.md`, and binds `engine.onActionConfirm`, `engine.onConsent`, and `action-transport.js`'s `setActionWindowPrompt` (`config.onActionWindowPrompt`).
   - React renders CareBasket's main Guided Visual Workspace and sanitized CRUSE JSX (`CruseFormSanitizer` + `CopilotCrusePanel`), while hiding `#ns-msgs` / mounting `[data-ns-slot="settings"]` cleanly inside the discreet *"Bring Your Own AI"* drawer (leaving `#ns-input` and `#ns-msgs` hooks intact for `AssistantMount` and `agentified.test.mjs`).
2. **Pre-`alwaysAllowed` `engine.requestConsent` + Scoped Transport Hooks (`OPP-S3-002`):**
   - **Seam 1 (`TransportEgressInterceptor.wrapEngineRequestConsent`):** Wraps `engine.requestConsent` directly *before* `engine` consults its internal `alwaysAllowed` host set (`linking.md` line 21). Even when `"Always allow"` is active for `CivicRx` or `RxGuard`, `requestConsent` executes `EgressFirewallPolicy.inspectOutboundText` first—immediately returning `"decline"` and appending a `BLOCKED_LOCAL` ledger row if `> 140` chars or PII is detected.
   - **Seam 2 (`TransportEgressInterceptor.installScopedTransportHooks`):** Wraps `window.fetch` for peer/MCP requests (`6,000 ms` `AbortController` timeout on peer GETs, inspecting `/mcp` POST JSON-RPC arguments via `contextJsonKeys`, explicitly excluding owned `llm_router.base_url` and `byok_router`) AND wraps hidden bridge `<iframe>` `postMessage` channels strictly scoped to registered bridge `peerOrigin` targets (**zero** global `MessageChannel` / `MessagePort.prototype` monkeypatching, leaving React 19's scheduler untouched!).
3. **Race-Free Per-Invocation Specialist Guard & FIFO `AgentWriteDiffGate` (`OPP-S3-002`, `OPP-S3-005`):**
   - Local `website_*` write/irreversible invocations pass sequentially through an async FIFO execution token binding the immutable `invocationAgentName` captured synchronously from the `Engine` turn/tool event (no shared mutable `activeAgentStack` raced across parallel tool calls in one LLM turn!).
   - `AgentWriteDiffGate.requestApproval` queues each `PendingDiffProposal` into `CareBasketStore.pendingDiffQueue[]` through a FIFO promise-chain mutex so two concurrent write calls (`upsert_medication_basket` + `apply_savings_plan`) present sequentially and never overwrite or hang the 90-second turn.
4. **Dual-Path `GreenLeaf` Reservation Launch (`OPP-S3-001`):**
   - **Agent Turn Path (`action-bridge.html` + `setActionWindowPrompt`):** When `carebasket_concierge` calls `reserve_pickup_basket`, `@carebasket/runtime-bridge` injects/overwrites CSPRNG `clientAttemptId = crypto.randomUUID()` into `args` and records it in `CareBasketStore.unknownOutcomeSlice`, `onActionWindowPrompt` renders the synchronous gesture button triggering Cognizant's `openWindow()` -> `bridge/action-bridge.html` `serveActionBridge` RPC -> `WriteWindow.start(args, context)`.
   - **Direct Human UI Path (`reserve-popup.html` + `WriteWindowLauncher.launchSync`):** Clicking CareBasket's non-LLM *"Reserve at GreenLeaf"* button invokes `window.open(greenLeafWriteUrl, "greenleaf-pickup-window", "noopener=no,width=560,height=720")` synchronously (`0` preceding `await`s!) against `apps/greenleaf-web/public/bridge/reserve-popup.html`, runs an origin-verified `"BRIDGE_READY"` -> `"BRIDGE_INIT"` `postMessage` exchange passing bridge-minted `clientAttemptId` into the shared `WriteWindow.start` engine, and supports `pollIdempotencyStatus(apiBaseUrl, clientAttemptId)` (`202 pending: true` aware).
5. **Normalized Identifier & Title Scanning in `CruseFormSanitizer` (`OPP-S3-009`):**
   - Normalizes field keys (`key.toLowerCase().replace(/[^a-z0-9]/g, "")`) and scans `form.title`, `field.title`, `field.description`, `field.autocomplete`, `field.format === "password"`, and `x-ui.enumLabels` against PII/PIN terms (`name`, `fullname`, `email`, `phone`, `ssn`, `mrn`, `dob`, `dateofbirth`, `address`, `pin`, `pickuppin`, `password`, `income`), blocking PII forms and bundled `irreversible` forms before React JSX renders.

---

### 3.4 `@carebasket/ui-kit` — Accessible WCAG 2.2 AA & Adaptive React 19 Components

**Package Role:** Shared presentation, accessibility, Consent Card focus management, staged diff confirmation, privacy shield, and `@media print` shells reused across `carebasket-web`, `civicrx-web`, and `greenleaf-web`. Visual palettes, typography choices, shadows, and layouts remain deferred until `/figma-design` locks `DESIGN.md`; `@carebasket/ui-kit` binds solely to semantic CSS custom properties (`tokens.css`).

> **Placeholder Hygiene Rule (`OPP-S3-011`):** Production TSX files under `packages/*` and `apps/*/src/**` MUST NEVER contain `ui-boundary.json` `warnInProductionPatterns` literals (`John Doe`, `Jane Doe`, `@example.com`, `lorem ipsum`, `Acme Corp`) — even inside `<input placeholder="...">` strings. Use synthetic safe placeholders such as `"patient-email@domain.invalid"` or `"A. Patient"` so `ui-boundary-guard.mjs` always clears with `0` warnings.

#### Semantic Token Contract (`packages/ui-kit/src/tokens.css`)

```css
/* Semantic CSS custom properties locked by /figma-design later; zero hardcoded brand hex overrides */
:root {
  --cb-surface-canvas: var(--design-surface-canvas);
  --cb-surface-card: var(--design-surface-card);
  --cb-text-primary: var(--design-text-primary);
  --cb-text-muted: var(--design-text-muted);
  --cb-accent-primary: var(--design-accent-primary);
  --cb-status-safe: var(--design-status-safe);
  --cb-status-warn: var(--design-status-warn);
  --cb-status-danger: var(--design-status-danger);
  --cb-font-size-body: 1rem;
  --cb-line-height-body: 1.5;
  --cb-hit-target-min: 44px;

  /* Cognizant agentify-website runtime slots bound semantically */
  --ns-primary: var(--cb-accent-primary);
  --ns-accent: var(--cb-accent-primary);
  --ns-bg: var(--cb-surface-canvas);
  --ns-text: var(--cb-text-primary);
}

[data-a11y-mode="LARGE_PLAIN"] {
  --cb-font-size-body: 1.25rem; /* >= 20px body scale */
  --cb-line-height-body: 1.6;
  --cb-hit-target-min: 48px;    /* >= 48x48 CSS px touch targets */
}
```

#### Exported React 19 Component APIs (`packages/ui-kit/src/index.ts`)

| Export Symbol | Props / Hook Contract | Accessibility & Responsive Invariants (`FR-005`, `FR-008`, `FR-009`, `NFR-006`, `NFR-007`) |
|---|---|---|
| `AccessibilityModeProvider` & `useAccessibilityMode()` | `{ children, defaultMode?: "STANDARD" \| "LARGE_PLAIN" }` -> `{ mode, toggleMode, isPlainEnglish }` | Sets `data-a11y-mode` on root container; persists preference purely in component/tab state (`0` server cookies). |
| `usePrefersReducedMotion()` | `() => boolean` | Subscribes to `window.matchMedia("(prefers-reduced-motion: reduce)")` cleanly, suppressing CSS/JS transitions when active. |
| `StackedCardReflow` | `{ columns, rows, renderCard, caption, tableTestId }` | Automatically renders semantic `<table>` on desktop (`>= 768px` & `STANDARD`) and switches cleanly to stacked vertical `<article>` cards when `< 768px`, `mode === "LARGE_PLAIN"`, or browser zoom `>= 150%` (`0` horizontal overflow at `375px`). |
| `ConsentCardModal` | `{ open, partnerLabel, peerOrigin, requestText, estimatedTokens, onDecision, onCancelWaitingTurn }` | Displays full un-truncated `<= 140`-char `requestText`; moves focus to modal heading only if `document.activeElement` is NOT inside an external page form input; restores original focus element on resolve (`FR-008`); includes *"Cancel Waiting Turn"* abort button (`NFR-009`). |
| `WriteDiffReviewCard` | `{ proposal, queuedCount, onApply, onDiscard }` | Renders the head item of `pendingDiffQueue[]` (plus queue depth badge when >1 proposal is queued), showing current vs proposed generic switches, NADAC savings delta, and explicit *"Apply Changes to My Basket"* vs *"Discard"* actions (`FR-006`). |
| `PrivacyShieldBadge` | `{ slyDataConfigured, ledgerEntryCount, onClearAllData }` | Shows browser-local vault indicator (`allow_sly_data: []`), 1-click *"Clear All My Data"* wipe trigger (`< 50 ms`), and receipt count badge. |
| `PrintableActionPacketShell` | `{ title, generatedAtIso, canonicalPreimage, sha256Hex, onVerifySeal, children }` | Enforces clean `@media print` Letter/A4 pagination, renders inspectable RFC 8785 preimage block, and wires 1-click *"Verify SHA-256 Seal"* check (`FR-009`). |

---

## 4. Cross-Origin Reuse Matrix, Versioning, Test Doubles & Simplicity Guardrails

### 4.1 Workspace Package Reuse Matrix

| Shared Symbol / Package | `carebasket-web` (Origin 1) | `civicrx-web` (Origin 2) | `greenleaf-web` (Origin 3) | `services/api` | External Peers |
|---|---|---|---|---|---|
| **`@carebasket/contracts`** | Zod validation for UI fetches, store slices, CRUSE schemas, and static RxCUI catalogs | Zod validation for `DrugExplorer`, `/mcp` client, static catalogs | Zod validation for store fetches, SSE payloads, quotes, `write-window` | 100% HTTP/MCP/SSE boundary validation & error codes | Dev-only contract parity optional |
| **`@carebasket/privacy-firewall`** | `EgressFirewallPolicy`, `PiiPatternScanner`, `CompactQueryFormatter`, `ClinicalNoteRedactor`, `FplBracketNormalizer`, `JcsReceiptSigner` | `FplBracketNormalizer` (optional simulator helper) | `0` PII needed (read/PIN-only; validates no leak) | Unused (browser privacy stays client-side) | **Zero-dependency drop-in ESM guard for any Open Agentic Site** |
| **`@carebasket/runtime-bridge`** | Full suite (`RuntimeSessionController`, `EngineBootAdapter`, `TransportEgressInterceptor`, `DiffGate`, `CruseSanitizer`, `WriteWindowLauncher`) + `./action-adapter` for `site-actions.ts` | `RuntimeSessionController`, `CruseFormSanitizer`, plus lightweight `./action-adapter` for `site-actions.ts` & `bridge-actions.ts` | `RuntimeSessionController`, `CruseFormSanitizer`, `WriteWindowLauncher` origin validator, plus lightweight `./action-adapter` for `site-actions.ts` & `bridge-actions.ts` | Unused (Node server) | Reusable adapter pattern for React 19 + Zustand |
| **`@carebasket/ui-kit`** | All 7 primitives (`AccessibilityModeProvider`, `StackedCardReflow`, `ConsentCardModal`, `WriteDiffReviewCard`, `PrivacyShieldBadge`, `PrintableActionPacketShell`) | `AccessibilityModeProvider`, `StackedCardReflow`, `tokens.css` | `AccessibilityModeProvider`, `StackedCardReflow`, `tokens.css` (mirrored into `public/bridge/write-window.css`) | Unused | Reusable WCAG 2.2 AA tokens & modals |

### 4.2 Versioning & Lockfile Discipline (`STACK.md`)

- **Internal Workspace Links:** Every internal monorepo dependency specifies `"workspace:^"` in `package.json` (`pnpm-lock.yaml` frozen in CI via `pnpm install --frozen-lockfile`).
- **External Pinned Versions:** All third-party runtime dependencies (`react`, `react-dom`, `zustand`, `zod`, `express`, `helmet`, `mongodb`, `vite`) pin exact lockfile-resolved versions; `@latest` is prohibited across workflows, scripts, and manifests.
- **Standalone Distribution:** `@carebasket/privacy-firewall` ships **zero** runtime `dependencies` (`"dependencies": {}`), compiling clean ESM + `.d.ts` targets so external Cognizant ecosystem peers can install `@carebasket/privacy-firewall` verbatim without pulling `zod`.

### 4.3 Deterministic Test Doubles Architecture (`tests/doubles/`)

All test doubles live strictly under `<package-or-app>/tests/doubles/` (never inside `productionRoots` and never using `__mocks__` or `fixtures` path segments forbidden by `ui-boundary.json`), implementing `Layer 2` port interfaces or `runtime-bridge` interfaces deterministically for `node --test`:

| Test Suite Target | Port / Interface Doubled | Concrete Test Double Class (`tests/doubles/`) | Verification Purpose |
|---|---|---|---|
| `services/api` Unit Tests | `IDrugRepository`, `IInventoryRepository`, `IReservationRepository`, `IIdempotencyRepository`, `ITransactionManager` | `InMemoryDrugRepository`, `InMemoryInventoryRepository`, `InMemoryReservationRepository`, `InMemoryIdempotencyRepository`, `FakeTransactionManager` | Tests `ReservationHoldService`, `HoldTransactionRunner`, `IdempotencyLeaseCoordinator` (`leaseToken` fencing), `StageBoardUseCase` (transactional), `UpdateHoldStatusUseCase`, `PinLockoutService` (`403 PIN_INVALID`, non-tx `$inc`, `<= 100` prune), and `ReservationExpirySweeper` at `< 5 ms` without MongoDB. |
| `services/api` Cryptography, Proxy & Clock | `IPinHasher`, `IClock`, `IIdGenerator` | `FastDeterministicPinHasher`, `MutableTestClock`, `SequentialIdGenerator` | Verifies UTC-day salted IP-HMAC rotation inside `EdgeProxyIpResolver`, 15-min lockout windows, 24h expiry, `+72h` `purgeAt`, and `BoundedSemaphore(4)` bounds deterministically. |
| `services/api` LLM & Federal Clients | `ILlmProviderClient`, `IRxNormClient`, `IOpenFdaClient`, `ISseBroker` | `StubSseLlmClient` (simulating `: ping` stalls `> 4,000 ms`, pre-commit `502`, mid-stream truncation, client-cancel vs upstream fault), `StubFederalDrugClient`, `SpySseBroker`, `StubSseClientSink` | Verifies Two-Phase Deferred SSE Header Commit, separated `clientDisconnectSignal` vs `upstreamTimeoutSignal` breaker accounting, failover `CircuitBreaker`, `ModelAliasTranslator`, and `ISseClientSink` isolation. |
| `packages/runtime-bridge` & `apps/*` (`node --test`) | Headless `Engine` / `boot()`, `window.open`, `fetch`, bridge `<iframe>` | `StubCognizantEngine`, `StubDomActionHost`, `StubFetchDispatcher`, `StubBridgeIframeHost` | Executes Spec §6 checks (`1`–`7`), pre-`alwaysAllowed` `requestConsent` + scoped `fetch`/iframe firewall proof (`ISO-14`), race-free `SpecialistWriteGuard`, FIFO queued `AgentWriteDiffGate`, normalized `CruseFormSanitizer`, dual-path `WriteWindowLauncher`, and `6,000 ms` peer GET abort cleanly in Node 22. |

### 4.4 Ponytail Simplicity & YAGNI Guardrails

To preserve maintainability and avoid speculative enterprise bloat (`ponytail` skill rules) while strictly respecting `git-pr-guard.mjs` (`<= 100 LOC`, `<= 5` files including tests):

1. **No Reflection / Decorator IoC Frameworks:** `services/api` wires repositories, adapters, and use cases across 4 focused module builders (`container/core.ts`, `container/civicrx.ts`, `container/pharmacy.ts`, `container/llm.ts`, composed by `<= 45 LOC` `container.ts`) using pure TypeScript constructors, banning `reflect-metadata`, `inversify`, and `tsyringe`.
2. **No Generic `BaseRepository<T>` Inheritance Soup:** Each `Layer 2` repository port exposes only the exact domain queries and atomic MongoDB operations needed (for example, `IInventoryRepository.lockAndDeductBatch` vs `IReservationRepository.recordFailedPinAttemptNonTx`), avoiding leaky generic ORM abstractions that mask WiredTiger transaction and OCC predicates.
3. **No Speculative Event Bus / Saga Orchestrator:** Post-commit SSE updates use the single clean `ISseBroker` port (`SingleNodeSseBroker` on MVP `replicas: 1`). Distributed Change Streams (`watch()`) or Redis adapters remain cleanly decoupled behind `ISseBroker` until traffic exceeds `CTRL-17` scale-out triggers.
4. **No Heavy Client State Frameworks:** Vanilla Zustand (`createStore` + React `useStore`) replaces Redux Toolkit, MobX, or React Context waterfalls, enabling synchronous plain-JS access from `site-actions.ts` via `@carebasket/runtime-bridge/action-adapter` in `< 3 KB` gzipped.
5. **Rule of Three for UI Primitives:** Domain-specific screens (`CarePackSelector`, `NoteRedactorPanel`, `PickupBoardLiveView`, `DrugExplorerTable`) remain inside their owning app (`apps/*`); `@carebasket/ui-kit` holds strictly primitives shared across `>= 2` origins or mandatory WCAG/Consent/Print infrastructure.
