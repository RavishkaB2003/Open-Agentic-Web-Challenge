import type { Document } from "mongodb";

export const RATE_LIMIT_BUCKETS_COLLECTION = "rate_limit_buckets" as const;

export const rateLimitBucketsValidator: Document = {
  $jsonSchema: {
    bsonType: "object",
    additionalProperties: false,
    required: ["bucketKey", "windowStart", "requestCount", "tokenCount", "expiresAt", "schemaVersion"],
    properties: {
      _id: { bsonType: "objectId" },
      bucketKey: {
        bsonType: "string",
        pattern: "^(rl:llm_day:[0-9]{4}-[0-9]{2}-[0-9]{2}:[0-9a-f]{64}|llm:global:[0-9]{4}-[0-9]{2}-[0-9]{2})$",
      },
      windowStart: { bsonType: "date" },
      requestCount: { bsonType: "int", minimum: 0, maximum: 2147483647 },
      tokenCount: { bsonType: ["int", "long"], minimum: 0 },
      expiresAt: { bsonType: "date" },
      schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 },
    },
  },
};
