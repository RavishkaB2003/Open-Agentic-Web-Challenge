import type { Document } from "mongodb";

export const DRUGS_NADAC_COLLECTION = "drugs_nadac" as const;

export const drugsNadacValidator: Document = {
  $jsonSchema: {
    bsonType: "object",
    additionalProperties: false,
    required: [
      "rxcui", "ndc11", "displayName", "activeIngredient", "brandExamples",
      "strength", "doseForm", "isBrand", "orangeBookRating", "genericGroupId",
      "nadacUnitPriceCents", "typicalRetailUnitPriceCents", "pricingUnit",
      "nadacEffectiveDate", "defaultQty", "carePackIds", "allergyClassTags",
      "searchTokens", "schemaVersion",
    ],
    properties: {
      _id: { bsonType: "objectId" },
      rxcui: { bsonType: "string", pattern: "^[0-9]{2,12}$" },
      ndc11: { bsonType: "string", pattern: "^[0-9]{11}$" },
      displayName: { bsonType: "string", minLength: 3, maxLength: 160 },
      activeIngredient: { bsonType: "string", minLength: 2, maxLength: 120 },
      brandExamples: { bsonType: "array", minItems: 0, maxItems: 10, items: { bsonType: "string", minLength: 2, maxLength: 80 } },
      strength: { bsonType: "string", minLength: 1, maxLength: 64 },
      doseForm: { bsonType: "string", minLength: 2, maxLength: 64 },
      isBrand: { bsonType: "bool" },
      orangeBookRating: { bsonType: "string", enum: ["AB", "NONE"] },
      genericGroupId: { bsonType: "string", pattern: "^GRP-[A-Z0-9-]{3,80}$" },
      nadacUnitPriceCents: { bsonType: "int", minimum: 0, maximum: 10000000 },
      typicalRetailUnitPriceCents: { bsonType: "int", minimum: 0, maximum: 10000000 },
      pricingUnit: { bsonType: "string", enum: ["EA", "ML", "GM"] },
      nadacEffectiveDate: { bsonType: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
      defaultQty: { bsonType: "int", enum: [30, 60, 90] },
      carePackIds: {
        bsonType: "array", maxItems: 4, uniqueItems: true,
        items: { bsonType: "string", enum: ["care_pack_diabetes", "care_pack_cardio", "care_pack_respiratory", "care_pack_senior"] },
      },
      allergyClassTags: {
        oneOf: [
          { bsonType: "array", minItems: 1, maxItems: 1, items: { bsonType: "string", enum: ["NONE"] } },
          {
            bsonType: "array", minItems: 1, maxItems: 8, uniqueItems: true,
            items: {
              bsonType: "string",
              enum: [
                "PENICILLIN_BETA_LACTAM", "CEPHALOSPORIN_BETA_LACTAM", "SULFONAMIDE",
                "NSAID_SALICYLATE", "STATIN", "ACE_INHIBITOR", "BETA_BLOCKER", "MACROLIDE",
              ],
            },
          },
        ],
      },
      searchTokens: { bsonType: "array", minItems: 1, maxItems: 24, uniqueItems: true, items: { bsonType: "string", pattern: "^[a-z0-9-]{2,40}$" } },
      schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 },
    },
  },
};
