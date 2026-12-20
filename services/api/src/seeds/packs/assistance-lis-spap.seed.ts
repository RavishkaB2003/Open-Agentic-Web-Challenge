import type { FplBracket, InsuranceTier, ProgramType } from "@carebasket/contracts/drugs";

export interface AssistanceSeedDoc {
  programId: string; programName: string; programType: ProgramType; sponsorName: string;
  eligibleRxcuis: string[]; eligibleGenericGroupIds: string[];
  eligibleFplBrackets: FplBracket[]; eligibleInsuranceTiers: InsuranceTier[];
  estimatedMonthlyOutOfPocketCents: number; benefitSummary: string; officialUrl: string;
  requiredChecklistItems: string[]; ruleEffectiveDate: string; version: number; schemaVersion: number;
}

const PART_D_RXCUIS = [
  "861007", "861004", "310488", "1545664", "2200658", "1488569", "1486977", "2709603", "665036", "617310",
  "617318", "314076", "104377", "197361", "212549", "979492", "200032", "866436", "859747", "859749",
  "1364447", "855332", "309362", "200224", "153892", "997420", "997422", "198145", "1091839", "1091843",
  "308460", "892246", "966250", "198051", "310429", "310431", "308191", "309114", "198335", "152695", "197806", "966222",
];
const PART_D_GROUPS = [
  "GRP-METFORMIN-500MG-TAB", "GRP-METFORMIN-1000MG-TAB", "GRP-GLIPIZIDE-10MG-TAB", "GRP-EMPAGLIFLOZIN-10MG",
  "GRP-SEMAGLUTIDE-7MG-TAB", "GRP-DAPAGLIFLOZIN-10MG", "GRP-SITAGLIPTIN-100MG", "GRP-ATORVASTATIN-20MG-TAB",
  "GRP-LISINOPRIL-10MG-TAB", "GRP-AMLODIPINE-5MG-TAB", "GRP-LOSARTAN-50MG-TAB", "GRP-CARVEDILOL-12-5MG",
  "GRP-METOPROLOL-ER-50MG", "GRP-ROSUVASTATIN-10MG", "GRP-APIXABAN-5MG-TAB", "GRP-WARFARIN-5MG-TAB",
  "GRP-CLOPIDOGREL-75MG", "GRP-MONTELUKAST-10MG", "GRP-FEXOFENADINE-180MG", "GRP-PREDNISONE-10MG",
  "GRP-ROFLUMILAST-500MCG", "GRP-AZITHROMYCIN-250MG", "GRP-LEVOTHYROXINE-100MCG", "GRP-LEVOTHYROXINE-75MCG",
  "GRP-OMEPRAZOLE-20MG-DR", "GRP-FUROSEMIDE-20MG", "GRP-GABAPENTIN-300MG", "GRP-AMOXICILLIN-500MG",
  "GRP-CEPHALEXIN-500MG", "GRP-SMX-TMP-800-160", "GRP-MELOXICAM-15MG", "GRP-IBUPROFEN-600MG",
];
const SENIOR_SPAP_RXCUIS = [
  "861007", "861004", "310488", "1545664", "1488569", "2709603", "617310", "314076", "197361", "979492",
  "200032", "866436", "859747", "1364447", "855332", "309362", "200224", "997420", "198145", "1091839",
  "892246", "198051", "310429", "310431", "152695", "966222",
];
const SENIOR_SPAP_GROUPS = [
  "GRP-METFORMIN-500MG-TAB", "GRP-METFORMIN-1000MG-TAB", "GRP-GLIPIZIDE-10MG-TAB", "GRP-EMPAGLIFLOZIN-10MG",
  "GRP-DAPAGLIFLOZIN-10MG", "GRP-SITAGLIPTIN-100MG", "GRP-ATORVASTATIN-20MG-TAB", "GRP-LISINOPRIL-10MG-TAB",
  "GRP-AMLODIPINE-5MG-TAB", "GRP-LOSARTAN-50MG-TAB", "GRP-CARVEDILOL-12-5MG", "GRP-METOPROLOL-ER-50MG",
  "GRP-ROSUVASTATIN-10MG", "GRP-APIXABAN-5MG-TAB", "GRP-WARFARIN-5MG-TAB", "GRP-CLOPIDOGREL-75MG",
  "GRP-MONTELUKAST-10MG", "GRP-FEXOFENADINE-180MG", "GRP-PREDNISONE-10MG", "GRP-ROFLUMILAST-500MCG",
  "GRP-LEVOTHYROXINE-100MCG", "GRP-OMEPRAZOLE-20MG-DR", "GRP-FUROSEMIDE-20MG", "GRP-GABAPENTIN-300MG",
  "GRP-MELOXICAM-15MG", "GRP-LEVOTHYROXINE-75MCG",
];

