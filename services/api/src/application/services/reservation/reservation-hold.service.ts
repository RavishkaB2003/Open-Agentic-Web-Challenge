import { CreateReservationRequestSchema, DISPENSING_FEE_CENTS, type ReservationReceiptDto } from "@carebasket/contracts/pharmacy";
import type { IReservationRepository } from "../../ports/repositories.ts";
import type { IClock, IPinHasher, ISseBroker } from "../../ports/runtime-ports.ts";
import { IdempotencyPayloadMismatchError } from "../../../domain/errors/domain-error.ts";
import { RxCui } from "../../../domain/value-objects/rx-cui.ts";
import type { IdempotencyLeaseCoordinator } from "../civicrx/idempotency-lease-coordinator.ts";
import type { HoldTransactionRunner } from "./hold-transaction-runner.ts";

export interface CreateHoldResult { httpStatus: 200 | 201; receipt: ReservationReceiptDto; replayed: boolean; }

export class ReservationHoldService {
  private readonly deps: {
    txRunner: HoldTransactionRunner; leaseCoordinator: IdempotencyLeaseCoordinator; reservationRepo: IReservationRepository;
    pinHasher: IPinHasher; sseBroker: ISseBroker; clock: IClock;
  };
  constructor(deps: {
    txRunner: HoldTransactionRunner; leaseCoordinator: IdempotencyLeaseCoordinator; reservationRepo: IReservationRepository;
    pinHasher: IPinHasher; sseBroker: ISseBroker; clock: IClock;
  }) { this.deps = deps; }

  async createHold(idempotencyKey: string, rawInput: unknown, now = this.deps.clock.now()): Promise<CreateHoldResult> {
    const { txRunner, leaseCoordinator, reservationRepo, pinHasher, sseBroker } = this.deps;
    const parsed = CreateReservationRequestSchema.parse(rawInput);
    const sortedItems = RxCui.sortAndDeduplicateItems(parsed.items);
    const canonicalBody = { items: sortedItems, pin: parsed.pin, counterInitials: parsed.counterInitials ?? null };
    const lease = await leaseCoordinator.acquireLease({
      endpointScope: "POST:/api/pharmacy/reservations", clientKey: idempotencyKey,
      method: "POST", canonicalPath: "/api/pharmacy/reservations", ifMatchVersion: null, body: canonicalBody, now,
    });
    if (lease.kind === "REPLAY") return { httpStatus: lease.httpStatus, receipt: lease.responseBody as unknown as ReservationReceiptDto, replayed: true };
    try {
      const existing = await reservationRepo.findByIdempotencyKey(idempotencyKey);
      if (existing) {
        if (existing.props.requestHash !== lease.requestHash) throw new IdempotencyPayloadMismatchError();
        await leaseCoordinator.releaseLeaseOnFailure(lease);
        return { httpStatus: 201, receipt: existing.toReceiptDto(), replayed: true };
      }
      const { pinHashHex, pinSaltHex } = await pinHasher.hashPin(parsed.pin);
      const txRes = await txRunner.executeCreateHoldTx({
        lease, clientAttemptId: idempotencyKey, sortedItems, counterInitials: parsed.counterInitials ?? null, pinHashHex, pinSaltHex, now,
      });
      if (!txRes.replayed) {
        sseBroker.publish("reservation.created", { entry: txRes.aggregate.toPublicBoardProjection() });
        for (const s of txRes.updatedStocks) {
          sseBroker.publish("inventory.updated", { rxcui: s.props.rxcui.value, availableUnits: s.props.availableUnits, inventoryVersion: s.props.version, dispensingFeeCents: DISPENSING_FEE_CENTS });
        }
      }
      return { httpStatus: 201, receipt: txRes.receipt, replayed: txRes.replayed };
    } catch (err) { await leaseCoordinator.releaseLeaseOnFailure(lease); throw err; }
  }
}
