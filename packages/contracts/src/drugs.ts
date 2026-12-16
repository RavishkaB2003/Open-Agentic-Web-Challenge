import { z } from "zod";
import {
  GenericGroupIdSchema,
  hasUniqueStrings,
  MoneyCentsSchema,
  Ndc11Schema,
  PositiveVersionSchema,
  RxCuiSchema,
} from "./common.ts";

export const FPL_BRACKETS = ["FPL_UNDER_135", "FPL_135_150", "FPL_150_250", "FPL_250_400", "FPL_OVER_400"] as const;
export const INSURANCE_TIERS = ["UNINSURED_CASH", "MEDICARE_PART_D", "COMMERCIAL_HIGH_DEDUCTIBLE", "MEDICAID_STATE"] as const;
export const ALLERGY_CLASS_TAGS = [
  "NONE", "PENICILLIN_BETA_LACTAM", "CEPHALOSPORIN_BETA_LACTAM", "SULFONAMIDE",
  "NSAID_SALICYLATE", "STATIN", "ACE_INHIBITOR", "BETA_BLOCKER", "MACROLIDE",
] as const;
export const PRICING_UNITS = ["EA", "ML", "GM"] as const;
export const ORANGE_BOOK_RATINGS = ["AB", "NONE"] as const;
export const CARE_PACK_IDS = ["diabetes", "cardio", "respiratory", "senior"] as const;
export const PROGRAM_TYPES = ["MEDICARE_LIS", "MANUFACTURER_PAP", "STATE_SPAP"] as const;
export const CATALOG_SOURCE_MODES = ["LIVE_ENRICHED", "CACHE_HIT", "SEEDED_FALLBACK"] as const;

export const FplBracketSchema = z.enum(FPL_BRACKETS);
export const InsuranceTierSchema = z.enum(INSURANCE_TIERS);
export const AllergyClassTagSchema = z.enum(ALLERGY_CLASS_TAGS);
export const PricingUnitSchema = z.enum(PRICING_UNITS);
export const OrangeBookRatingSchema = z.enum(ORANGE_BOOK_RATINGS);
export const CarePackIdSchema = z.enum(CARE_PACK_IDS);
export const ProgramTypeSchema = z.enum(PROGRAM_TYPES);
export const CatalogSourceModeSchema = z.enum(CATALOG_SOURCE_MODES);

export const AllergyClassTagsListSchema = z
  .array(AllergyClassTagSchema)
  .min(1)
  .max(8)
  .refine(hasUniqueStrings, "Duplicate allergyClassTags are forbidden")
  .refine((tags) => (tags.includes("NONE") ? tags.length === 1 : true), 'allergyClassTags must be ["NONE"] alone or 1..8 allergen classes');

export const DrugCatalogItemSchema = z.object({
  rxcui: RxCuiSchema,
  ndc11: Ndc11Schema,
  displayName: z.string().min(2).max(160),
  activeIngredient: z.string().min(2).max(120),
  brandExamples: z.array(z.string().min(1).max(80)).max(12),
  isBrand: z.boolean(),
  orangeBookRating: OrangeBookRatingSchema,
  genericGroupId: GenericGroupIdSchema,
  pricingUnit: PricingUnitSchema,
  nadacUnitPriceCents: MoneyCentsSchema,
  typicalRetailUnitPriceCents: MoneyCentsSchema,
  defaultQty: z.union([z.literal(30), z.literal(60), z.literal(90)]),
  nadacEffectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  carePackIds: z.array(CarePackIdSchema).max(4).refine(hasUniqueStrings, "Duplicate carePackIds"),
  allergyClassTags: AllergyClassTagsListSchema,
}).strict();

export const AssistanceProgramSchema = z.object({
  programId: z.string().regex(/^[a-z0-9_-]{4,80}$/),
  programName: z.string().min(2).max(160),
  programType: ProgramTypeSchema,
  sponsorName: z.string().min(2).max(120),
  eligibleFplBrackets: z.array(FplBracketSchema).min(1).max(5).refine(hasUniqueStrings, "Duplicate FPL brackets"),
  eligibleInsuranceTiers: z.array(InsuranceTierSchema).min(1).max(4).refine(hasUniqueStrings, "Duplicate insurance tiers"),
  eligibleRxcuis: z.array(RxCuiSchema).min(1).max(60).refine(hasUniqueStrings, "Duplicate eligible RxCUIs"),
  eligibleGenericGroupIds: z.array(GenericGroupIdSchema).min(1).max(60).refine(hasUniqueStrings, "Duplicate group IDs"),
  estimatedMonthlyOutOfPocketCents: z.number().int().min(0).max(500_000),
  officialUrl: z.string().url().refine((u) => u.startsWith("https://"), "officialUrl must use https://"),
  benefitSummary: z.string().min(4).max(300),
  requiredChecklistItems: z.array(z.string().min(2).max(160)).min(1).max(10),
  version: PositiveVersionSchema,
}).strict();

export const DrugSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(80).optional(),
  carePackId: CarePackIdSchema.optional(),
  allergyClass: AllergyClassTagSchema.optional(),
  limit: z.number().int().min(1).max(50).default(20),
}).strict();

export const SubsidyEvaluateRequestSchema = z.object({
  rxcuis: z.array(RxCuiSchema).min(1).max(15).refine(hasUniqueStrings, "Duplicate rxcui values are forbidden"),
  fplBracket: FplBracketSchema,
  insuranceTier: InsuranceTierSchema,
}).strict();

export type FplBracket = z.infer<typeof FplBracketSchema>;
export type InsuranceTier = z.infer<typeof InsuranceTierSchema>;
export type AllergyClassTag = z.infer<typeof AllergyClassTagSchema>;
export type CarePackId = z.infer<typeof CarePackIdSchema>;
export type ProgramType = z.infer<typeof ProgramTypeSchema>;
export type CatalogSourceMode = z.infer<typeof CatalogSourceModeSchema>;
export type DrugCatalogItemDto = z.infer<typeof DrugCatalogItemSchema>;
export type AssistanceProgramDto = z.infer<typeof AssistanceProgramSchema>;
export type SubsidyEvaluateRequest = z.infer<typeof SubsidyEvaluateRequestSchema>;
