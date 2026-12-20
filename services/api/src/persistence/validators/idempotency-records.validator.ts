import type { Document } from "mongodb";

export const IDEMPOTENCY_RECORDS_COLLECTION = "idempotency_records" as const;

export const idempotencyRecordsValidator: Document = {
  $jsonSchema: {
    bsonType: "object",
    additionalProperties: false,
    required: [
      "scopedKey", "endpointScope", "clientKey", "requestHash", "state",
      "leaseToken", "leaseExpiresAt", "httpStatus", "responseHeaders",
      "responseBody", "createdAt", "expiresAt", "schemaVersion",
    ],
    properties: {
      _id: { bsonType: "objectId" },
      scopedKey: { bsonType: "string", minLength: 20, maxLength: 220 },
      endpointScope: {
        bsonType: "string",
        enum: [
          "POST:/api/pharmacy/reservations",
          "PATCH:/api/pharmacy/board/stage-ready",
          "PATCH:/api/pharmacy/reservations/status",
        ],
      },
      clientKey: { bsonType: "string", minLength: 16, maxLength: 128 },
      requestHash: { bsonType: "string", pattern: "^[0-9a-f]{64}$" },
      state: { bsonType: "string", enum: ["IN_FLIGHT", "COMPLETED"] },
      leaseToken: { bsonType: "string", pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
      leaseExpiresAt: { bsonType: "date" },
      httpStatus: { bsonType: ["int", "null"], enum: [200, 201, null] },
      responseHeaders: { bsonType: ["object", "null"], additionalProperties: true },
      responseBody: { bsonType: ["object", "null"], additionalProperties: true },
      createdAt: { bsonType: "date" },
      expiresAt: { bsonType: "date" },
      schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 },
    },
  },
};
