import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { IdempotencyLookupResponseSchema, PublicBoardEntryDtoSchema } from "@carebasket/contracts/pharmacy";
import { IdempotencyLeaseCoordinator } from "../../src/application/services/civicrx/idempotency-lease-coordinator.ts";
import { HoldTransactionRunner } from "../../src/application/services/reservation/hold-transaction-runner.ts";
import { ReservationHoldService } from "../../src/application/services/reservation/reservation-hold.service.ts";
import { ReservationQueryService } from "../../src/application/services/reservation/reservation-query.service.ts";
import { ResourceNotFoundError, ValidationError } from "../../src/domain/errors/domain-error.ts";
import { createInMemoryPharmacyRepos } from "../doubles/in-memory-pharmacy-repos.mjs";

test("ReservationQueryService masks public board, validates GL-XXXXXXXX, and returns 202 only for active IN_FLIGHT leases", async () => {
  const now = new Date("2026-05-01T12:00:00Z");
  const clock = { now: () => now, nowMs: () => now.getTime() };
  const r = createInMemoryPharmacyRepos(now);
  const leaseCoordinator = new IdempotencyLeaseCoordinator({ idempotencyRepo: r.idempotencyRepo, idGenerator: r.idGenerator, clock });
  const txRunner = new HoldTransactionRunner({ txManager: r.txManager, inventoryRepo: r.inventoryRepo, reservationRepo: r.reservationRepo, leaseCoordinator, idGenerator: r.idGenerator });
  const holdSvc = new ReservationHoldService({ txRunner, leaseCoordinator, reservationRepo: r.reservationRepo, pinHasher: r.pinHasher, sseBroker: r.sseBroker, clock });
  const querySvc = new ReservationQueryService({ reservationRepo: r.reservationRepo, idempotencyRepo: r.idempotencyRepo, clock });

  const k = randomUUID();
  const stock = r.inv.get("861007");
  const { receipt } = await holdSvc.createHold(k, { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: 1, quotedUnitNadacCents: stock.props.unitNadacCents.cents }], pin: "1234" }, now);
  const board = await querySvc.listPublicBoard();
  assert.equal(board.length, 1);
  PublicBoardEntryDtoSchema.parse(board[0]);
  assert.ok(!JSON.stringify(board).includes(receipt.reservationCode));

  const byCode = await querySvc.lookupByFullCode(receipt.reservationCode);
  assert.equal(byCode.boardEntryId, receipt.boardEntryId);
  await assert.rejects(() => querySvc.lookupByFullCode("GL-INVALID!"), ValidationError);
  await assert.rejects(() => querySvc.lookupByFullCode("GL-23456789"), ResourceNotFoundError);

  const found = await querySvc.lookupByIdempotency(k, now);
  assert.equal(found.httpStatus, 200);
  IdempotencyLookupResponseSchema.parse(found.body);
  assert.equal(found.body.found, true);

  const pendingKey = randomUUID();
  await r.idempotencyRepo.acquireOrReplayLease({ endpointScope: "POST:/api/pharmacy/reservations", clientKey: pendingKey, requestHash: "a".repeat(64), leaseToken: randomUUID(), now, leaseTtlMs: 15_000 });
  const p202 = await querySvc.lookupByIdempotency(pendingKey, now);
  assert.equal(p202.httpStatus, 202);
  IdempotencyLookupResponseSchema.parse(p202.body);
  const expired = await querySvc.lookupByIdempotency(pendingKey, new Date(now.getTime() + 20_000));
  assert.equal(expired.httpStatus, 200);
  assert.equal(expired.body.found, false);
});
