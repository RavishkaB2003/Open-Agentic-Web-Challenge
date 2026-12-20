import type { AllergyClassTag, CarePackId, FplBracket, InsuranceTier } from "@carebasket/contracts/drugs";
import type { HoldStatus, PublicBoardEntryDto, StagedByRole } from "@carebasket/contracts/pharmacy";
import type { AssistanceProgram } from "../../domain/entities/assistance-program.ts";
import type { DrugCatalogItem } from "../../domain/entities/drug-catalog-item.ts";
import type { PharmacyInventoryStock } from "../../domain/entities/pharmacy-inventory-stock.ts";
import type { PickupReservationAggregate } from "../../domain/entities/pickup-reservation-aggregate.ts";
import type { PinAttemptOutcome } from "../../domain/policies/pin-verification-policy.ts";
import type { TxContext } from "./transaction-manager.ts";

export interface IDrugRepository {
  findByRxcui(rxcui: string): Promise<DrugCatalogItem | null>;
  findByRxcuis(rxcuis: ReadonlyArray<string>): Promise<DrugCatalogItem[]>;
  findByNdc11(ndc11: string): Promise<DrugCatalogItem | null>;
  findEquivalenceGroup(genericGroupId: string): Promise<DrugCatalogItem[]>;
  searchByQuery(q: string, limit?: number): Promise<DrugCatalogItem[]>;
  findByCarePackId(carePackId: CarePackId): Promise<DrugCatalogItem[]>;
  findByAllergyClass(tag: AllergyClassTag): Promise<DrugCatalogItem[]>;
}

export interface RxLookupCacheEntry {
  cacheKey: string;
  upstreamSource: "NIH_RXNORM" | "OPENFDA";
  payload: Record<string, unknown>;
  fetchedAt: Date;
  expiresAt: Date;
}
export interface IRxCacheRepository {
  findByKey(cacheKey: string, now: Date): Promise<RxLookupCacheEntry | null>;
  upsertCache(entry: RxLookupCacheEntry): Promise<void>;
}

export interface IAssistanceRepository {
  findById(programId: string): Promise<AssistanceProgram | null>;
  findByRxcuisAndProfile(rxcuis: ReadonlyArray<string>, fplBracket: FplBracket, insuranceTier: InsuranceTier): Promise<AssistanceProgram[]>;
  findByGroupIdsAndProfile(groupIds: ReadonlyArray<string>, fplBracket: FplBracket, insuranceTier: InsuranceTier): Promise<AssistanceProgram[]>;
}

export interface StockAdjustmentItem { rxcui: string; quantity: 30 | 60 | 90; }
export interface OccDecrementItem extends StockAdjustmentItem { expectedVersion: number; quotedUnitNadacCents: number; }
export interface IInventoryRepository {
  listAll(pharmacyId: string): Promise<PharmacyInventoryStock[]>;
  findByRxcuis(pharmacyId: string, rxcuis: ReadonlyArray<string>, tx?: TxContext): Promise<PharmacyInventoryStock[]>;
  tryOccDecrement(pharmacyId: string, item: OccDecrementItem, now: Date, tx: TxContext): Promise<PharmacyInventoryStock | null>;
  restoreStockBatch(pharmacyId: string, sortedItems: ReadonlyArray<StockAdjustmentItem>, now: Date, tx: TxContext): Promise<PharmacyInventoryStock[]>;
  decrementReservedBatch(pharmacyId: string, sortedItems: ReadonlyArray<StockAdjustmentItem>, now: Date, tx: TxContext): Promise<PharmacyInventoryStock[]>;
}

export interface IReservationRepository {
  insert(aggregate: PickupReservationAggregate, tx: TxContext): Promise<void>;
  findPublicBoard(pharmacyId: string, limit?: number): Promise<PublicBoardEntryDto[]>;
  findByFullCode(fullCode: string): Promise<PickupReservationAggregate | null>;
  findByBoardEntryId(boardEntryId: string): Promise<PickupReservationAggregate | null>;
  findByIdempotencyKey(idempotencyKey: string): Promise<PickupReservationAggregate | null>;
  findExpiredIds(now: Date, limit: number): Promise<string[]>;
  markExpiredCas(boardEntryId: string, now: Date, tx: TxContext): Promise<PickupReservationAggregate | null>;
  stageReadyWithOcc(boardEntryId: string, expectedVersion: number, stagedBy: StagedByRole, now: Date, tx: TxContext): Promise<PickupReservationAggregate | null>;
  updateStatusWithOcc(fullCode: string, expectedVersion: number, nextStatus: HoldStatus, stagedBy: StagedByRole | null, now: Date, tx: TxContext): Promise<PickupReservationAggregate | null>;
  recordFailedPinAttemptNonTx(fullCode: string, callerIpHmac: string, attemptedAt: Date): Promise<PinAttemptOutcome | null>;
  resetPinLockoutNonTx(fullCode: string, now: Date): Promise<void>;
}

export type EndpointScope = "POST:/api/pharmacy/reservations" | "PATCH:/api/pharmacy/board/stage-ready" | "PATCH:/api/pharmacy/reservations/status";
export interface IdempotencyRecordSnapshot {
  scopedKey: string; endpointScope: EndpointScope; clientKey: string; requestHash: string;
  state: "IN_FLIGHT" | "COMPLETED"; leaseToken: string; leaseExpiresAt: Date;
  httpStatus: 200 | 201 | null; responseHeaders: Record<string, string> | null; responseBody: Record<string, unknown> | null;
}
export type LeaseAcquireResult =
  | { kind: "ACQUIRED"; scopedKey: string; leaseToken: string }
  | { kind: "REPLAY"; httpStatus: 200 | 201; responseHeaders: Record<string, string>; responseBody: Record<string, unknown> };
export interface IIdempotencyRepository {
  findByScopedKey(scopedKey: string): Promise<IdempotencyRecordSnapshot | null>;
  acquireOrReplayLease(input: { endpointScope: EndpointScope; clientKey: string; requestHash: string; leaseToken: string; now: Date; leaseTtlMs?: number }): Promise<LeaseAcquireResult>;
  completeInTx(input: { scopedKey: string; leaseToken: string; httpStatus: 200 | 201; responseHeaders: Record<string, string>; responseBody: Record<string, unknown> }, tx: TxContext): Promise<boolean>;
  releaseLeaseOnFailure(scopedKey: string, leaseToken: string): Promise<void>;
}

export interface DailyRateLimitUsage { bucketKey: string; requestCount: number; tokenCount: number; windowResetAt: Date; }
export interface IRateLimitRepository {
  incrementDailyQuota(bucketKey: string, windowStart: Date, expiresAt: Date): Promise<DailyRateLimitUsage>;
  incrementLlmDailyTokens(bucketKey: string, tokenDelta: number, windowStart: Date, expiresAt: Date): Promise<DailyRateLimitUsage>;
  getDailyUsage(bucketKey: string): Promise<DailyRateLimitUsage | null>;
}
