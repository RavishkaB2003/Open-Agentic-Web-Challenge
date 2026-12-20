import test from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { ClaimCode } from "../../src/domain/value-objects/claim-code.ts";
import { MoneyCents } from "../../src/domain/value-objects/money-cents.ts";
import { PickupReservationAggregate } from "../../src/domain/entities/pickup-reservation-aggregate.ts";
import { IdempotencyInFlightError, IdempotencyPayloadMismatchError } from "../../src/domain/errors/domain-error.ts";
import { bootstrapMongoSchema, CANONICAL_MONGO_CLIENT_OPTIONS } from "../../src/persistence/mongo-schema-bootstrap.ts";
import { MongoSessionTransactionManager } from "../../src/infrastructure/mongo/mongo-session-tx-manager.ts";
import { MongoDrugRepository, nextPrefixBound } from "../../src/infrastructure/mongo/mongo-drug.repository.ts";
import { MongoRxCacheRepository } from "../../src/infrastructure/mongo/mongo-rx-cache.repository.ts";
import { MongoAssistanceRepository } from "../../src/infrastructure/mongo/mongo-assistance.repository.ts";
import { MongoInventoryRepository } from "../../src/infrastructure/mongo/mongo-inventory.repository.ts";
import { MongoReservationRepository } from "../../src/infrastructure/mongo/mongo-reservation.repository.ts";
import { MongoIdempotencyRepository } from "../../src/infrastructure/mongo/mongo-idempotency.repository.ts";
import { MongoRateLimitRepository } from "../../src/infrastructure/mongo/mongo-rate-limit.repository.ts";

function collectStages(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (typeof node.stage === "string") out.push(node.stage);
  for (const k of ["inputStage", "outerStage", "innerStage"]) if (node[k]) collectStages(node[k], out);
  if (Array.isArray(node.inputStages)) for (const s of node.inputStages) collectStages(s, out);
  return out;
}

const hex64 = (c) => c.repeat(64);

