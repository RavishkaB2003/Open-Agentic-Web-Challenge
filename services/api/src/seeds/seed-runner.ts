import { pathToFileURL } from "node:url";
import { MongoClient, type Db } from "mongodb";
import { DISPENSING_FEE_CENTS } from "../domain/entities/pharmacy-inventory-stock.ts";
import { bootstrapMongoSchema, CANONICAL_MONGO_CLIENT_OPTIONS } from "../persistence/mongo-schema-bootstrap.ts";
import { ASSISTANCE_PROGRAMS_COLLECTION, DRUGS_NADAC_COLLECTION, PHARMACY_INVENTORY_COLLECTION } from "../persistence/validators/index.ts";
import { ASSISTANCE_LIS_SPAP_SEEDS } from "./packs/assistance-lis-spap.seed.ts";
import { ASSISTANCE_PAP_SEEDS } from "./packs/assistance-pap.seed.ts";
import { CARDIO_PACK_SEEDS } from "./packs/cardio-pack.seed.ts";
import { DIABETES_PACK_SEEDS } from "./packs/diabetes-pack.seed.ts";
import { GREENLEAF_INVENTORY_SEEDS, GREENLEAF_PHARMACY_ID } from "./packs/greenleaf-inventory.seed.ts";
import { RESPIRATORY_PACK_SEEDS } from "./packs/respiratory-pack.seed.ts";
import { SENIOR_SAFETY_PACK_SEEDS } from "./packs/senior-safety-pack.seed.ts";

export const ALL_DRUG_SEEDS = [...DIABETES_PACK_SEEDS, ...CARDIO_PACK_SEEDS, ...RESPIRATORY_PACK_SEEDS, ...SENIOR_SAFETY_PACK_SEEDS] as const;
export const ALL_ASSISTANCE_SEEDS = [...ASSISTANCE_LIS_SPAP_SEEDS, ...ASSISTANCE_PAP_SEEDS] as const;

export async function runSeed(db: Db, now = new Date()): Promise<{ drugs: number; assistancePrograms: number; inventorySkus: number }> {
  await bootstrapMongoSchema(db);
  const drugsCol = db.collection(DRUGS_NADAC_COLLECTION);
  const assistCol = db.collection(ASSISTANCE_PROGRAMS_COLLECTION);
  const invCol = db.collection(PHARMACY_INVENTORY_COLLECTION);

  const drugByRxcui = new Map(ALL_DRUG_SEEDS.map((d) => [d.rxcui, d]));
  const seededDrugRxcuis = ALL_DRUG_SEEDS.map((d) => d.rxcui);
  const seededInvRxcuis = GREENLEAF_INVENTORY_SEEDS.map((s) => s.rxcui);

  await drugsCol.deleteMany({ rxcui: { $nin: seededDrugRxcuis } });
  await invCol.deleteMany({ pharmacyId: GREENLEAF_PHARMACY_ID, rxcui: { $nin: seededInvRxcuis }, reservedUnits: 0 });
  await drugsCol.deleteMany({ $or: ALL_DRUG_SEEDS.map((d) => ({ ndc11: d.ndc11, rxcui: { $ne: d.rxcui } })) });

  await drugsCol.bulkWrite(ALL_DRUG_SEEDS.map((doc) => ({ updateOne: { filter: { rxcui: doc.rxcui }, update: { $set: doc }, upsert: true } })), { ordered: false });
  await assistCol.bulkWrite(ALL_ASSISTANCE_SEEDS.map((doc) => ({ updateOne: { filter: { programId: doc.programId }, update: { $set: doc }, upsert: true } })), { ordered: false });
  await invCol.bulkWrite(
    GREENLEAF_INVENTORY_SEEDS.map((sku) => {
      const drug = drugByRxcui.get(sku.rxcui);
      if (!drug) throw new Error(`Missing catalog drug for inventory rxcui "${sku.rxcui}"`);
      return {
        updateOne: {
          filter: { pharmacyId: GREENLEAF_PHARMACY_ID, rxcui: sku.rxcui },
          update: {
            $setOnInsert: { pharmacyId: GREENLEAF_PHARMACY_ID, rxcui: sku.rxcui, availableUnits: sku.initialAvailableUnits, reservedUnits: 0, version: 1 },
            $set: { displayName: drug.displayName, strength: drug.strength, doseForm: drug.doseForm, unitNadacCents: drug.nadacUnitPriceCents, dispensingFeeCents: DISPENSING_FEE_CENTS, updatedAt: now, schemaVersion: 1 },
          },
          upsert: true,
        },
      };
    }),
    { ordered: false },
  );
  return { drugs: ALL_DRUG_SEEDS.length, assistancePrograms: ALL_ASSISTANCE_SEEDS.length, inventorySkus: GREENLEAF_INVENTORY_SEEDS.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const uri = process.env.MONGODB_ADMIN_URI ?? process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB ?? "carebasket";
  if (!uri) throw new Error("MONGODB_ADMIN_URI or MONGODB_URI environment variable is required");
  const client = new MongoClient(uri, CANONICAL_MONGO_CLIENT_OPTIONS);
  try {
    await client.connect();
    await runSeed(client.db(dbName));
  } finally {
    await client.close();
  }
}
