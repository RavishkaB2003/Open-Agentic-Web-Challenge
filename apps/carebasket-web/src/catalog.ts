import type { CarePackOption, SavingsLine } from "./types";

export const CARE_PACKS: readonly CarePackOption[] = [
  { id: "diabetes", title: "Type 2 Diabetes", meds: "5 meds", estSave: "~$268/mo" },
  { id: "heart", title: "Heart & BP", meds: "6 meds", estSave: "~$184/mo" },
  { id: "asthma", title: "Asthma & Allergy", meds: "5 meds", estSave: "~$162/mo" },
  { id: "senior", title: "Senior Multi-Med", meds: "6 meds", estSave: "~$310/mo" },
];

export const DEFAULT_CARE_PACK_LINES: readonly SavingsLine[] = [
  {
    id: "atorva-20",
    brand: "Lipitor 20 mg",
    generic: "Atorvastatin 20 mg",
    subtitle: "FDA-Approved Generic • Public Price Guide",
    brandCents: 21400,
    lowCents: 760,
    allergyClass: "Statin",
  },
  {
    id: "metfor-500",
    brand: "Glucophage XR 500 mg",
    generic: "Metformin ER 500 mg",
    subtitle: "FDA-Approved Generic • Public Price Guide",
    brandCents: 6800,
    lowCents: 620,
    allergyClass: "Biguanide",
  },
  {
    id: "januvia-100",
    brand: "Januvia 100 mg (Brand)",
    generic: "Merck Helps Co-Pay Assistance",
    subtitle: "Free Medication Match • 150%–250% Poverty Level",
    brandCents: 54000,
    lowCents: 0,
    allergyClass: "DPP-4",
    isCopayHelp: true,
  },
];

export const PERMISSION_PREVIEW_TEXT =
  "Check generic prices & savings programs for Lipitor 20mg and Glucophage XR 500mg (150%-250% income level, uninsured)";
