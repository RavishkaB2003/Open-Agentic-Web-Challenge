import { createHash } from "node:crypto";
import { UuidV4Schema } from "@carebasket/contracts/common";
import type { EndpointScope, IIdempotencyRepository } from "../../ports/repositories.ts";
import type { IClock, IIdGenerator } from "../../ports/runtime-ports.ts";
import type { TxContext } from "../../ports/transaction-manager.ts";
import { IdempotencyInFlightError, ValidationError } from "../../../domain/errors/domain-error.ts";

export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalizeJson(v === undefined ? null : v)).join(",")}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).filter((k) => rec[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(rec[k])}`).join(",")}}`;
}

export function computeRequestHash(input: { method: string; canonicalPath: string; ifMatchVersion: number | null; body: unknown }): string {
  const preimage = canonicalizeJson({ method: input.method.toUpperCase(), canonicalPath: input.canonicalPath, ifMatchVersion: input.ifMatchVersion, body: input.body });
  return createHash("sha256").update(preimage, "utf8").digest("hex");
}

export interface AcquiredLease { kind: "ACQUIRED"; scopedKey: string; leaseToken: string; requestHash: string; }
export interface ReplayedLease { kind: "REPLAY"; httpStatus: 200 | 201; responseHeaders: Record<string, string>; responseBody: Record<string, unknown>; requestHash: string; }

export class IdempotencyLeaseCoordinator {
  private readonly idempotencyRepo: IIdempotencyRepository;
  private readonly idGenerator: IIdGenerator;
  private readonly clock: IClock;
  private readonly leaseTtlMs: number;

  constructor(deps: { idempotencyRepo: IIdempotencyRepository; idGenerator: IIdGenerator; clock: IClock; leaseTtlMs?: number }) {
    this.idempotencyRepo = deps.idempotencyRepo; this.idGenerator = deps.idGenerator;
    this.clock = deps.clock; this.leaseTtlMs = deps.leaseTtlMs ?? 15_000;
  }

  async acquireLease(input: { endpointScope: EndpointScope; clientKey: string; method: string; canonicalPath: string; ifMatchVersion: number | null; body: unknown; now?: Date }): Promise<AcquiredLease | ReplayedLease> {
    if (!UuidV4Schema.safeParse(input.clientKey).success) throw new ValidationError("Idempotency-Key must be a valid UUID v4");
    const requestHash = computeRequestHash(input);
    const leaseToken = this.idGenerator.randomUuidV4();
    const res = await this.idempotencyRepo.acquireOrReplayLease({
      endpointScope: input.endpointScope, clientKey: input.clientKey, requestHash, leaseToken,
      now: input.now ?? this.clock.now(), leaseTtlMs: this.leaseTtlMs,
    });
    return res.kind === "REPLAY" ? { ...res, requestHash } : { kind: "ACQUIRED", scopedKey: res.scopedKey, leaseToken: res.leaseToken, requestHash };
  }

  async completeInTx(lease: { scopedKey: string; leaseToken: string }, response: { httpStatus: 200 | 201; responseHeaders?: Record<string, string>; responseBody: Record<string, unknown> }, tx: TxContext): Promise<void> {
    const ok = await this.idempotencyRepo.completeInTx(
      { scopedKey: lease.scopedKey, leaseToken: lease.leaseToken, httpStatus: response.httpStatus, responseHeaders: response.responseHeaders ?? {}, responseBody: response.responseBody },
      tx
    );
    if (!ok) throw new IdempotencyInFlightError("Idempotency lease lost before commit");
  }

  async releaseLeaseOnFailure(lease: { scopedKey: string; leaseToken: string }): Promise<void> {
    try { await this.idempotencyRepo.releaseLeaseOnFailure(lease.scopedKey, lease.leaseToken); } catch { /* preserve original error */ }
  }
}
