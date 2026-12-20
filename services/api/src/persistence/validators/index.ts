import type { Document } from "mongodb";
import { ASSISTANCE_PROGRAMS_COLLECTION, assistanceProgramsValidator } from "./assistance-programs.validator.ts";
import { DRUGS_NADAC_COLLECTION, drugsNadacValidator } from "./drugs-nadac.validator.ts";
import { IDEMPOTENCY_RECORDS_COLLECTION, idempotencyRecordsValidator } from "./idempotency-records.validator.ts";
import { PHARMACY_INVENTORY_COLLECTION, pharmacyInventoryValidator } from "./pharmacy-inventory.validator.ts";
import { PICKUP_RESERVATIONS_COLLECTION, pickupReservationsValidator } from "./pickup-reservations.validator.ts";
import { RATE_LIMIT_BUCKETS_COLLECTION, rateLimitBucketsValidator } from "./rate-limit-buckets.validator.ts";
import { RX_LOOKUP_CACHE_COLLECTION, rxLookupCacheValidator } from "./rx-lookup-cache.validator.ts";

export interface CollectionSchemaSpec { readonly name: string; readonly validator: Document; }

export const COLLECTION_SCHEMAS: ReadonlyArray<CollectionSchemaSpec> = [
  { name: DRUGS_NADAC_COLLECTION, validator: drugsNadacValidator },
  { name: RX_LOOKUP_CACHE_COLLECTION, validator: rxLookupCacheValidator },
  { name: ASSISTANCE_PROGRAMS_COLLECTION, validator: assistanceProgramsValidator },
  { name: PHARMACY_INVENTORY_COLLECTION, validator: pharmacyInventoryValidator },
  { name: PICKUP_RESERVATIONS_COLLECTION, validator: pickupReservationsValidator },
  { name: IDEMPOTENCY_RECORDS_COLLECTION, validator: idempotencyRecordsValidator },
  { name: RATE_LIMIT_BUCKETS_COLLECTION, validator: rateLimitBucketsValidator },
];

export {
  ASSISTANCE_PROGRAMS_COLLECTION, DRUGS_NADAC_COLLECTION, IDEMPOTENCY_RECORDS_COLLECTION,
  PHARMACY_INVENTORY_COLLECTION, PICKUP_RESERVATIONS_COLLECTION, RATE_LIMIT_BUCKETS_COLLECTION, RX_LOOKUP_CACHE_COLLECTION,
};
