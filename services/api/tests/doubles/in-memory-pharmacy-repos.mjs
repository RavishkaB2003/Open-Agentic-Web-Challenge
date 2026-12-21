import { randomBytes, randomUUID } from "node:crypto";
import { PharmacyInventoryStock } from "../../src/domain/entities/pharmacy-inventory-stock.ts";
import { PickupReservationAggregate } from "../../src/domain/entities/pickup-reservation-aggregate.ts";
import { IdempotencyInFlightError, IdempotencyPayloadMismatchError, OccVersionConflictError } from "../../src/domain/errors/domain-error.ts";
import { MoneyCents } from "../../src/domain/value-objects/money-cents.ts";
import { RxCui } from "../../src/domain/value-objects/rx-cui.ts";
import { GREENLEAF_INVENTORY_SEEDS, GREENLEAF_PHARMACY_ID } from "../../src/seeds/packs/greenleaf-inventory.seed.ts";
import { ALL_DRUG_SEEDS } from "../../src/seeds/seed-runner.ts";

export function createInMemoryPharmacyRepos(now = new Date("2026-05-01T12:00:00Z")) {
  const byDrug = new Map(ALL_DRUG_SEEDS.map((d) => [d.rxcui, d]));
  const inv = new Map(GREENLEAF_INVENTORY_SEEDS.map((s) => {
    const d = byDrug.get(s.rxcui);
    return [s.rxcui, new PharmacyInventoryStock({
      pharmacyId: GREENLEAF_PHARMACY_ID, rxcui: RxCui.parse(s.rxcui), displayName: d.displayName, strength: d.strength, doseForm: d.doseForm,
      availableUnits: s.initialAvailableUnits, reservedUnits: 0, unitNadacCents: MoneyCents.of(d.nadacUnitPriceCents),
      dispensingFeeCents: MoneyCents.of(400), version: 1, updatedAt: now,
    })];
  }));
  const holds = new Map(); const idem = new Map(); const events = [];
  const byCode = (c) => [...holds.values()].find((x) => x.props.claimCode.fullCode === c) ?? null;
  const adjustInv = (items, dA, dR, ts) => items.map((i) => {
    const s = inv.get(i.rxcui);
    if (!s || s.props.reservedUnits < i.quantity) throw new OccVersionConflictError("adjust failed");
    const n = new PharmacyInventoryStock({ ...s.props, availableUnits: s.props.availableUnits + dA * i.quantity, reservedUnits: s.props.reservedUnits + dR * i.quantity, version: s.props.version + 1, updatedAt: ts });
    inv.set(i.rxcui, n); return n;
  });
  return {
    inv, holds, idem, events,
    txManager: { async withTransaction(work) { return work({ __opaqueTxContext: true }); } },
    idGenerator: { randomUuidV4: () => randomUUID(), randomBytes: (n) => new Uint8Array(randomBytes(n)) },
    pinHasher: { async hashPin(pin) { return { pinSaltHex: "a".repeat(32), pinHashHex: pin.padEnd(64, "0") }; }, async verifyPin(pin, _s, h) { return pin.padEnd(64, "0") === h; } },
    sseBroker: { subscribe() {}, publish(eventName, payload) { events.push({ eventName, payload }); }, getActiveClientCount: () => 0, closeAll() {} },
    inventoryRepo: {
      listAll: async () => [...inv.values()],
      findByRxcuis: async (_p, rs) => rs.map((r) => inv.get(r)).filter(Boolean),
      async tryOccDecrement(_p, item, ts) {
        const s = inv.get(item.rxcui);
        if (!s || s.props.version !== item.expectedVersion || s.props.availableUnits < item.quantity || s.props.unitNadacCents.cents !== item.quotedUnitNadacCents) return null;
        const n = new PharmacyInventoryStock({ ...s.props, availableUnits: s.props.availableUnits - item.quantity, reservedUnits: s.props.reservedUnits + item.quantity, version: s.props.version + 1, updatedAt: ts });
        inv.set(item.rxcui, n); return n;
      },
      restoreStockBatch: async (_p, items, ts) => adjustInv(items, 1, -1, ts),
      decrementReservedBatch: async (_p, items, ts) => adjustInv(items, 0, -1, ts),
    },
    reservationRepo: {
      insert: async (agg) => { holds.set(agg.props.boardEntryId, agg); },
      findPublicBoard: async () => [...holds.values()].filter((h) => h.props.status === "RESERVED" || h.props.status === "READY_FOR_PICKUP").map((h) => h.toPublicBoardProjection()),
      findByFullCode: async (c) => byCode(c),
      findByBoardEntryId: async (id) => holds.get(id) ?? null,
      findByIdempotencyKey: async (k) => [...holds.values()].find((h) => h.props.idempotencyKey === k) ?? null,
      findExpiredIds: async (ts, limit) => [...holds.values()].filter((h) => (h.props.status === "RESERVED" || h.props.status === "READY_FOR_PICKUP") && h.props.expiresAt <= ts).slice(0, limit).map((h) => h.props.boardEntryId),
      async markExpiredCas(id, ts) {
        const h = holds.get(id); if (!h || (h.props.status !== "RESERVED" && h.props.status !== "READY_FOR_PICKUP") || h.props.expiresAt > ts) return null;
        const n = new PickupReservationAggregate({ ...h.props, status: "EXPIRED", version: h.props.version + 1, updatedAt: ts }); holds.set(id, n); return n;
      },
      async stageReadyWithOcc(id, ver, stagedBy, ts) {
        const h = holds.get(id); if (!h || h.props.status !== "RESERVED" || h.props.version !== ver || h.props.expiresAt <= ts) return null;
        const n = new PickupReservationAggregate({ ...h.props, status: "READY_FOR_PICKUP", stagedBy, version: h.props.version + 1, updatedAt: ts }); holds.set(id, n); return n;
      },
      async updateStatusWithOcc(code, ver, nextStatus, stagedBy, ts) {
        const h = byCode(code); if (!h || h.props.version !== ver || (h.props.status !== "RESERVED" && h.props.status !== "READY_FOR_PICKUP") || h.props.expiresAt <= ts) return null;
        const n = new PickupReservationAggregate({ ...h.props, status: nextStatus, stagedBy: nextStatus === "READY_FOR_PICKUP" ? stagedBy : h.props.stagedBy, version: h.props.version + 1, updatedAt: ts }); holds.set(h.props.boardEntryId, n); return n;
      },
      async recordFailedPinAttemptNonTx(code, ipHmac, ts) {
        const h = byCode(code); if (!h) return null;
        const globalFailed = Math.min(20, h.props.globalFailedPinCount + 1);
        const ex = h.props.pinLockoutsByIp.find((e) => e.callerIpHmac === ipHmac);
        const ipCount = ex?.lockedUntil && ex.lockedUntil > ts ? ex.failedAttempts : ((ex && (!ex.lockedUntil || ex.lockedUntil <= ts) ? ex.failedAttempts : 0) + 1);
        const ipLockedUntil = ex?.lockedUntil && ex.lockedUntil > ts ? ex.lockedUntil : (ipCount >= 5 ? new Date(ts.getTime() + 900_000) : null);
        const globalLockedUntil = globalFailed >= 20 ? new Date(ts.getTime() + 86_400_000) : null;
        holds.set(h.props.boardEntryId, new PickupReservationAggregate({ ...h.props, globalFailedPinCount: globalFailed, pinGlobalLockedUntil: globalLockedUntil, pinLockoutsByIp: [...h.props.pinLockoutsByIp.filter((e) => e.callerIpHmac !== ipHmac), { callerIpHmac: ipHmac, failedAttempts: ipCount, windowStartedAt: ts, lockedUntil: ipLockedUntil }] }));
        return { ipFailedAttempts: ipCount, ipLockedUntil, globalFailedAttempts: globalFailed, globalLockedUntil };
      },
      resetPinLockoutNonTx: async (code, ts) => { const h = byCode(code); if (h) holds.set(h.props.boardEntryId, new PickupReservationAggregate({ ...h.props, globalFailedPinCount: 0, pinGlobalLockedUntil: null, pinLockoutsByIp: [], updatedAt: ts })); },
    },
    idempotencyRepo: {
      findByScopedKey: async (k) => idem.get(k) ?? null,
      async acquireOrReplayLease({ endpointScope, clientKey, requestHash, leaseToken, now: ts, leaseTtlMs = 15_000 }) {
        const scopedKey = `${endpointScope}:${clientKey}`; const cur = idem.get(scopedKey);
        if (cur) {
          if (cur.requestHash !== requestHash) throw new IdempotencyPayloadMismatchError();
          if (cur.state === "COMPLETED") return { kind: "REPLAY", httpStatus: cur.httpStatus, responseHeaders: cur.responseHeaders, responseBody: cur.responseBody };
          if (cur.leaseExpiresAt > ts) throw new IdempotencyInFlightError();
        }
        idem.set(scopedKey, { scopedKey, endpointScope, clientKey, requestHash, state: "IN_FLIGHT", leaseToken, leaseExpiresAt: new Date(ts.getTime() + leaseTtlMs), httpStatus: null, responseHeaders: null, responseBody: null });
        return { kind: "ACQUIRED", scopedKey, leaseToken };
      },
      async completeInTx({ scopedKey, leaseToken, httpStatus, responseHeaders, responseBody }) {
        const cur = idem.get(scopedKey); if (!cur || cur.state !== "IN_FLIGHT" || cur.leaseToken !== leaseToken) return false;
        idem.set(scopedKey, { ...cur, state: "COMPLETED", httpStatus, responseHeaders, responseBody }); return true;
      },
      releaseLeaseOnFailure: async (scopedKey, leaseToken) => { const cur = idem.get(scopedKey); if (cur && cur.state === "IN_FLIGHT" && cur.leaseToken === leaseToken) idem.delete(scopedKey); },
    },
  };
}
