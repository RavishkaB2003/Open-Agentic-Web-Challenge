import { DISPENSING_FEE_CENTS } from "@carebasket/contracts/pharmacy";
import type { IInventoryRepository, IReservationRepository } from "../../ports/repositories.ts";
import type { IClock, ISseBroker } from "../../ports/runtime-ports.ts";
import type { ITransactionManager } from "../../ports/transaction-manager.ts";
import type { PickupReservationAggregate } from "../../../domain/entities/pickup-reservation-aggregate.ts";

export class ReservationExpirySweeper {
  private readonly txManager: ITransactionManager;
  private readonly reservationRepo: IReservationRepository;
  private readonly inventoryRepo: IInventoryRepository;
  private readonly sseBroker: ISseBroker;
  private readonly clock: IClock;
  private isSweeping = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  expirySweepReleasedUnits = 0;

  constructor(deps: {
    txManager: ITransactionManager; reservationRepo: IReservationRepository;
    inventoryRepo: IInventoryRepository; sseBroker: ISseBroker; clock: IClock;
  }) {
    this.txManager = deps.txManager; this.reservationRepo = deps.reservationRepo;
    this.inventoryRepo = deps.inventoryRepo; this.sseBroker = deps.sseBroker; this.clock = deps.clock;
  }

  async expireSingleHoldLazy(boardEntryId: string, now = this.clock.now()): Promise<PickupReservationAggregate | null> {
    const result = await this.txManager.withTransaction(async (tx) => {
      const claimed = await this.reservationRepo.markExpiredCas(boardEntryId, now, tx);
      if (!claimed) return null;
      const items = claimed.props.lineItems.map((i) => ({ rxcui: i.rxcui, quantity: i.quantity }));
      const updatedStocks = await this.inventoryRepo.restoreStockBatch(claimed.props.pharmacyId, items, now, tx);
      return { claimed, updatedStocks };
    });
    if (!result) return null;
    this.expirySweepReleasedUnits += result.claimed.totalUnits();
    this.sseBroker.publish("reservation.updated", { entry: result.claimed.toPublicBoardProjection() });
    for (const s of result.updatedStocks) {
      this.sseBroker.publish("inventory.updated", {
        rxcui: s.props.rxcui.value, availableUnits: s.props.availableUnits,
        inventoryVersion: s.props.version, dispensingFeeCents: DISPENSING_FEE_CENTS,
      });
    }
    return result.claimed;
  }

  async sweepOnce(limit = 50, now = this.clock.now()): Promise<number> {
    if (this.isSweeping) return 0;
    this.isSweeping = true;
    let expiredCount = 0;
    try {
      const ids = await this.reservationRepo.findExpiredIds(now, limit);
      for (const id of ids) {
        try { if (await this.expireSingleHoldLazy(id, now)) expiredCount += 1; } catch { /* continue remaining holds */ }
      }
      return expiredCount;
    } finally { this.isSweeping = false; }
  }

  async start(intervalMs = 60_000): Promise<void> {
    await this.sweepOnce();
    if (this.timer) return;
    this.timer = setInterval(() => { void this.sweepOnce().catch(() => {}); }, intervalMs);
    this.timer.unref?.();
  }
  stop(): void { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
}
