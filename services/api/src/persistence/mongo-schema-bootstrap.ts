import type { Db, MongoClientOptions } from "mongodb";
import { CATALOG_INDEX_GROUPS } from "./indexes/catalog.indexes.ts";
import { OPS_INDEX_GROUPS } from "./indexes/ops.indexes.ts";
import { PHARMACY_INDEX_GROUPS } from "./indexes/pharmacy.indexes.ts";
import { COLLECTION_SCHEMAS } from "./validators/index.ts";

export const CANONICAL_MONGO_CLIENT_OPTIONS: MongoClientOptions = {
  maxPoolSize: 10,
  minPoolSize: 2,
  maxIdleTimeMS: 30_000,
  serverSelectionTimeoutMS: 5_000,
  socketTimeoutMS: 10_000,
  connectTimeoutMS: 5_000,
  waitQueueTimeoutMS: 4_000,
  retryWrites: true,
  retryReads: true,
  writeConcern: { w: "majority", j: true, wtimeoutMS: 5_000 },
  readConcern: { level: "majority" },
  readPreference: "primary",
};

export const ALL_INDEX_GROUPS = [...CATALOG_INDEX_GROUPS, ...PHARMACY_INDEX_GROUPS, ...OPS_INDEX_GROUPS] as const;

export async function bootstrapMongoSchema(db: Db): Promise<{ collectionsConfigured: number; indexesCreated: number }> {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const spec of COLLECTION_SCHEMAS) {
    if (!existing.has(spec.name)) {
      try {
        await db.createCollection(spec.name, { validator: spec.validator, validationLevel: "strict", validationAction: "error" });
      } catch (err) {
        if ((err as { code?: number }).code !== 48) throw err;
        await db.command({ collMod: spec.name, validator: spec.validator, validationLevel: "strict", validationAction: "error" });
      }
    } else {
      await db.command({ collMod: spec.name, validator: spec.validator, validationLevel: "strict", validationAction: "error" });
    }
  }
  let indexesCreated = 0;
  for (const group of ALL_INDEX_GROUPS) {
    await db.collection(group.collection).createIndexes([...group.indexes]);
    indexesCreated += group.indexes.length;
  }
  return { collectionsConfigured: COLLECTION_SCHEMAS.length, indexesCreated };
}
