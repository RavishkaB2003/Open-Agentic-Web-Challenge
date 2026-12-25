import type { FplBracket, InsuranceTier } from "@carebasket/contracts/drugs";
import type { ReservationReceiptDto } from "@carebasket/contracts/pharmacy";
import type { PrivacyLedgerEntry } from "@carebasket/contracts/receipt";
import type { PendingDiffProposal, UnknownHoldAttemptState } from "@carebasket/runtime-bridge";
import { computeFplBracket } from "@carebasket/privacy-firewall";

export interface BasketItem { rxcui: string; quantity: 30 | 60 | 90; }

export interface SlyDataVaultState {
  householdIncomeUsd: number | null;
  householdSize: number;
  insuranceTier: InsuranceTier;
  allergies: ReadonlyArray<string>;
  redactedPiiSpans: ReadonlyArray<string>;
}

export interface ComparisonSnapshot {
  switches: ReadonlyArray<{ fromRxcui: string; toRxcui: string }>;
  matchedProgramIds: ReadonlyArray<string>;
  quotedTotalCents: number;
  updatedAtIso: string;
}

export interface CareBasketState {
  basketVersion: number;
  basketItems: ReadonlyArray<BasketItem>;
  slyVault: SlyDataVaultState;
  comparisonResults: ComparisonSnapshot | null;
  pendingDiffQueue: ReadonlyArray<PendingDiffProposal>;
  unknownOutcomeSlice: UnknownHoldAttemptState;
  privateReceipt: ReservationReceiptDto | null;
  privacyLedger: ReadonlyArray<PrivacyLedgerEntry>;
  accessibilityMode: "STANDARD" | "LARGE_PLAIN";
  deriveFplBracket: () => FplBracket;
  setSlyProfile: (patch: Partial<SlyDataVaultState>) => void;
  setBasketItems: (items: ReadonlyArray<BasketItem>) => void;
  setComparisonResults: (snapshot: ComparisonSnapshot | null) => void;
  setPrivateReceipt: (receipt: ReservationReceiptDto | null) => void;
  appendPrivacyLedgerEntry: (entry: PrivacyLedgerEntry) => void;
  setAccessibilityMode: (mode: "STANDARD" | "LARGE_PLAIN") => void;
  wipeAllLocalData: () => void;
}

export function createInitialCareBasketData() {
  return {
    basketVersion: 1,
    basketItems: [] as ReadonlyArray<BasketItem>,
    slyVault: { householdIncomeUsd: null, householdSize: 1, insuranceTier: "UNINSURED_CASH" as InsuranceTier, allergies: [] as ReadonlyArray<string>, redactedPiiSpans: [] as ReadonlyArray<string> },
    comparisonResults: null as ComparisonSnapshot | null,
    pendingDiffQueue: [] as ReadonlyArray<PendingDiffProposal>,
    unknownOutcomeSlice: { clientAttemptId: null, status: "idle" as const, updatedAtIso: new Date(0).toISOString() },
    privateReceipt: null as ReservationReceiptDto | null,
    privacyLedger: [] as ReadonlyArray<PrivacyLedgerEntry>,
    accessibilityMode: "STANDARD" as const,
  };
}

export function computeVaultFplBracket(vault: SlyDataVaultState): FplBracket {
  if (vault.householdIncomeUsd === null || !Number.isFinite(vault.householdIncomeUsd)) return "FPL_OVER_400";
  return computeFplBracket(vault.householdIncomeUsd, vault.householdSize);
}
