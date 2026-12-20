import type { Document } from "mongodb";

export const reservationLineItemsSchema: Document = {
  bsonType: "array",
  minItems: 1,
  maxItems: 12,
  items: {
    bsonType: "object",
    additionalProperties: false,
    required: [
      "rxcui", "displayName", "quantity",
      "lockedUnitNadacCents", "lockedDispensingFeeCents", "lockedLineTotalCents",
    ],
    properties: {
      rxcui: { bsonType: "string", pattern: "^[0-9]{2,12}$" },
      displayName: { bsonType: "string", minLength: 3, maxLength: 160 },
      quantity: { bsonType: "int", enum: [30, 60, 90] },
      lockedUnitNadacCents: { bsonType: "int", minimum: 0, maximum: 10000000 },
      lockedDispensingFeeCents: { bsonType: "int", enum: [400] },
      lockedLineTotalCents: { bsonType: "int", minimum: 400, maximum: 1000000000 },
    },
  },
};

export const pinLockoutsByIpSchema: Document = {
  bsonType: "array",
  minItems: 0,
  maxItems: 100,
  items: {
    bsonType: "object",
    additionalProperties: false,
    required: ["callerIpHmac", "failedAttempts", "windowStartedAt", "lockedUntil"],
    properties: {
      callerIpHmac: { bsonType: "string", pattern: "^[0-9a-f]{64}$" },
      failedAttempts: { bsonType: "int", minimum: 1, maximum: 5 },
      windowStartedAt: { bsonType: "date" },
      lockedUntil: { bsonType: ["date", "null"] },
    },
  },
};
