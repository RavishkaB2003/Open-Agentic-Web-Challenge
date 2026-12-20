import { IDEMPOTENCY_RECORDS_COLLECTION, RATE_LIMIT_BUCKETS_COLLECTION } from "../validators/index.ts";
import type { CollectionIndexGroup } from "./catalog.indexes.ts";

export const OPS_INDEX_GROUPS: ReadonlyArray<CollectionIndexGroup> = [
  {
    collection: IDEMPOTENCY_RECORDS_COLLECTION,
    indexes: [
      { name: "idx_idem_scoped_uniq", key: { scopedKey: 1 }, unique: true },
      { name: "idx_idem_ttl", key: { expiresAt: 1 }, expireAfterSeconds: 0 },
    ],
  },
  {
    collection: RATE_LIMIT_BUCKETS_COLLECTION,
    indexes: [
      { name: "idx_rl_bucket_uniq", key: { bucketKey: 1 }, unique: true },
      { name: "idx_rl_ttl", key: { expiresAt: 1 }, expireAfterSeconds: 0 },
    ],
  },
];
