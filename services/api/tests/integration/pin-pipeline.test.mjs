import test from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { bootstrapMongoSchema } from "../../src/persistence/mongo-schema-bootstrap.ts";
import { runPinLockoutPipeline } from "../../src/infrastructure/mongo/pin-lockout-pipeline.ts";

const hex64 = (n) => String(n).padStart(64, "a");

test("SLICE-M4-18 / OPP-S4-002 PIN pipeline preserves active 15m lock across window rollover, caps 20 global & 100 IP entries under strict schema", async () => {
  const replSet = await MongoMemoryReplSet.create({ binary: { version: "7.0.14" }, replSet: { count: 1 } });
  const client = new MongoClient(replSet.getUri());
  try {
    await client.connect();
    const db = client.db("carebasket_pin_test");
    await bootstrapMongoSchema(db);
    const col = db.collection("pickup_reservations");
    const t0 = new Date("2026-12-08T12:00:00.000Z");
    await col.insertOne({
      reservationCode: "GL-7K4M9P2X", boardEntryId: "a13b8e4a-8d70-4cb1-9e12-3f9b2a104c88", maskedCode: "GL-****2X",
      clientAttemptId: "3e4c9f72-5218-4f6c-9c83-64b0f218c901", requestHash: hex64(1), pharmacyId: "greenleaf-001",
      status: "RESERVED", stagedBy: null, counterInitials: "MC",
      lineItems: [{ rxcui: "617310", displayName: "Atorvastatin 20 MG Oral Tablet", quantity: 30, lockedUnitNadacCents: 9, lockedDispensingFeeCents: 400, lockedLineTotalCents: 670 }],
      lockedTotalCents: 670, pinSalt: "9f82d1a044b6c301e7f9103c5d8a2241", pinScryptHash: hex64(2),
      globalFailedPinAttempts: 0, pinGlobalLockedUntil: null, pinLockoutsByIp: [],
      version: 1, createdAt: t0, updatedAt: t0, expiresAt: new Date(t0.getTime() + 86_400_000), purgeAt: new Date(t0.getTime() + 4 * 86_400_000), schemaVersion: 1,
    });

    const ipA = hex64(10);
    for (let i = 1; i <= 4; i += 1) {
      const r = await runPinLockoutPipeline(col, "GL-7K4M9P2X", ipA, new Date(t0.getTime() + i * 1000));
      assert.equal(r.ipFailedAttempts, i);
      assert.equal(r.ipLockedUntil, null);
    }
    // 5th attempt at t0 + 14m59.99s triggers 15m lock
    const tLockTrigger = new Date(t0.getTime() + 14 * 60_000 + 59_990);
    const r5 = await runPinLockoutPipeline(col, "GL-7K4M9P2X", ipA, tLockTrigger);
    assert.equal(r5.ipFailedAttempts, 5);
    assert.ok(r5.ipLockedUntil && r5.ipLockedUntil.getTime() === tLockTrigger.getTime() + 15 * 60_000);

    // 20ms past original 15m window rollover: active lock MUST NOT reset!
    const r6 = await runPinLockoutPipeline(col, "GL-7K4M9P2X", ipA, new Date(t0.getTime() + 15 * 60_000 + 2000));
    assert.equal(r6.ipFailedAttempts, 5);
    assert.equal(r6.ipLockedUntil.getTime(), r5.ipLockedUntil.getTime());

    // 105 distinct IPs cap array at <= 100 and trigger global 20-attempt lock
    let last;
    for (let k = 1; k <= 105; k += 1) {
      last = await runPinLockoutPipeline(col, "GL-7K4M9P2X", hex64(100 + k), new Date(tLockTrigger.getTime() + 3000 + k));
    }
    assert.equal(last.globalFailedAttempts, 20);
    assert.ok(last.globalLockedUntil.getUTCFullYear() === 9999);
    const doc = await col.findOne({ reservationCode: "GL-7K4M9P2X" });
    assert.equal(doc.pinLockoutsByIp.length, 100);
  } finally {
    await client.close();
    await replSet.stop();
  }
});