test("SLICE-M4-21 explain(executionStats) IXSCAN / 0 COLLSCAN / 0 blocking SORT, maxPoolSize=10, and all 7 Mongo repositories", async () => {
  assert.equal(CANONICAL_MONGO_CLIENT_OPTIONS.maxPoolSize, 10);
  const replSet = await MongoMemoryReplSet.create({ binary: { version: "7.0.14" }, replSet: { count: 1 } });
  const client = new MongoClient(replSet.getUri(), CANONICAL_MONGO_CLIENT_OPTIONS);
  try {
    await client.connect();
    const db = client.db("carebasket_repo_test");
    await bootstrapMongoSchema(db);
    const now = new Date("2026-12-08T12:00:00.000Z");

    await db.collection("drugs_nadac").insertOne({
      rxcui: "617310", ndc11: "00093505910", displayName: "Atorvastatin 20 MG Oral Tablet", activeIngredient: "Atorvastatin",
      brandExamples: ["Lipitor"], strength: "20 MG", doseForm: "Oral Tablet", isBrand: false, orangeBookRating: "AB",
      genericGroupId: "GRP-ATORVASTATIN-20MG-TAB", nadacUnitPriceCents: 9, typicalRetailUnitPriceCents: 265, pricingUnit: "EA",
      nadacEffectiveDate: "2026-11-20", defaultQty: 30, carePackIds: ["care_pack_cardio"], allergyClassTags: ["STATIN"],
      searchTokens: ["atorvastatin", "20mg", "lipitor", "617310"], schemaVersion: 1,
    });
    await db.collection("pharmacy_inventory").insertOne({
      pharmacyId: "greenleaf-001", rxcui: "617310", displayName: "Atorvastatin 20 MG Oral Tablet", strength: "20 MG",
      doseForm: "Oral Tablet", availableUnits: 360, reservedUnits: 0, unitNadacCents: 9, dispensingFeeCents: 400, version: 1, updatedAt: now, schemaVersion: 1,
    });

    const [txMgr, drugRepo, rxCache, assistRepo, invRepo, resRepo, idemRepo, rlRepo] = [
      new MongoSessionTransactionManager(client), new MongoDrugRepository(db), new MongoRxCacheRepository(db),
      new MongoAssistanceRepository(db), new MongoInventoryRepository(db), new MongoReservationRepository(db),
      new MongoIdempotencyRepository(db), new MongoRateLimitRepository(db),
    ];

    assert.equal((await drugRepo.searchByQuery("ator")).length, 1);
    assert.equal((await drugRepo.findByCarePackId("cardio")).length, 1);
    await rxCache.upsertCache({ cacheKey: "RXNORM:RELATED:617310", upstreamSource: "NIH_RXNORM", payload: { ok: true }, fetchedAt: now, expiresAt: new Date(now.getTime() + 86_400_000) });
    assert.ok(await rxCache.findByKey("rxnorm:related:617310", now));
    assert.deepEqual(await assistRepo.findByRxcuisAndProfile(["617310"], "FPL_UNDER_135", "MEDICARE_PART_D"), []);

    const lease = await idemRepo.acquireOrReplayLease({ endpointScope: "POST:/api/pharmacy/reservations", clientKey: "3e4c9f72-5218-4f6c-9c83-64b0f218c901", requestHash: hex64("a"), leaseToken: "11111111-1111-4111-8111-111111111111", now });
    assert.equal(lease.kind, "ACQUIRED");
    await assert.rejects(() => idemRepo.acquireOrReplayLease({ endpointScope: "POST:/api/pharmacy/reservations", clientKey: "3e4c9f72-5218-4f6c-9c83-64b0f218c901", requestHash: hex64("b"), leaseToken: "22222222-2222-4222-8222-222222222222", now }), IdempotencyPayloadMismatchError);
    await assert.rejects(() => idemRepo.acquireOrReplayLease({ endpointScope: "POST:/api/pharmacy/reservations", clientKey: "3e4c9f72-5218-4f6c-9c83-64b0f218c901", requestHash: hex64("a"), leaseToken: "22222222-2222-4222-8222-222222222222", now }), IdempotencyInFlightError);

    await txMgr.withTransaction(async (tx) => {
      const dec = await invRepo.tryOccDecrement("greenleaf-001", { rxcui: "617310", quantity: 30, expectedVersion: 1, quotedUnitNadacCents: 9 }, now, tx);
      assert.equal(dec?.props.availableUnits, 330);
      await resRepo.insert(new PickupReservationAggregate({
        boardEntryId: "a13b8e4a-8d70-4cb1-9e12-3f9b2a104c88", claimCode: ClaimCode.parse("GL-7K4M9P2X"),
        idempotencyKey: "3e4c9f72-5218-4f6c-9c83-64b0f218c901", requestHash: hex64("a"), pharmacyId: "greenleaf-001",
        status: "RESERVED", stagedBy: null, version: 1, counterInitials: "MC", pinHashHex: hex64("c"), pinSaltHex: "d".repeat(32),
        pinLockoutsByIp: [], globalFailedPinCount: 0, pinGlobalLockedUntil: null, lockedTotalCents: MoneyCents.of(670),
        lineItems: [{ rxcui: "617310", displayName: "Atorvastatin 20 MG Oral Tablet", quantity: 30, lockedUnitNadacCents: MoneyCents.of(9), lockedDispensingFeeCents: MoneyCents.of(400), lockedLineTotalCents: MoneyCents.of(670) }],
        createdAt: now, updatedAt: now, expiresAt: new Date(now.getTime() + 86_400_000), purgeAt: new Date(now.getTime() + 4 * 86_400_000),
      }), tx);
      assert.equal(await idemRepo.completeInTx({ scopedKey: lease.scopedKey, leaseToken: lease.leaseToken, httpStatus: 201, responseHeaders: {}, responseBody: { ok: true } }, tx), true);
    });
    const board = await resRepo.findPublicBoard("greenleaf-001");
    assert.equal(board.length, 1); assert.equal(board[0].maskedCode, "GL-****2X"); assert.equal(Object.hasOwn(board[0], "reservationCode"), false);
    assert.equal((await rlRepo.incrementLlmDailyTokens("llm:global:2026-12-08", 500, now, new Date(now.getTime() + 86_400_000))).tokenCount, 500);
    const checks = [
      ["drugs_search", db.collection("drugs_nadac").find({ searchTokens: { $elemMatch: { $gte: "ator", $lt: nextPrefixBound("ator") } } })],
      ["board_esr", db.collection("pickup_reservations").find({ pharmacyId: "greenleaf-001", status: { $in: ["RESERVED", "READY_FOR_PICKUP"] } }).sort({ createdAt: -1 })],
      ["expiry_partial", db.collection("pickup_reservations").find({ status: { $in: ["RESERVED", "READY_FOR_PICKUP"] }, expiresAt: { $lte: new Date(now.getTime() + 90_000_000) } }).sort({ expiresAt: 1 })],
    ];
    for (const [label, cursor] of checks) {
      const stages = collectStages((await cursor.explain("executionStats")).queryPlanner?.winningPlan);
      assert.ok(stages.includes("IXSCAN") && !stages.includes("COLLSCAN"), `${label}: ${stages.join(",")}`);
      if (label !== "drugs_search") assert.ok(!stages.includes("SORT"), `${label} blocking SORT: ${stages.join(",")}`);
    }
  } finally { await client.close(); await replSet.stop(); }
});
