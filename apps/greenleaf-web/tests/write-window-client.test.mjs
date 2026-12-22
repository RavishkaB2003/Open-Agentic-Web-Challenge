import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_ATTEMPT_STORAGE_KEY, WriteWindowClient } from "../src/bridge/write-window-client.ts";

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";
const BOARD_ID = "22222222-2222-4222-8222-222222222222";
const QUOTE = {
  pharmacyId: "greenleaf-001", quotedAt: "2026-12-22T10:00:00.000Z", totalCents: 520,
  lines: [{ rxcui: "861007", displayName: "Metformin 500mg", quantity: 30, unitNadacCents: 4, dispensingFeeCents: 400, lineTotalCents: 520, availableUnits: 90, inStock: true, inventoryVersion: 3 }],
};
const RECEIPT = {
  reservationCode: "GL-8492K7MP", maskedCode: "GL-****MP", boardEntryId: BOARD_ID, clientAttemptId: ATTEMPT_ID,
  pharmacyId: "greenleaf-001", status: "RESERVED", counterInitials: "AB",
  lineItems: [{ rxcui: "861007", displayName: "Metformin 500mg", quantity: 30, unitNadacCents: 4, dispensingFeeCents: 400, lineTotalCents: 520 }],
  lockedTotalCents: 520, version: 1, createdAt: "2026-12-22T10:01:00.000Z", expiresAt: "2026-12-23T10:01:00.000Z",
};

function makeStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
}

test("fetchQuote posts to /api/pharmacy/quotes and validates response", async () => {
  let calledUrl = "";
  const client = new WriteWindowClient({
    apiBaseUrl: "http://localhost:4000", storage: makeStorage(),
    fetch: async (url) => { calledUrl = String(url); return new Response(JSON.stringify(QUOTE), { status: 200 }); },
  });
  const q = await client.fetchQuote([{ rxcui: "861007", quantity: 30 }]);
  assert.equal(calledUrl, "http://localhost:4000/api/pharmacy/quotes");
  assert.equal(q.totalCents, 520);
});

test("submitReservation persists attempt BEFORE fetch, sends Idempotency-Key, and does zero auto-retries on drop", async () => {
  const storage = makeStorage();
  let calls = 0; let seenKey = ""; let persistedDuringFetch = null;
  const client = new WriteWindowClient({
    apiBaseUrl: "http://localhost:4000", storage,
    fetch: async (_url, init) => {
      calls += 1;
      seenKey = init?.headers?.["idempotency-key"] ?? "";
      persistedDuringFetch = storage.getItem(ACTIVE_ATTEMPT_STORAGE_KEY);
      throw new Error("ECONNRESET");
    },
  });
  const res = await client.submitReservation({ clientAttemptId: ATTEMPT_ID, quote: QUOTE, pin: "1234", counterInitials: "ab" });
  assert.equal(calls, 1);
  assert.equal(seenKey, ATTEMPT_ID);
  assert.equal(persistedDuringFetch, ATTEMPT_ID);
  assert.equal(res.outcome, "unknown");
  assert.equal(client.getPersistedAttemptId(), ATTEMPT_ID);
});

test("pollHoldStatus handles 202 pending then 200 found and clears persisted attempt", async () => {
  const storage = makeStorage();
  storage.setItem(ACTIVE_ATTEMPT_STORAGE_KEY, ATTEMPT_ID);
  let step = 0;
  const client = new WriteWindowClient({
    apiBaseUrl: "http://localhost:4000", storage,
    fetch: async () => {
      step += 1;
      if (step === 1) return new Response(JSON.stringify({ pending: true, retryAfterSeconds: 2 }), { status: 202 });
      return new Response(JSON.stringify({ found: true, receipt: RECEIPT }), { status: 200 });
    },
  });
  const pending = await client.pollHoldStatus(ATTEMPT_ID);
  assert.equal("pending" in pending && pending.pending, true);
  assert.equal(client.getPersistedAttemptId(), ATTEMPT_ID);
  const done = await client.pollHoldStatus(ATTEMPT_ID);
  assert.equal("found" in done && done.found, true);
  assert.equal(client.getPersistedAttemptId(), null);
});

test("submitReservation handles mid-body json drop, 500/202, 409 IDEMPOTENCY_IN_FLIGHT, and 200 found:false", async () => {
  const storage = makeStorage();
  const broken201 = { status: 201, async json() { throw new Error("TRUNCATED_BODY"); } };
  const c1 = new WriteWindowClient({ apiBaseUrl: "http://localhost:4000", storage, fetch: async () => broken201 });
  const r1 = await c1.submitReservation({ clientAttemptId: ATTEMPT_ID, quote: QUOTE, pin: "1234" });
  assert.equal(r1.outcome, "unknown");
  assert.equal(r1.reason, "RESPONSE_READ_FAILED");
  assert.equal(c1.getPersistedAttemptId(), ATTEMPT_ID);

  const c2 = new WriteWindowClient({
    apiBaseUrl: "http://localhost:4000", storage,
    fetch: async () => new Response(JSON.stringify({ error: { code: "IDEMPOTENCY_IN_FLIGHT", message: "In flight" } }), { status: 409 }),
  });
  const r2 = await c2.submitReservation({ clientAttemptId: ATTEMPT_ID, quote: QUOTE, pin: "1234" });
  assert.equal(r2.outcome, "unknown");
  assert.equal(r2.reason, "IDEMPOTENCY_IN_FLIGHT");
  assert.equal(c2.getPersistedAttemptId(), ATTEMPT_ID);

  const c3 = new WriteWindowClient({ apiBaseUrl: "http://localhost:4000", storage, fetch: async () => new Response("err", { status: 503 }) });
  assert.equal((await c3.submitReservation({ clientAttemptId: ATTEMPT_ID, quote: QUOTE, pin: "1234" })).outcome, "unknown");

  const c4 = new WriteWindowClient({ apiBaseUrl: "http://localhost:4000", storage, fetch: async () => new Response(JSON.stringify({ found: false }), { status: 200 }) });
  const nf = await c4.pollHoldStatus(ATTEMPT_ID);
  assert.equal("found" in nf && nf.found, false);
  assert.equal(c4.getPersistedAttemptId(), null);
});
