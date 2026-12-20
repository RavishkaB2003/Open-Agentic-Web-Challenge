import type { IndexDescription } from "mongodb";
import { ASSISTANCE_PROGRAMS_COLLECTION, DRUGS_NADAC_COLLECTION, RX_LOOKUP_CACHE_COLLECTION } from "../validators/index.ts";

export interface CollectionIndexGroup { readonly collection: string; readonly indexes: ReadonlyArray<IndexDescription>; }

export const CATALOG_INDEX_GROUPS: ReadonlyArray<CollectionIndexGroup> = [
  {
    collection: DRUGS_NADAC_COLLECTION,
    indexes: [
      { name: "idx_drugs_rxcui_uniq", key: { rxcui: 1 }, unique: true },
      { name: "idx_drugs_ndc11_uniq", key: { ndc11: 1 }, unique: true },
      { name: "idx_drugs_group_esr", key: { genericGroupId: 1, isBrand: 1, nadacUnitPriceCents: 1 } },
      { name: "idx_drugs_search_tokens", key: { searchTokens: 1, isBrand: 1 } },
      { name: "idx_drugs_carepack", key: { carePackIds: 1 } },
      { name: "idx_drugs_allergy_tags", key: { allergyClassTags: 1 } },
    ],
  },
  {
    collection: RX_LOOKUP_CACHE_COLLECTION,
    indexes: [
      { name: "idx_rxcache_key_uniq", key: { cacheKey: 1 }, unique: true },
      { name: "idx_rxcache_ttl", key: { expiresAt: 1 }, expireAfterSeconds: 0 },
    ],
  },
  {
    collection: ASSISTANCE_PROGRAMS_COLLECTION,
    indexes: [
      { name: "idx_assist_program_uniq", key: { programId: 1 }, unique: true },
      { name: "idx_assist_rxcuis", key: { eligibleRxcuis: 1, version: 1 } },
      { name: "idx_assist_groups", key: { eligibleGenericGroupIds: 1, version: 1 } },
    ],
  },
];
