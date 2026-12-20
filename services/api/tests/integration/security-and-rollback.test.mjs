import test from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { PickupReservationAggregate } from "../../src/domain/entities/pickup-reservation-aggregate.ts";
import { OccVersionConflictError, ValidationError } from "../../src/domain/errors/domain-error.ts";
import { ClaimCode } from "../../src/domain/value-objects/claim-code.ts";
import { MoneyCents } from "../../src/domain/value-objects/money-cents.ts";
import { bootstrapMongoSchema } from "../../src/persistence/mongo-schema-bootstrap.ts";
import { MongoSessionTransactionManager } from "../../src/infrastructure/mongo/mongo-session-tx-manager.ts";
import { MongoDrugRepository } from "../../src/infrastructure/mongo/mongo-drug.repository.ts";
import { MongoAssistanceRepository } from "../../src/infrastructure/mongo/mongo-assistance.repository.ts";
import { MongoInventoryRepository } from "../../src/infrastructure/mongo/mongo-inventory.repository.ts";
import { MongoReservationRepository } from "../../src/infrastructure/mongo/mongo-reservation.repository.ts";
import { MongoIdempotencyRepository } from "../../src/infrastructure/mongo/mongo-idempotency.repository.ts";
import { MongoRateLimitRepository } from "../../src/infrastructure/mongo/mongo-rate-limit.repository.ts";

const hex64 = (c) => c.repeat(64);

