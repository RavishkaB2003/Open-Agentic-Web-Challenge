import test from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { bootstrapMongoSchema } from "../../src/persistence/mongo-schema-bootstrap.ts";

test("SLICE-M4-14 bootstrapMongoSchema configures 7 strict collections, 22 indexes, and rejects floats/unknown PII/NONE+class", async () => {
  const replSet = await MongoMemoryReplSet.create({ binary: { version: "7.0.14" }, replSet: { count: 1 } });
  const client = new MongoClient(replSet.getUri());
  try {
    await client.connect();
    const db = client.db("carebasket_schema_test");
    const r1 = await bootstrapMongoSchema(db);
    const r2 = await bootstrapMongoSchema(db); // idempotent!
    assert.deepEqual(r1, { collectionsConfigured: 7, indexesCreated: 22 });
    assert.deepEqual(r2, { collectionsConfigured: 7, indexesCreated: 22 });

    const infos = await db.listCollections().toArray();
    assert.equal(infos.length, 7);
    for (const info of infos) {
      assert.equal(info.options?.validationLevel, "strict", `${info.name} must be strict`);
      assert.equal(info.options?.validationAction, "error", `${info.name} must error`);
    }

    const baseDrug = {
      rxcui: "617310", ndc11: "00093505910", displayName: "Atorvastatin 20 MG Oral Tablet", activeIngredient: "Atorvastatin",
      brandExamples: ["Lipitor"], strength: "20 MG", doseForm: "Oral Tablet", isBrand: false, orangeBookRating: "AB",
      genericGroupId: "GRP-ATORVASTATIN-20MG-TAB", nadacUnitPriceCents: 9, typicalRetailUnitPriceCents: 265, pricingUnit: "EA",
      nadacEffectiveDate: "2026-11-20", defaultQty: 30, carePackIds: ["care_pack_cardio"], allergyClassTags: ["STATIN"],
      searchTokens: ["atorvastatin", "20mg", "lipitor", "617310"], schemaVersion: 1,
    };
    await db.collection("drugs_nadac").insertOne(baseDrug);
    await assert.rejects(() => db.collection("drugs_nadac").insertOne({ ...baseDrug, rxcui: "617311", ndc11: "00093505911", nadacUnitPriceCents: 9.5 }), /Document failed validation/);
    await assert.rejects(() => db.collection("drugs_nadac").insertOne({ ...baseDrug, rxcui: "617312", ndc11: "00093505912", patientName: "Evelyn Carter" }), /Document failed validation/);
    await assert.rejects(() => db.collection("drugs_nadac").insertOne({ ...baseDrug, rxcui: "617313", ndc11: "00093505913", allergyClassTags: ["NONE", "STATIN"] }), /Document failed validation/);
  } finally {
    await client.close();
    await replSet.stop();
  }
});
