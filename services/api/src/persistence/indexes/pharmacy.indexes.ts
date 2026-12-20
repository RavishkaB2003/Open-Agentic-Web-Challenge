import { PHARMACY_INVENTORY_COLLECTION, PICKUP_RESERVATIONS_COLLECTION } from "../validators/index.ts";
import type { CollectionIndexGroup } from "./catalog.indexes.ts";

export const PHARMACY_INDEX_GROUPS: ReadonlyArray<CollectionIndexGroup> = [
  {
    collection: PHARMACY_INVENTORY_COLLECTION,
    indexes: [
      { name: "idx_inv_pharmacy_rxcui_uniq", key: { pharmacyId: 1, rxcui: 1 }, unique: true },
    ],
  },
  {
    collection: PICKUP_RESERVATIONS_COLLECTION,
    indexes: [
      { name: "idx_res_code_uniq", key: { reservationCode: 1 }, unique: true },
      { name: "idx_res_board_uniq", key: { boardEntryId: 1 }, unique: true },
      { name: "idx_res_attempt_uniq", key: { clientAttemptId: 1 }, unique: true },
      { name: "idx_res_board_esr", key: { pharmacyId: 1, status: 1, createdAt: -1 } },
      { name: "idx_res_expiry_partial", key: { expiresAt: 1 }, partialFilterExpression: { status: { $in: ["RESERVED", "READY_FOR_PICKUP"] } } },
      { name: "idx_res_purge_ttl", key: { purgeAt: 1 }, expireAfterSeconds: 0 },
    ],
  },
];
