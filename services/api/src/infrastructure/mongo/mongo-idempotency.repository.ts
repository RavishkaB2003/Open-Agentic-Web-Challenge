import type { Collection, Db, Document } from "mongodb";
import type { EndpointScope, IdempotencyRecordSnapshot, IIdempotencyRepository, LeaseAcquireResult } from "../../application/ports/repositories.ts";
import type { TxContext } from "../../application/ports/transaction-manager.ts";
import { IdempotencyInFlightError, IdempotencyPayloadMismatchError } from "../../domain/errors/domain-error.ts";
import { IDEMPOTENCY_RECORDS_COLLECTION } from "../../persistence/validators/index.ts";
import { assertHex64, assertSafeString } from "./mongo-query-guards.ts";
import { unwrapMongoSession } from "./mongo-session-tx-manager.ts";

interface IdempotencyDoc extends Document {
  scopedKey: string; endpointScope: EndpointScope; clientKey: string; requestHash: string;
  state: "IN_FLIGHT" | "COMPLETED"; leaseToken: string; leaseExpiresAt: Date;
  httpStatus: 200 | 201 | null; responseHeaders: Record<string, string> | null; responseBody: Record<string, unknown> | null;
  createdAt: Date; expiresAt: Date; schemaVersion: number;
}

export class MongoIdempotencyRepository implements IIdempotencyRepository {
  private readonly col: Collection<IdempotencyDoc>;
  constructor(db: Db) { this.col = db.collection<IdempotencyDoc>(IDEMPOTENCY_RECORDS_COLLECTION); }

  async findByScopedKey(scopedKey: string): Promise<IdempotencyRecordSnapshot | null> {
    const d = await this.col.findOne({ scopedKey: { $eq: assertSafeString(scopedKey, "scopedKey") } });
    if (!d) return null;
    return {
      scopedKey: d.scopedKey, endpointScope: d.endpointScope, clientKey: d.clientKey, requestHash: d.requestHash,
      state: d.state, leaseToken: d.leaseToken, leaseExpiresAt: d.leaseExpiresAt,
      httpStatus: d.httpStatus, responseHeaders: d.responseHeaders, responseBody: d.responseBody,
    };
  }

  async acquireOrReplayLease(input: { endpointScope: EndpointScope; clientKey: string; requestHash: string; leaseToken: string; now: Date; leaseTtlMs?: number }): Promise<LeaseAcquireResult> {
    const endpointScope = assertSafeString(input.endpointScope, "endpointScope") as EndpointScope;
    const clientKey = assertSafeString(input.clientKey, "clientKey");
    const requestHash = assertHex64(input.requestHash, "requestHash");
    const leaseToken = assertSafeString(input.leaseToken, "leaseToken");
    const scopedKey = `${endpointScope}:${clientKey}`;
    const leaseExpiresAt = new Date(input.now.getTime() + (input.leaseTtlMs ?? 15_000));
    const tryTakeover = () => this.col.findOneAndUpdate(
      { scopedKey: { $eq: scopedKey }, state: "IN_FLIGHT", leaseExpiresAt: { $lte: input.now }, requestHash: { $eq: requestHash } },
      { $set: { leaseToken, leaseExpiresAt } },
      { returnDocument: "after" },
    );
    if (await tryTakeover()) return { kind: "ACQUIRED", scopedKey, leaseToken };
    try {
      await this.col.insertOne({
        scopedKey, endpointScope, clientKey, requestHash,
        state: "IN_FLIGHT", leaseToken, leaseExpiresAt,
        httpStatus: null, responseHeaders: null, responseBody: null,
        createdAt: input.now, expiresAt: new Date(input.now.getTime() + 86_400_000), schemaVersion: 1,
      });
      return { kind: "ACQUIRED", scopedKey, leaseToken };
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      const existing = await this.col.findOne({ scopedKey: { $eq: scopedKey } });
      if (!existing) throw new IdempotencyInFlightError();
      if (existing.requestHash !== requestHash) throw new IdempotencyPayloadMismatchError();
      if (existing.state === "COMPLETED" && existing.httpStatus !== null && existing.responseBody !== null) {
        return { kind: "REPLAY", httpStatus: existing.httpStatus, responseHeaders: existing.responseHeaders ?? {}, responseBody: existing.responseBody };
      }
      if (existing.state === "IN_FLIGHT" && existing.leaseExpiresAt.getTime() > input.now.getTime()) throw new IdempotencyInFlightError();
      if (await tryTakeover()) return { kind: "ACQUIRED", scopedKey, leaseToken };
      throw new IdempotencyInFlightError();
    }
  }

  async completeInTx(input: { scopedKey: string; leaseToken: string; httpStatus: 200 | 201; responseHeaders: Record<string, string>; responseBody: Record<string, unknown> }, tx: TxContext): Promise<boolean> {
    const safeScopedKey = assertSafeString(input.scopedKey, "scopedKey");
    const safeLeaseToken = assertSafeString(input.leaseToken, "leaseToken");
    const res = await this.col.updateOne(
      { scopedKey: { $eq: safeScopedKey }, state: "IN_FLIGHT", leaseToken: { $eq: safeLeaseToken } },
      { $set: { state: "COMPLETED", httpStatus: input.httpStatus, responseHeaders: input.responseHeaders, responseBody: input.responseBody } },
      { session: unwrapMongoSession(tx) },
    );
    return res.modifiedCount === 1;
  }

  async releaseLeaseOnFailure(scopedKey: string, leaseToken: string): Promise<void> {
    await this.col.deleteOne({ scopedKey: { $eq: assertSafeString(scopedKey, "scopedKey") }, state: "IN_FLIGHT", leaseToken: { $eq: assertSafeString(leaseToken, "leaseToken") } });
  }
}
