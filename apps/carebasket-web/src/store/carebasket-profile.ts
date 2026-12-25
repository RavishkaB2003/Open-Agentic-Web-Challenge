import type { FplBracket, InsuranceTier } from "@carebasket/contracts/drugs";
import { redactClinicalNoteTransient, type CatalogDrugMatcher } from "@carebasket/privacy-firewall";
import { DEFAULT_CARE_PACK_LINES } from "../catalog.ts";
import { careBasketStore } from "./carebasket.store.ts";

export interface HouseholdProfileView {
  hasSaved: boolean;
  householdSize: number;
  annualIncomeUsd: number | null;
  coverageLabel: string;
  povertyLevelLabel: string;
  allergies: string[];
}

export const COVERAGE_OPTIONS = [
  { label: "Uninsured / Cash", tier: "UNINSURED_CASH" as InsuranceTier },
  { label: "Medicare Part D", tier: "MEDICARE_PART_D" as InsuranceTier },
  { label: "High-Deductible Plan", tier: "COMMERCIAL_HIGH_DEDUCTIBLE" as InsuranceTier },
  { label: "State Medicaid", tier: "MEDICAID_STATE" as InsuranceTier },
] as const;

export const ALLERGY_OPTIONS = [
  { label: "None", tag: "NONE" },
  { label: "Penicillin", tag: "PENICILLIN_BETA_LACTAM" },
  { label: "Sulfa", tag: "SULFONAMIDE" },
  { label: "NSAID", tag: "NSAID_SALICYLATE" },
  { label: "Statin", tag: "STATIN" },
  { label: "ACE Inhibitor", tag: "ACE_INHIBITOR" },
] as const;

const BRACKET_LABELS: Record<FplBracket, string> = {
  FPL_UNDER_135: "Under 135% Poverty Level",
  FPL_135_150: "135%–150% Poverty Level",
  FPL_150_250: "150%–250% Poverty Level",
  FPL_250_400: "250%–400% Poverty Level",
  FPL_OVER_400: "Over 400% Poverty Level",
};

const NOTE_MATCHERS: CatalogDrugMatcher[] = DEFAULT_CARE_PACK_LINES.map((m) => ({
  rxcui: m.id,
  displayName: m.generic,
  matchTerms: [m.brand.split(" ")[0] ?? m.brand, m.generic.split(" ")[0] ?? m.generic, m.brand, m.generic],
}));

export function getHouseholdProfileView(): HouseholdProfileView {
  const s = careBasketStore.getState();
  const hasSaved = s.slyVault.householdIncomeUsd !== null;
  const cov = COVERAGE_OPTIONS.find((c) => c.tier === s.slyVault.insuranceTier)?.label ?? "Uninsured / Cash";
  const mapped: string[] = [];
  for (const tag of s.slyVault.allergies) {
    const label = ALLERGY_OPTIONS.find((a) => a.tag === tag)?.label;
    if (label && label !== "None") mapped.push(label);
  }
  return {
    hasSaved,
    householdSize: s.slyVault.householdSize,
    annualIncomeUsd: s.slyVault.householdIncomeUsd,
    coverageLabel: cov,
    povertyLevelLabel: hasSaved ? BRACKET_LABELS[s.deriveFplBracket()] : "Standard Pricing",
    allergies: mapped.length > 0 ? mapped : ["None"],
  };
}

export function saveHouseholdProfileView(input: { householdSize: number; annualIncomeUsd: number | null; coverageLabel: string; allergies: string[] }): HouseholdProfileView {
  const size = Math.max(1, Math.min(12, Math.round(input.householdSize || 1)));
  const income = input.annualIncomeUsd === null || !Number.isFinite(input.annualIncomeUsd)
    ? null
    : Math.max(0, Math.min(500_000, Math.round(input.annualIncomeUsd)));
  const tier = COVERAGE_OPTIONS.find((c) => c.label === input.coverageLabel)?.tier ?? "UNINSURED_CASH";
  const cleanAllergies = input.allergies.filter((a) => a !== "None");
  const tags = cleanAllergies.length === 0
    ? ["NONE"]
    : cleanAllergies.map((label) => ALLERGY_OPTIONS.find((a) => a.label === label)?.tag ?? "NONE").filter((t) => t !== "NONE");
  careBasketStore.getState().setSlyProfile({ householdSize: size, householdIncomeUsd: income, insuranceTier: tier, allergies: tags.length ? tags : ["NONE"] });
  return getHouseholdProfileView();
}

export function redactDoctorNoteLocally(rawNote: string): { redacted: string; foundMeds: string[]; blockedPii: boolean } {
  const res = redactClinicalNoteTransient(rawNote, NOTE_MATCHERS);
  const prev = careBasketStore.getState().slyVault.redactedPiiSpans;
  const merged = [...new Set([...prev, ...res.redactedPiiSpans])].slice(0, 64);
  careBasketStore.getState().setSlyProfile({ redactedPiiSpans: merged });
  return { redacted: res.redactedPreview, foundMeds: [...res.matchedRxcuis], blockedPii: res.redactedPiiSpans.length > 0 };
}
