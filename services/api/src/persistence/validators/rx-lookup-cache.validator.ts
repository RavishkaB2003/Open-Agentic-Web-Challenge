import type { Document } from "mongodb";

export const RX_LOOKUP_CACHE_COLLECTION = "rx_lookup_cache" as const;

export const rxLookupCacheValidator: Document = {
  $jsonSchema: {
    bsonType: "object",
    additionalProperties: false,
    required: ["cacheKey", "upstreamSource", "payload", "fetchedAt", "expiresAt", "schemaVersion"],
    properties: {
      _id: { bsonType: "objectId" },
      cacheKey: { bsonType: "string", pattern: "^(rxnorm|openfda):[a-z0-9:_-]{2,160}$" },
      upstreamSource: { bsonType: "string", enum: ["NIH_RXNORM", "OPENFDA"] },
      payload: { bsonType: "object", additionalProperties: true },
      fetchedAt: { bsonType: "date" },
      expiresAt: { bsonType: "date" },
      schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 },
    },
  },
};
