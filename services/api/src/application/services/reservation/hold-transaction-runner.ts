import type { ReservationReceiptDto } from "@carebasket/contracts/pharmacy";
import type { IInventoryRepository, IReservationRepository } from "../../ports/repositories.ts";
import type { IIdGenerator } from "../../ports/runtime-ports.ts";
import type { ITransactionManager } from "../../ports/transaction-manager.ts";
import { DISPENSING_FEE_CENTS, type PharmacyInventoryStock } from "../../../domain/entities/pharmacy-inventory-stock.ts";
import { PickupReservationAggregate, type HoldLineItem } from "../../../domain/entities/pickup-reservation-aggregate.ts";
import { IdempotencyPayloadMismatchError, OccVersionConflictError, ResourceNotFoundError, TransactionConflictExhaustedError } from "../../../domain/errors/domain-error.ts";
import { ClaimCode } from "../../../domain/value-objects/claim-code.ts";
import { MoneyCents } from "../../../domain/value-objects/money-cents.ts";
import type { AcquiredLease, IdempotencyLeaseCoordinator } from "../civicrx/idempotency-lease-coordinator.ts";
import { DEFAULT_PHARMACY_ID } from "../civicrx/pharmacy-inventory.service.ts";

export interface HoldItemSpec { rxcui: string; quantity: 30 | 60 | 90; expectedInventoryVersion: number; quotedUnitNadacCents: number; }
export interface HoldTxParams {
  lease: AcquiredLease; clientAttemptId: string; sortedItems: ReadonlyArray<HoldItemSpec>;
  counterInitials: string | null; pinHashHex: string; pinSaltHex: string; now: Date;
}
export interface CreateHoldTxResult {
  aggregate: PickupReservationAggregate; receipt: ReservationReceiptDto;
  updatedStocks: PharmacyInventoryStock[]; replayed: boolean;
}
class InventoryConflictSignal extends Error { readonly item: HoldItemSpec; constructor(item: HoldItemSpec) { super("INVENTORY_CONFLICT"); this.item = item; } }

export class HoldTransactionRunner {
  private readonly deps: {
    txManager: ITransactionManager; inventoryRepo: IInventoryRepository; reservationRepo: IReservationRepository;
    leaseCoordinator: IdempotencyLeaseCoordinator; idGenerator: IIdGenerator; pharmacyId?: string;
  };
  private readonly pharmacyId: string;

  constructor(deps: {
    txManager: ITransactionManager; inventoryRepo: IInventoryRepository; reservationRepo: IReservationRepository;
    leaseCoordinator: IdempotencyLeaseCoordinator; idGenerator: IIdGenerator; pharmacyId?: string;
  }) { this.deps = deps; this.pharmacyId = deps.pharmacyId ?? DEFAULT_PHARMACY_ID; }

  async executeCreateHoldTx(params: HoldTxParams): Promise<CreateHoldTxResult> {
    const { txManager, inventoryRepo, reservationRepo, leaseCoordinator, idGenerator } = this.deps;
    for (let mintAttempt = 0; mintAttempt < 3; mintAttempt += 1) {
      try {
        return await txManager.withTransaction(async (tx) => {
          const updatedStocks: PharmacyInventoryStock[] = [];
          const lineItems: HoldLineItem[] = [];
          let lockedTotal = MoneyCents.of(0);
          for (const item of params.sortedItems) {
            const stock = await inventoryRepo.tryOccDecrement(this.pharmacyId, {
              rxcui: item.rxcui, quantity: item.quantity, expectedVersion: item.expectedInventoryVersion, quotedUnitNadacCents: item.quotedUnitNadacCents,
            }, params.now, tx);
            if (!stock) throw new InventoryConflictSignal(item);
            updatedStocks.push(stock);
            const lineTotal = stock.computeLineTotalCents(item.quantity);
            lockedTotal = lockedTotal.add(lineTotal);
            lineItems.push({
              rxcui: item.rxcui, displayName: stock.props.displayName, quantity: item.quantity,
              lockedUnitNadacCents: stock.props.unitNadacCents, lockedDispensingFeeCents: MoneyCents.of(DISPENSING_FEE_CENTS), lockedLineTotalCents: lineTotal,
            });
          }
          const aggregate = new PickupReservationAggregate({
            boardEntryId: idGenerator.randomUuidV4(), claimCode: ClaimCode.mint(idGenerator.randomBytes(5)),
            idempotencyKey: params.clientAttemptId, requestHash: params.lease.requestHash, pharmacyId: this.pharmacyId,
            status: "RESERVED", stagedBy: null, version: 1, counterInitials: params.counterInitials,
            pinHashHex: params.pinHashHex, pinSaltHex: params.pinSaltHex, pinLockoutsByIp: [], globalFailedPinCount: 0,
            pinGlobalLockedUntil: null, lockedTotalCents: lockedTotal, lineItems, createdAt: params.now, updatedAt: params.now,
            expiresAt: new Date(params.now.getTime() + 24 * 3_600_000), purgeAt: new Date(params.now.getTime() + 96 * 3_600_000),
          });
          const receipt = aggregate.toReceiptDto();
          await reservationRepo.insert(aggregate, tx);
          await leaseCoordinator.completeInTx(params.lease, { httpStatus: 201, responseBody: receipt as unknown as Record<string, unknown> }, tx);
          return { aggregate, receipt, updatedStocks, replayed: false };
        });
      } catch (err) {
        if (err instanceof InventoryConflictSignal) {
          const [fresh] = await inventoryRepo.findByRxcuis(this.pharmacyId, [err.item.rxcui]);
          if (!fresh) throw new ResourceNotFoundError(`Medication RxCUI "${err.item.rxcui}" is not stocked at ${this.pharmacyId}`);
          fresh.assertHoldable(err.item.quantity, err.item.expectedInventoryVersion, err.item.quotedUnitNadacCents);
          throw new OccVersionConflictError(`Inventory conflict for ${err.item.rxcui}`, { currentResource: fresh.toCurrentResource() });
        }
        if (err instanceof TransactionConflictExhaustedError) {
          const fresh = await inventoryRepo.findByRxcuis(this.pharmacyId, params.sortedItems.map((i) => i.rxcui));
          throw new OccVersionConflictError("Concurrent inventory write conflict", { currentResource: { items: fresh.map((s) => s.toCurrentResource()) } });
        }
        const dup = err as { code?: number; keyPattern?: Record<string, unknown> } | null;
        if (dup?.code === 11000) {
          const keys = Object.keys(dup.keyPattern ?? {});
          if (keys.includes("clientAttemptId")) {
            const existing = await reservationRepo.findByIdempotencyKey(params.clientAttemptId);
            if (existing) {
              if (existing.props.requestHash !== params.lease.requestHash) throw new IdempotencyPayloadMismatchError();
              await leaseCoordinator.releaseLeaseOnFailure(params.lease);
              return { aggregate: existing, receipt: existing.toReceiptDto(), updatedStocks: [], replayed: true };
            }
          }
          if ((keys.includes("reservationCode") || keys.includes("boardEntryId")) && mintAttempt < 2) continue;
        }
        throw err;
      }
    }
    throw new OccVersionConflictError("Unable to mint unique reservation claim code");
  }
}
