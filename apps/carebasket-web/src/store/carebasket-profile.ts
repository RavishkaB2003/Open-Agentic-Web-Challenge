import type { FplBracket, InsuranceTier } from "@carebasket/contracts/drugs";
import { careBasketStore } from "./carebasket.store.ts";

export interface HouseholdProfileView {
  householdSize: number;
  annualIncomeUsd: number;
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

export function getHouseholdProfileView(): HouseholdProfileView {
  const s = careBasketStore.getState();
  const hasSaved = s.slyVault.householdIncomeUsd !== null;
  const householdSize = hasSaved ? s.slyVault.householdSize : 2;
  const annualIncomeUsd = hasSaved ? s.slyVault.householdIncomeUsd! : 32000;
  const cov = COVERAGE_OPTIONS.find((c) => c.tier === s.slyVault.insuranceTier)?.label ?? "Uninsured / Cash";
  const allergies = hasSaved
    ? s.slyVault.allergies.map((t) => ALLERGY_OPTIONS.find((a) => a.tag === t)?.label ?? "None")
    : ["Penicillin"];
  const povertyLevelLabel = hasSaved ? BRACKET_LABELS[s.deriveFplBracket()] : "150%–250% Poverty Level";
  return { householdSize, annualIncomeUsd, coverageLabel: cov, povertyLevelLabel, allergies: allergies.length ? allergies : ["None"] };
}

export function saveHouseholdProfileView(input: { householdSize: number; annualIncomeUsd: number; coverageLabel: string; allergies: string[] }): HouseholdProfileView {
  const size = Math.max(1, Math.min(12, Math.round(input.householdSize || 1)));
  const income = Math.max(0, Math.min(500_000, Math.round(input.annualIncomeUsd || 0)));
  const tier = COVERAGE_OPTIONS.find((c) => c.label === input.coverageLabel)?.tier ?? "UNINSURED_CASH";
  const cleanAllergies = input.allergies.filter((a) => a !== "None");
  const tags = cleanAllergies.length === 0
    ? ["NONE"]
    : cleanAllergies.map((label) => ALLERGY_OPTIONS.find((a) => a.label === label)?.tag ?? "NONE").filter((t) => t !== "NONE");
  careBasketStore.getState().setSlyProfile({ householdSize: size, householdIncomeUsd: income, insuranceTier: tier, allergies: tags.length ? tags : ["NONE"] });
  return getHouseholdProfileView();
}
