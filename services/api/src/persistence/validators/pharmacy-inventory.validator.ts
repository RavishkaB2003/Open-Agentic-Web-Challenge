import type { Document } from "mongodb";

export const PHARMACY_INVENTORY_COLLECTION = "pharmacy_inventory" as const;

export const pharmacyInventoryValidator: Document = {
  $jsonSchema: {
    bsonType: "object",
    additionalProperties: false,
    required: [
      "pharmacyId", "rxcui", "displayName", "strength", "doseForm",
      "availableUnits", "reservedUnits", "unitNadacCents",
      "dispensingFeeCents", "version", "updatedAt", "schemaVersion",
    ],
    properties: {
      _id: { bsonType: "objectId" },
      pharmacyId: { bsonType: "string", pattern: "^[a-z0-9-]{4,40}$" },
      rxcui: { bsonType: "string", pattern: "^[0-9]{2,12}$" },
      displayName: { bsonType: "string", minLength: 3, maxLength: 160 },
      strength: { bsonType: "string", minLength: 1, maxLength: 64 },
      doseForm: { bsonType: "string", minLength: 2, maxLength: 64 },
      availableUnits: { bsonType: "int", minimum: 0, maximum: 1000000 },
      reservedUnits: { bsonType: "int", minimum: 0, maximum: 1000000 },
      unitNadacCents: { bsonType: "int", minimum: 0, maximum: 10000000 },
      dispensingFeeCents: { bsonType: "int", enum: [400] },
      version: { bsonType: "int", minimum: 1, maximum: 2147483647 },
      updatedAt: { bsonType: "date" },
      schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 },
    },
  },
};
