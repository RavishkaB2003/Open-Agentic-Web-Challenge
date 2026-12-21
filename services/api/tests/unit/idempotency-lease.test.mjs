import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { canonicalizeJson, computeRequestHash, IdempotencyLeaseCoordinator } from "../../src/application/services/civicrx/idempotency-lease-coordinator.ts";
import { IdempotencyInFlightError, ValidationError } from "../../src/domain/errors/domain-error.ts";

test("IdempotencyLeaseCoordinator computes deterministic JCS hashes, fences leaseToken, and releases on failure", async () => {
  assert.equal(canonicalizeJson({ b: 2, a: { d: 4, c: 3 } }), '{"a":{"c":3,"d":4},"b":2}');
  const h1 = computeRequestHash({ method: "patch", canonicalPath: "/api/pharmacy/board/1/stage-ready", ifMatchVersion: 1, body: { b: 2, a: 1 } });
  const h2 = computeRequestHash({ method: "PATCH", canonicalPath: "/api/pharmacy/board/1/stage-ready", ifMatchVersion: 1, body: { a: 1, b: 2 } });
  const h3 = computeRequestHash({ method: "PATCH", canonicalPath: "/api/pharmacy/board/1/stage-ready", ifMatchVersion: 2, body: { a: 1, b: 2 } });
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);

  const released = [];
  let completeReturn = true;
  const repo = {
    findByScopedKey: async () => null,
    acquireOrReplayLease: async (i) => ({ kind: "ACQUIRED", scopedKey: `${i.endpointScope}:${i.clientKey}`, leaseToken: i.leaseToken }),
    completeInTx: async () => completeReturn,
    releaseLeaseOnFailure: async (k, t) => { released.push([k, t]); },
  };
  const coord = new IdempotencyLeaseCoordinator({
    idempotencyRepo: repo,
    idGenerator: { randomUuidV4: () => randomUUID(), randomBytes: () => new Uint8Array(5) },
    clock: { now: () => new Date("2026-05-01T00:00:00Z"), nowMs: () => Date.parse("2026-05-01T00:00:00Z") },
  });
  await assert.rejects(() => coord.acquireLease({ endpointScope: "POST:/api/pharmacy/reservations", clientKey: "not-a-uuid", method: "POST", canonicalPath: "/api/pharmacy/reservations", ifMatchVersion: null, body: {} }), ValidationError);
  const lease = await coord.acquireLease({ endpointScope: "POST:/api/pharmacy/reservations", clientKey: randomUUID(), method: "POST", canonicalPath: "/api/pharmacy/reservations", ifMatchVersion: null, body: {} });
  assert.equal(lease.kind, "ACQUIRED");
  completeReturn = false;
  await assert.rejects(() => coord.completeInTx(lease, { httpStatus: 201, responseBody: { ok: true } }, { __opaqueTxContext: true }), IdempotencyInFlightError);
  await coord.releaseLeaseOnFailure(lease);
  assert.equal(released.length, 1);
});
