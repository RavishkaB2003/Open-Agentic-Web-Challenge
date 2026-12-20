import type { Collection, Db, Document } from "mongodb";
import type { IRxCacheRepository, RxLookupCacheEntry } from "../../application/ports/repositories.ts";
import { RX_LOOKUP_CACHE_COLLECTION } from "../../persistence/validators/index.ts";

interface RxCacheDoc extends Document {
  cacheKey: string;
  upstreamSource: "NIH_RXNORM" | "OPENFDA";
  payload: Record<string, unknown>;
  fetchedAt: Date;
  expiresAt: Date;
  schemaVersion: number;
}

export class MongoRxCacheRepository implements IRxCacheRepository {
  private readonly col: Collection<RxCacheDoc>;
  constructor(db: Db) { this.col = db.collection<RxCacheDoc>(RX_LOOKUP_CACHE_COLLECTION); }

  async findByKey(cacheKey: string, now: Date): Promise<RxLookupCacheEntry | null> {
    const doc = await this.col.findOne({ cacheKey: cacheKey.trim().toLowerCase(), expiresAt: { $gt: now } });
    if (!doc) return null;
    return {
      cacheKey: doc.cacheKey,
      upstreamSource: doc.upstreamSource,
      payload: doc.payload,
      fetchedAt: doc.fetchedAt,
      expiresAt: doc.expiresAt,
    };
  }

  async upsertCache(entry: RxLookupCacheEntry): Promise<void> {
    const cacheKey = entry.cacheKey.trim().toLowerCase();
    await this.col.updateOne(
      { cacheKey },
      { $set: { cacheKey, upstreamSource: entry.upstreamSource, payload: entry.payload, fetchedAt: entry.fetchedAt, expiresAt: entry.expiresAt, schemaVersion: 1 } },
      { upsert: true },
    );
  }
}
