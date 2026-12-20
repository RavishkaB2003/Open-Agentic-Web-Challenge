import type { Document } from "mongodb";
import { pinLockoutsByIpSchema, reservationLineItemsSchema } from "./pickup-reservation-items.validator.ts";

export const PICKUP_RESERVATIONS_COLLECTION = "pickup_reservations" as const;

export const pickupReservationsValidator: Document = {
  $jsonSchema: {
    bsonType: "object",
    additionalProperties: false,
    required: [
      "reservationCode", "boardEntryId", "maskedCode", "clientAttemptId",
      "requestHash", "pharmacyId", "status", "stagedBy", "counterInitials",
      "lineItems", "lockedTotalCents", "pinSalt", "pinScryptHash",
      "globalFailedPinAttempts", "pinGlobalLockedUntil", "pinLockoutsByIp",
      "version", "createdAt", "updatedAt", "expiresAt", "purgeAt", "schemaVersion",
    ],
    properties: {
      _id: { bsonType: "objectId" },
      reservationCode: { bsonType: "string", pattern: "^GL-[0-9A-HJKMNP-TV-Z]{8}$" },
      boardEntryId: { bsonType: "string", pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
      maskedCode: { bsonType: "string", pattern: "^GL-\\*\\*\\*\\*[0-9A-HJKMNP-TV-Z]{2}$" },
      clientAttemptId: { bsonType: "string", pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" },
      requestHash: { bsonType: "string", pattern: "^[0-9a-f]{64}$" },
      pharmacyId: { bsonType: "string", pattern: "^[a-z0-9-]{4,40}$" },
      status: { bsonType: "string", enum: ["RESERVED", "READY_FOR_PICKUP", "COMPLETED", "CANCELLED", "EXPIRED"] },
      stagedBy: { bsonType: ["string", "null"], enum: ["BOARD_VIEWER", "PHARMACIST_OPERATOR", null] },
      counterInitials: { bsonType: ["string", "null"], pattern: "^[A-Z]{2,3}$" },
      lineItems: reservationLineItemsSchema,
      lockedTotalCents: { bsonType: "int", minimum: 400, maximum: 2147483647 },
      pinSalt: { bsonType: "string", pattern: "^[0-9a-f]{32}$" },
      pinScryptHash: { bsonType: "string", pattern: "^[0-9a-f]{64}$" },
      globalFailedPinAttempts: { bsonType: "int", minimum: 0, maximum: 20 },
      pinGlobalLockedUntil: { bsonType: ["date", "null"] },
      pinLockoutsByIp: pinLockoutsByIpSchema,
      version: { bsonType: "int", minimum: 1, maximum: 2147483647 },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
      expiresAt: { bsonType: "date" },
      purgeAt: { bsonType: "date" },
      schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 },
    },
  },
};
