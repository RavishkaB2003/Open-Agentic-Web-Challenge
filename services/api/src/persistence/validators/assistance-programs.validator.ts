import type { Document } from "mongodb";

export const ASSISTANCE_PROGRAMS_COLLECTION = "assistance_programs" as const;

export const assistanceProgramsValidator: Document = {
  $jsonSchema: {
    bsonType: "object",
    additionalProperties: false,
    required: [
      "programId", "programName", "programType", "sponsorName",
      "eligibleRxcuis", "eligibleGenericGroupIds", "eligibleFplBrackets",
      "eligibleInsuranceTiers", "estimatedMonthlyOutOfPocketCents",
      "benefitSummary", "officialUrl", "requiredChecklistItems",
      "ruleEffectiveDate", "version", "schemaVersion",
    ],
    properties: {
      _id: { bsonType: "objectId" },
      programId: { bsonType: "string", pattern: "^[a-z0-9_-]{4,80}$" },
      programName: { bsonType: "string", minLength: 3, maxLength: 160 },
      programType: { bsonType: "string", enum: ["MEDICARE_LIS", "MANUFACTURER_PAP", "STATE_SPAP"] },
      sponsorName: { bsonType: "string", minLength: 2, maxLength: 120 },
      eligibleRxcuis: { bsonType: "array", maxItems: 100, uniqueItems: true, items: { bsonType: "string", pattern: "^[0-9]{2,12}$" } },
      eligibleGenericGroupIds: { bsonType: "array", maxItems: 50, uniqueItems: true, items: { bsonType: "string", pattern: "^GRP-[A-Z0-9-]{3,80}$" } },
      eligibleFplBrackets: {
        bsonType: "array", minItems: 1, maxItems: 5, uniqueItems: true,
        items: { bsonType: "string", enum: ["FPL_UNDER_135", "FPL_135_150", "FPL_150_250", "FPL_250_400", "FPL_OVER_400"] },
      },
      eligibleInsuranceTiers: {
        bsonType: "array", minItems: 1, maxItems: 4, uniqueItems: true,
        items: { bsonType: "string", enum: ["UNINSURED_CASH", "MEDICARE_PART_D", "COMMERCIAL_HIGH_DEDUCTIBLE", "MEDICAID_STATE"] },
      },
      estimatedMonthlyOutOfPocketCents: { bsonType: "int", minimum: 0, maximum: 500000 },
      benefitSummary: { bsonType: "string", minLength: 10, maxLength: 400 },
      officialUrl: { bsonType: "string", pattern: "^https://.{5,240}$" },
      requiredChecklistItems: { bsonType: "array", minItems: 1, maxItems: 10, items: { bsonType: "string", minLength: 5, maxLength: 240 } },
      ruleEffectiveDate: { bsonType: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
      version: { bsonType: "int", minimum: 1, maximum: 10000 },
      schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 },
    },
  },
};
