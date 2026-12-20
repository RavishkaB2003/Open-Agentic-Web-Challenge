import test from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { SEEDED_CATALOG_RXCUIS, SEEDED_INVENTORY_RXCUIS } from "@carebasket/contracts/common";
import { AssistanceProgramSchema, DrugCatalogItemSchema } from "@carebasket/contracts/drugs";
import { PharmacyInventoryItemSchema } from "@carebasket/contracts/pharmacy";
import { ALL_ASSISTANCE_SEEDS, ALL_DRUG_SEEDS, runSeed } from "../../src/seeds/seed-runner.ts";
import { GREENLEAF_PHARMACY_ID } from "../../src/seeds/packs/greenleaf-inventory.seed.ts";
import { MongoDrugRepository } from "../../src/infrastructure/mongo/mongo-drug.repository.ts";
import { MongoInventoryRepository } from "../../src/infrastructure/mongo/mongo-inventory.repository.ts";

test("SLICE-M4-27 verify:db-types & idempotent seed: 44 drugs, 10 rules, 23 SKUs >=180u, <=6 pack items, 0 stock clobber, Zod parity", async () => {
  const replSet = await MongoMemoryReplSet.create({ binary: { version: "7.0.14" }, replSet: { count: 1 } });
  const client = new MongoClient(replSet.getUri());
  try {
    await client.connect();
    const db = client.db("carebasket_seed_test");
    const counts = await runSeed(db);
    assert.deepEqual(counts, { drugs: 44, assistancePrograms: 10, inventorySkus: 23 });

    const drugDocs = await db.collection("drugs_nadac").find({}).toArray();
    const assistDocs = await db.collection("assistance_programs").find({}).toArray();
    const invDocs = await db.collection("pharmacy_inventory").find({}).toArray();
    assert.equal(drugDocs.length, 44);
    assert.equal(assistDocs.length, 10);
    assert.equal(invDocs.length, 23);

    assert.deepEqual([...drugDocs.map((d) => d.rxcui)].sort(), [...SEEDED_CATALOG_RXCUIS].sort());
    assert.equal(new Set(drugDocs.map((d) => d.ndc11)).size, 44);
    assert.deepEqual([...invDocs.map((i) => i.rxcui)].sort(), [...SEEDED_INVENTORY_RXCUIS].sort());
    for (const inv of invDocs) assert.ok(inv.availableUnits >= 180 && inv.dispensingFeeCents === 400);

    const drugRepo = new MongoDrugRepository(db);
    const invRepo = new MongoInventoryRepository(db);
    for (const [pack, expected] of [["diabetes", 5], ["cardio", 6], ["respiratory", 5], ["senior", 6]]) {
      const items = await drugRepo.findByCarePackId(pack);
      assert.equal(items.length, expected, `pack ${pack} count`);
      assert.ok(items.length <= 6);
    }

    // verify:db-types parity against @carebasket/contracts Zod schemas
    for (const d of ALL_DRUG_SEEDS) {
      DrugCatalogItemSchema.parse({
        rxcui: d.rxcui, ndc11: d.ndc11, displayName: d.displayName, activeIngredient: d.activeIngredient,
        brandExamples: d.brandExamples, isBrand: d.isBrand, orangeBookRating: d.orangeBookRating,
        genericGroupId: d.genericGroupId, pricingUnit: d.pricingUnit, nadacUnitPriceCents: d.nadacUnitPriceCents,
        typicalRetailUnitPriceCents: d.typicalRetailUnitPriceCents, defaultQty: d.defaultQty,
        nadacEffectiveDate: d.nadacEffectiveDate, carePackIds: d.carePackIds.map((c) => c.replace(/^care_pack_/, "")),
        allergyClassTags: d.allergyClassTags,
      });
    }
    const groupByRxcui = new Map(ALL_DRUG_SEEDS.map((d) => [d.rxcui, d.genericGroupId]));
    for (const a of ALL_ASSISTANCE_SEEDS) {
      const expectedGroups = [...new Set(a.eligibleRxcuis.map((r) => groupByRxcui.get(r)))].sort();
      assert.deepEqual([...a.eligibleGenericGroupIds].sort(), expectedGroups, `group alignment for ${a.programId}`);
      AssistanceProgramSchema.parse({
        programId: a.programId, programName: a.programName, programType: a.programType, sponsorName: a.sponsorName,
        eligibleFplBrackets: a.eligibleFplBrackets, eligibleInsuranceTiers: a.eligibleInsuranceTiers,
        eligibleRxcuis: a.eligibleRxcuis, eligibleGenericGroupIds: a.eligibleGenericGroupIds,
        estimatedMonthlyOutOfPocketCents: a.estimatedMonthlyOutOfPocketCents, officialUrl: a.officialUrl,
        benefitSummary: a.benefitSummary, requiredChecklistItems: a.requiredChecklistItems, version: a.version,
      });
    }
    for (const stock of await invRepo.listAll(GREENLEAF_PHARMACY_ID)) {
      const p = stock.props;
      PharmacyInventoryItemSchema.parse({
        pharmacyId: p.pharmacyId, rxcui: p.rxcui.value, displayName: p.displayName, availableUnits: p.availableUnits,
        reservedUnits: p.reservedUnits, unitNadacCents: p.unitNadacCents.cents, dispensingFeeCents: p.dispensingFeeCents.cents,
        version: p.version, updatedAt: p.updatedAt.toISOString(),
      });
    }

    // Re-seed must NEVER clobber live inventory stock or reserved orphans, while pruning unreserved orphans!
    await db.collection("pharmacy_inventory").updateOne({ pharmacyId: GREENLEAF_PHARMACY_ID, rxcui: "617310" }, { $set: { availableUnits: 330, reservedUnits: 30, version: 2 } });
    await db.collection("pharmacy_inventory").insertOne({ pharmacyId: GREENLEAF_PHARMACY_ID, rxcui: "999999", displayName: "Retired Drug", strength: "10 MG", doseForm: "Oral Tablet", availableUnits: 100, reservedUnits: 0, unitNadacCents: 5, dispensingFeeCents: 400, version: 1, updatedAt: new Date(), schemaVersion: 1 });
    await db.collection("pharmacy_inventory").insertOne({ pharmacyId: GREENLEAF_PHARMACY_ID, rxcui: "999998", displayName: "Reserved Orphan", strength: "10 MG", doseForm: "Oral Tablet", availableUnits: 0, reservedUnits: 30, unitNadacCents: 5, dispensingFeeCents: 400, version: 1, updatedAt: new Date(), schemaVersion: 1 });
    await runSeed(db);
    const live = await db.collection("pharmacy_inventory").findOne({ pharmacyId: GREENLEAF_PHARMACY_ID, rxcui: "617310" });
    assert.equal(live.availableUnits, 330);
    assert.equal(live.reservedUnits, 30);
    assert.equal(live.version, 2);
    assert.equal(await db.collection("pharmacy_inventory").findOne({ rxcui: "999999" }), null);
    assert.ok(await db.collection("pharmacy_inventory").findOne({ rxcui: "999998" }));
  } finally {
    await client.close();
    await replSet.stop();
  }
});
