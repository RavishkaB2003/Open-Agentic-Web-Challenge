import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { IdempotencyLeaseCoordinator } from "../../src/application/services/civicrx/idempotency-lease-coordinator.ts";
import { HoldTransactionRunner } from "../../src/application/services/reservation/hold-transaction-runner.ts";
import { ReservationExpirySweeper } from "../../src/application/services/reservation/reservation-expiry-sweeper.ts";
import { ReservationHoldService } from "../../src/application/services/reservation/reservation-hold.service.ts";
import { StageBoardReadyUseCase } from "../../src/application/services/reservation/stage-board-ready.usecase.ts";
import { OccVersionConflictError, ReservationExpiredError, TransactionConflictExhaustedError } from "../../src/domain/errors/domain-error.ts";
import { createInMemoryPharmacyRepos } from "../doubles/in-memory-pharmacy-repos.mjs";

test("StageBoardReadyUseCase stages RESERVED -> READY_FOR_PICKUP with OCC, replays idempotently, and releases lease on conflict/expiry", async () => {
  const now = new Date("2026-05-01T12:00:00Z");
  const clock = { now: () => now, nowMs: () => now.getTime() };
  const r = createInMemoryPharmacyRepos(now);
  const leaseCoordinator = new IdempotencyLeaseCoordinator({ idempotencyRepo: r.idempotencyRepo, idGenerator: r.idGenerator, clock });
  const txRunner = new HoldTransactionRunner({ txManager: r.txManager, inventoryRepo: r.inventoryRepo, reservationRepo: r.reservationRepo, leaseCoordinator, idGenerator: r.idGenerator });
  const holdSvc = new ReservationHoldService({ txRunner, leaseCoordinator, reservationRepo: r.reservationRepo, pinHasher: r.pinHasher, sseBroker: r.sseBroker, clock });
  const sweeper = new ReservationExpirySweeper({ txManager: r.txManager, reservationRepo: r.reservationRepo, inventoryRepo: r.inventoryRepo, sseBroker: r.sseBroker, clock });
  const useCase = new StageBoardReadyUseCase({ txManager: r.txManager, reservationRepo: r.reservationRepo, leaseCoordinator, expirySweeper: sweeper, sseBroker: r.sseBroker, clock });

  const { receipt } = await holdSvc.createHold(randomUUID(), { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: 1, quotedUnitNadacCents: r.inv.get("861007").props.unitNadacCents.cents }], pin: "4821" }, now);
  const k = randomUUID();
  const s1 = await useCase.stageReady({ boardEntryId: receipt.boardEntryId, idempotencyKey: k, expectedVersion: 1, stagedBy: "BOARD_VIEWER", now });
  assert.equal(s1.entry.status, "READY_FOR_PICKUP");
  assert.equal(s1.entry.stagedBy, "BOARD_VIEWER");
  assert.equal(s1.entry.version, 2);
  const s2 = await useCase.stageReady({ boardEntryId: receipt.boardEntryId, idempotencyKey: k, expectedVersion: 1, stagedBy: "BOARD_VIEWER", now });
  assert.equal(s2.replayed, true);

  const staleKey = randomUUID();
  await assert.rejects(() => useCase.stageReady({ boardEntryId: receipt.boardEntryId, idempotencyKey: staleKey, expectedVersion: 1, stagedBy: "BOARD_VIEWER", now }), OccVersionConflictError);
  assert.equal(r.idem.has(`PATCH:/api/pharmacy/board/stage-ready:${staleKey}`), false);

  const late = new Date(now.getTime() + 25 * 3_600_000);
  await assert.rejects(() => useCase.stageReady({ boardEntryId: receipt.boardEntryId, idempotencyKey: randomUUID(), expectedVersion: 2, stagedBy: "BOARD_VIEWER", now: late }), ReservationExpiredError);

  const { receipt: h2 } = await holdSvc.createHold(randomUUID(), { items: [{ rxcui: "861007", quantity: 30, expectedInventoryVersion: r.inv.get("861007").props.version, quotedUnitNadacCents: r.inv.get("861007").props.unitNadacCents.cents }], pin: "1111" }, now);
  const conflictUc = new StageBoardReadyUseCase({ txManager: { withTransaction: async () => { throw new TransactionConflictExhaustedError(); } }, reservationRepo: r.reservationRepo, leaseCoordinator, expirySweeper: sweeper, sseBroker: r.sseBroker, clock });
  await assert.rejects(() => conflictUc.stageReady({ boardEntryId: h2.boardEntryId, idempotencyKey: randomUUID(), expectedVersion: 1, stagedBy: "BOARD_VIEWER", now }), (e) => e instanceof OccVersionConflictError && Boolean(e.currentResource));
});