export const ASSISTANCE_LIS_SPAP_SEEDS: ReadonlyArray<AssistanceSeedDoc> = [
  {
    programId: "medicare-lis-full-2026", programName: "Medicare Part D Full Extra Help (Low-Income Subsidy)", programType: "MEDICARE_LIS",
    sponsorName: "U.S. Social Security Administration & CMS", eligibleRxcuis: PART_D_RXCUIS, eligibleGenericGroupIds: PART_D_GROUPS,
    eligibleFplBrackets: ["FPL_UNDER_135"], eligibleInsuranceTiers: ["MEDICARE_PART_D"], estimatedMonthlyOutOfPocketCents: 510,
    benefitSummary: "Caps Part D covered generic fills near USD 5.10 and brand fills near USD 12.65 with zero deductible.",
    officialUrl: "https://www.ssa.gov/medicare/part-d-extra-help",
    requiredChecklistItems: ["Confirm active Medicare Part A or Part B enrollment", "Verify household income falls under 135% Federal Poverty Level", "Submit SSA Form SSA-1020 online at ssa.gov/medicare/part-d-extra-help"],
    ruleEffectiveDate: "2026-01-01", version: 2, schemaVersion: 1,
  },
  {
    programId: "medicare-lis-partial-2026", programName: "Medicare Part D Partial Extra Help (135%-150% FPL)", programType: "MEDICARE_LIS",
    sponsorName: "U.S. Social Security Administration & CMS", eligibleRxcuis: PART_D_RXCUIS, eligibleGenericGroupIds: PART_D_GROUPS,
    eligibleFplBrackets: ["FPL_135_150"], eligibleInsuranceTiers: ["MEDICARE_PART_D"], estimatedMonthlyOutOfPocketCents: 1265,
    benefitSummary: "Reduces Part D premiums and caps covered fills near USD 12.65 for beneficiaries between 135% and 150% FPL.",
    officialUrl: "https://www.medicare.gov/basics/costs/help/pharmaceutical-assistance-program",
    requiredChecklistItems: ["Confirm active Medicare Part D card", "Verify household income is at or below 150% FPL", "Submit SSA Form SSA-1020 online"],
    ruleEffectiveDate: "2026-01-01", version: 1, schemaVersion: 1,
  },
  {
    programId: "medicaid-state-statutory-copay", programName: "State Medicaid Statutory Pharmacy Benefit", programType: "STATE_SPAP",
    sponsorName: "State Medicaid Pharmacy Benefit", eligibleRxcuis: PART_D_RXCUIS, eligibleGenericGroupIds: PART_D_GROUPS,
    eligibleFplBrackets: ["FPL_UNDER_135", "FPL_135_150"], eligibleInsuranceTiers: ["MEDICAID_STATE"], estimatedMonthlyOutOfPocketCents: 400,
    benefitSummary: "Caps preferred formulary outpatient prescriptions at statutory Medicaid copays of USD 4.00 or less.",
    officialUrl: "https://www.medicaid.gov/medicaid/prescription-drugs/index.html",
    requiredChecklistItems: ["Confirm active state Medicaid member ID", "Present participating preferred generic prescription at counter"],
    ruleEffectiveDate: "2026-01-01", version: 1, schemaVersion: 1,
  },
  {
    programId: "state-spap-senior-rx-relief", programName: "State Senior Pharmaceutical Assistance Program (SPAP)", programType: "STATE_SPAP",
    sponsorName: "State Pharmaceutical Assistance Program", eligibleRxcuis: SENIOR_SPAP_RXCUIS, eligibleGenericGroupIds: SENIOR_SPAP_GROUPS,
    eligibleFplBrackets: ["FPL_135_150", "FPL_150_250"], eligibleInsuranceTiers: ["MEDICARE_PART_D", "UNINSURED_CASH"], estimatedMonthlyOutOfPocketCents: 1500,
    benefitSummary: "Provides state senior Rx copay relief capping eligible chronic maintenance refills near USD 15.00 per fill.",
    officialUrl: "https://www.medicare.gov/plan-compare/#/pharmaceutical-assistance-program",
    requiredChecklistItems: ["Confirm state age and residency eligibility", "Provide Medicare Part D card or uninsured attestation"],
    ruleEffectiveDate: "2026-01-01", version: 1, schemaVersion: 1,
  },
];
