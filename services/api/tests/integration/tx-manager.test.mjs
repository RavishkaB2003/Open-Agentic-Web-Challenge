import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { ValidationError, TransactionConflictExhaustedError } from "../../src/domain/errors/domain-error.ts";
import { MongoSessionTransactionManager, unwrapMongoSession } from "../../src/infrastructure/mongo/mongo-session-tx-manager.ts";

test("SLICE-M4-15 explicit tx manager commits/aborts atomically, retries code 112 <= 2x, never retries DomainError, bans session.withTransaction", async () => {
  const src = fs.readFileSync(path.resolve(import.meta.dirname, "../../src/infrastructure/mongo/mongo-session-tx-manager.ts"), "utf8");
  assert.ok(!/session\.withTransaction\s*\(/.test(src), "session.withTransaction() is banned");

  const replSet = await MongoMemoryReplSet.create({ binary: { version: "7.0.14" }, replSet: { count: 1 } });
  const client = new MongoClient(replSet.getUri());
  try {
    await client.connect();
    const db = client.db("carebasket_tx_test");
    await db.createCollection("tx_items");
    const txMgr = new MongoSessionTransactionManager(client, undefined, async () => undefined);

    // 1. Atomic commit
    await txMgr.withTransaction(async (tx) => {
      await db.collection("tx_items").insertOne({ k: "committed" }, { session: unwrapMongoSession(tx) });
    });
    assert.equal(await db.collection("tx_items").countDocuments({ k: "committed" }), 1);

    // 2. DomainError aborts without retrying
    let domainAttempts = 0;
    await assert.rejects(() => txMgr.withTransaction(async (tx) => {
      domainAttempts += 1;
      await db.collection("tx_items").insertOne({ k: "aborted" }, { session: unwrapMongoSession(tx) });
      throw new ValidationError("deterministic");
    }), ValidationError);
    assert.equal(domainAttempts, 1);
    assert.equal(await db.collection("tx_items").countDocuments({ k: "aborted" }), 0);

    // 3. Exhausted code 112 retries exactly 3 total attempts (1 + 2 retries) -> TransactionConflictExhaustedError
    let conflictAttempts = 0;
    await assert.rejects(() => txMgr.withTransaction(async () => {
      conflictAttempts += 1;
      throw Object.assign(new Error("WriteConflict"), { code: 112, errorLabels: ["TransientTransactionError"] });
    }, 2), TransactionConflictExhaustedError);
    assert.equal(conflictAttempts, 3);
  } finally {
    await client.close();
    await replSet.stop();
  }
});
