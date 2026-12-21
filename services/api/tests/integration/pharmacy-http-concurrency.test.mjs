import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { handleMcpProxy } from "../../../../apps/civicrx-web/api/mcp-proxy.ts";
import { parseEnvConfig } from "../../src/config/env-config.ts";
import { ApiContainer } from "../../src/container.ts";
import { IDEMPOTENCY_RECORDS_COLLECTION } from "../../src/persistence/validators/index.ts";
import { runSeed } from "../../src/seeds/seed-runner.ts";

const ENV = parseEnvConfig({
  NODE_ENV: "test", MONGODB_URI: "mongodb://127.0.0.1:27017", MONGODB_DB: "cb_pharm_matrix",
  IP_HASH_PEPPER: "pepper-1234567890-abcdef", EDGE_PROXY_SECRET: "edge-secret-1234567890",
  DEMO_PHARMACIST_TOKEN: "pharm-token-1234567890", OTARI_API_KEY: "otari-key-12345", BACKUP_LLM_API_KEY: "backup-key-12345",
});
const GL = ENV.GREENLEAF_ORIGIN; const CB = ENV.CAREBASKET_ORIGIN;

test("Real Express 5 + MongoDB 7.0.14 pharmacy API matrix: parallel OCC 409, 202 pending, scrypt PIN 403->429->UNLOCK, masked SSE, and mcp-proxy", async () => {
  const replSet = await MongoMemoryReplSet.create({ binary: { version: "7.0.14" }, replSet: { count: 1 } });
  const client = new MongoClient(replSet.getUri(), { maxPoolSize: 10 });
  await client.connect();
  const db = client.db(ENV.MONGODB_DB);
  await runSeed(db);
  const logs = [];
  const container = ApiContainer.create(ENV, client, { logger: (rec) => logs.push(rec), pharmacyReadCap: 60, pharmacyWriteCap: 30, sseHeartbeatMs: 0 });
  const server = await new Promise((resolve) => { const s = container.app.listen(0, "127.0.0.1", () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const sseAbort = new AbortController(); let sseText = "";
  try {
    const sseRes = await fetch(`${base}/api/pharmacy/events`, { headers: { Origin: GL }, signal: sseAbort.signal });
    assert.equal(sseRes.status, 200); assert.equal(sseRes.headers.get("x-accel-buffering"), "no");
    const reader = sseRes.body.getReader(); const dec = new TextDecoder();
    const pump = (async () => { try { while (true) { const { done, value } = await reader.read(); if (done) break; sseText += dec.decode(value, { stream: true }); } } catch { /* abort */ } })();
    const inv = await (await fetch(`${base}/api/pharmacy/inventory`)).json();
    const m = inv.items.find((i) => i.rxcui === "861007");
    const quote = await (await fetch(`${base}/api/pharmacy/quotes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ rxcui: "861007", quantity: 30 }] }) })).json();
    assert.equal(quote.totalCents, m.unitNadacCents * 30 + 400);

    const [k1, k2] = [randomUUID(), randomUUID()];
    const body = JSON.stringify({ items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: m.version, quotedUnitNadacCents: m.unitNadacCents }], pin: "4821", counterInitials: "RB" });
    const [r1, r2] = await Promise.all([
      fetch(`${base}/api/pharmacy/reservations`, { method: "POST", headers: { Origin: GL, "Content-Type": "application/json", "Idempotency-Key": k1 }, body }),
      fetch(`${base}/api/pharmacy/reservations`, { method: "POST", headers: { Origin: GL, "Content-Type": "application/json", "Idempotency-Key": k2 }, body }),
    ]);
    const [b1, b2] = await Promise.all([r1.json(), r2.json()]);
    const winner = r1.status === 201 ? { k: k1, body: b1 } : { k: k2, body: b2 };
    const loser = r1.status === 409 ? { k: k1, body: b1 } : { k: k2, body: b2 };
    assert.equal([r1.status, r2.status].sort().join(","), "201,409");
    assert.ok(loser.body.error.currentResource);
    assert.equal(await db.collection(IDEMPOTENCY_RECORDS_COLLECTION).findOne({ scopedKey: `POST:/api/pharmacy/reservations:${loser.k}` }), null);

    const byIdem = await fetch(`${base}/api/pharmacy/reservations/by-idempotency/${winner.k}`, { headers: { Origin: CB } });
    assert.equal(byIdem.status, 200); assert.equal((await byIdem.json()).found, true);
    const pendingKey = randomUUID();
    await db.collection(IDEMPOTENCY_RECORDS_COLLECTION).insertOne({
      scopedKey: `POST:/api/pharmacy/reservations:${pendingKey}`, endpointScope: "POST:/api/pharmacy/reservations", clientKey: pendingKey,
      requestHash: "a".repeat(64), state: "IN_FLIGHT", leaseToken: randomUUID(), leaseExpiresAt: new Date(Date.now() + 15_000),
      httpStatus: null, responseHeaders: null, responseBody: null, createdAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000), schemaVersion: 1,
    });
    assert.equal((await fetch(`${base}/api/pharmacy/reservations/by-idempotency/${pendingKey}`, { headers: { Origin: CB } })).status, 202);
    assert.equal((await fetch(`${base}/api/pharmacy/reservations`, { headers: { Origin: CB } })).status, 403);
    assert.equal((await fetch(`${base}/api/pharmacy/reservations`, { headers: { Origin: GL } })).status, 200);

    const stgBad = await fetch(`${base}/api/pharmacy/board/${winner.body.boardEntryId}/stage-ready`, {
      method: "PATCH", headers: { Origin: GL, "Content-Type": "application/json", "Idempotency-Key": randomUUID(), "If-Match": '"1"' }, body: JSON.stringify({ expectedVersion: 1, extraKey: true }),
    });
    assert.equal(stgBad.status, 400);
    assert.equal((await fetch(`${base}/api/pharmacy/events?$ne=1`, { headers: { Origin: GL } })).status, 400);
    const stg = await fetch(`${base}/api/pharmacy/board/${winner.body.boardEntryId}/stage-ready`, {
      method: "PATCH", headers: { Origin: GL, "Content-Type": "application/json", "Idempotency-Key": randomUUID(), "If-Match": '"1"' }, body: JSON.stringify({ expectedVersion: 1 }),
    });
    assert.equal(stg.status, 200);
    const patchStatus = (payload, extra = {}) => fetch(`${base}/api/pharmacy/reservations/${winner.body.reservationCode}/status`, {
      method: "PATCH", headers: { Origin: GL, "Content-Type": "application/json", "Idempotency-Key": randomUUID(), "If-Match": '"2"', ...extra }, body: JSON.stringify(payload),
    });
    for (let i = 0; i < 4; i += 1) assert.equal((await patchStatus({ targetStatus: "COMPLETED", verificationMode: "CUSTOMER_PIN", pin: "0000", expectedVersion: 2 })).status, 403);
    assert.equal((await patchStatus({ targetStatus: "COMPLETED", verificationMode: "CUSTOMER_PIN", pin: "0000", expectedVersion: 2 })).status, 429);
    assert.equal((await patchStatus({ targetStatus: "UNLOCK", verificationMode: "PHARMACIST_OVERRIDE", expectedVersion: 2 })).status, 401);
    assert.equal((await patchStatus({ targetStatus: "UNLOCK", verificationMode: "PHARMACIST_OVERRIDE", expectedVersion: 2 }, { "X-Pharmacist-Token": "wrong" })).status, 403);
    assert.equal((await patchStatus({ targetStatus: "UNLOCK", verificationMode: "PHARMACIST_OVERRIDE", expectedVersion: 2 }, { "X-Pharmacist-Token": ENV.DEMO_PHARMACIST_TOKEN })).status, 200);
    assert.equal((await patchStatus({ targetStatus: "COMPLETED", verificationMode: "CUSTOMER_PIN", pin: "4821", expectedVersion: 2 })).status, 200);

    await new Promise((r) => setTimeout(r, 120));
    assert.match(sseText, /event: reservation\.created/); assert.match(sseText, /event: reservation\.updated/);
    assert.ok(!sseText.includes(winner.body.reservationCode));
    const proxyRes = await handleMcpProxy(new Request("https://civicrx.example/mcp", {
      method: "POST", headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "198.51.100.42" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    }), { API_UPSTREAM_ORIGIN: base, EDGE_PROXY_SECRET: ENV.EDGE_PROXY_SECRET });
    assert.equal(proxyRes.status, 200);
    assert.ok(proxyRes.headers.get("x-correlation-id"));
    const proxyDown = await handleMcpProxy(new Request("https://civicrx.example/mcp", { method: "POST", body: "{}" }), { API_UPSTREAM_ORIGIN: "https://down.invalid", EDGE_PROXY_SECRET: ENV.EDGE_PROXY_SECRET }, async () => { throw new Error("ECONNREFUSED"); });
    assert.equal(proxyDown.status, 502);
    assert.equal(proxyDown.headers.get("access-control-allow-origin"), "*");
    assert.ok(!JSON.stringify(logs).includes(winner.body.reservationCode));
    assert.ok(!JSON.stringify(logs).includes(winner.k));
    sseAbort.abort(); await pump;
  } finally {
    sseAbort.abort(); await container.dispose();
    await new Promise((r) => server.close(r)); await client.close(); await replSet.stop();
  }
});