test("FND-M4-001/002/004/005 & SEC-001/002/003 rollback, transitions, bounded commit retry, $literal PIN, and operator guards", async () => {
  const t0 = new Date("2026-12-08T12:00:00.000Z");
  const pastExpiry = new Date(t0.getTime() + 90_000_000);
  const completedAgg = new PickupReservationAggregate({
    boardEntryId: "a13b8e4a-8d70-4cb1-9e12-3f9b2a104c88", claimCode: ClaimCode.parse("GL-7K4M9P2X"),
    idempotencyKey: "3e4c9f72-5218-4f6c-9c83-64b0f218c901", requestHash: hex64("a"), pharmacyId: "greenleaf-001",
    status: "COMPLETED", stagedBy: "BOARD_VIEWER", version: 2, counterInitials: "MC", pinHashHex: hex64("c"), pinSaltHex: "d".repeat(32),
    pinLockoutsByIp: [], globalFailedPinCount: 0, pinGlobalLockedUntil: null, lockedTotalCents: MoneyCents.of(670),
    lineItems: [{ rxcui: "617310", displayName: "Atorvastatin 20 MG Oral Tablet", quantity: 30, lockedUnitNadacCents: MoneyCents.of(9), lockedDispensingFeeCents: MoneyCents.of(400), lockedLineTotalCents: MoneyCents.of(670) }],
    createdAt: t0, updatedAt: t0, expiresAt: new Date(t0.getTime() + 86_400_000), purgeAt: new Date(t0.getTime() + 4 * 86_400_000),
  });
  assert.throws(() => completedAgg.assertStageReadyValid(2, pastExpiry), OccVersionConflictError);
  assert.throws(() => completedAgg.assertTransitionAllowed("CANCELLED", 2, pastExpiry), OccVersionConflictError);
  const readyAgg = new PickupReservationAggregate({ ...completedAgg.props, status: "READY_FOR_PICKUP" });
  assert.throws(() => readyAgg.assertTransitionAllowed("READY_FOR_PICKUP", 2, t0), OccVersionConflictError);
  assert.throws(() => readyAgg.assertTransitionAllowed("EXPIRED", 2, t0), OccVersionConflictError);

  // FND-M4-004 bounded UnknownTransactionCommitResult retries with backoff
  let sleeps = 0; let commitCalls = 0;
  const fakeClient = { startSession: () => ({ startTransaction() {}, inTransaction: () => false, async abortTransaction() {}, async endSession() {}, async commitTransaction() { commitCalls += 1; throw Object.assign(new Error("unknown"), { errorLabels: ["UnknownTransactionCommitResult"] }); } }) };
  const fakeTxMgr = new MongoSessionTransactionManager(fakeClient, { now: () => t0, nowMs: () => t0.getTime() }, async () => { sleeps += 1; });
  await assert.rejects(() => fakeTxMgr.withTransaction(async () => "ok", 0), /unknown/);
  assert.equal(commitCalls, 6);
  assert.equal(sleeps, 5);

  const replSet = await MongoMemoryReplSet.create({ binary: { version: "7.0.14" }, replSet: { count: 1 } });
  const client = new MongoClient(replSet.getUri());
  try {
    await client.connect();
    const db = client.db("carebasket_sec_test");
    await bootstrapMongoSchema(db);
    await db.collection("pharmacy_inventory").insertMany([
      { pharmacyId: "greenleaf-001", rxcui: "617310", displayName: "Atorvastatin 20 MG Oral Tablet", strength: "20 MG", doseForm: "Oral Tablet", availableUnits: 330, reservedUnits: 30, unitNadacCents: 9, dispensingFeeCents: 400, version: 1, updatedAt: t0, schemaVersion: 1 },
      { pharmacyId: "greenleaf-001", rxcui: "861007", displayName: "Metformin HCl 500 MG Oral Tablet", strength: "500 MG", doseForm: "Oral Tablet", availableUnits: 600, reservedUnits: 0, unitNadacCents: 2, dispensingFeeCents: 400, version: 1, updatedAt: t0, schemaVersion: 1 },
    ]);
    const txMgr = new MongoSessionTransactionManager(client);
    const invRepo = new MongoInventoryRepository(db);
    const resRepo = new MongoReservationRepository(db);
    const drugRepo = new MongoDrugRepository(db);
    const assistRepo = new MongoAssistanceRepository(db);
    const idemRepo = new MongoIdempotencyRepository(db);
    const rlRepo = new MongoRateLimitRepository(db);

    // FND-M4-001 restoreStockBatch must abort & rollback on null item (no partial commit!)
    await assert.rejects(() => txMgr.withTransaction((tx) => invRepo.restoreStockBatch("greenleaf-001", [{ rxcui: "617310", quantity: 30 }, { rxcui: "861007", quantity: 30 }], t0, tx)), OccVersionConflictError);
    assert.equal((await db.collection("pharmacy_inventory").findOne({ rxcui: "617310" })).availableUnits, 330);

    // FND-M4-SEC-001/002/003 operator & expression injection + negative qty + updateStatusWithOcc
    await assert.rejects(() => resRepo.recordFailedPinAttemptNonTx("GL-7K4M9P2X", "$pinScryptHash", t0), ValidationError);
    await assert.rejects(() => resRepo.findByFullCode({ $ne: "" }), ValidationError);
    await assert.rejects(() => resRepo.findPublicBoard({ $ne: "" }), ValidationError);
    await assert.rejects(() => drugRepo.findByRxcui({ $ne: "" }), ValidationError);
    await assert.rejects(() => assistRepo.findByRxcuisAndProfile(["617310"], { $ne: "" }, "MEDICARE_PART_D"), ValidationError);
    await assert.rejects(() => idemRepo.completeInTx({ scopedKey: "k", leaseToken: { $ne: "" }, httpStatus: 200, responseHeaders: {}, responseBody: {} }, {}), ValidationError);
    await assert.rejects(() => rlRepo.incrementLlmDailyTokens({ $ne: "" }, 10, t0, pastExpiry), ValidationError);
    await assert.rejects(() => txMgr.withTransaction((tx) => invRepo.tryOccDecrement("greenleaf-001", { rxcui: "617310", quantity: -30, expectedVersion: 1, quotedUnitNadacCents: 9 }, t0, tx)), ValidationError);
    await assert.rejects(() => txMgr.withTransaction((tx) => resRepo.updateStatusWithOcc("GL-7K4M9P2X", 1, "RESERVED", null, t0, tx)), ValidationError);
  } finally {
    await client.close();
    await replSet.stop();
  }
});
