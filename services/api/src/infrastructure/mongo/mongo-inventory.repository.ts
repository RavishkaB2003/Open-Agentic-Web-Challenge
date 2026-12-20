import type { Collection, Db, Document } from "mongodb";
import type { IInventoryRepository, OccDecrementItem, StockAdjustmentItem } from "../../application/ports/repositories.ts";
import type { TxContext } from "../../application/ports/transaction-manager.ts";
import { PharmacyInventoryStock } from "../../domain/entities/pharmacy-inventory-stock.ts";
import { MoneyCents } from "../../domain/value-objects/money-cents.ts";
import { RxCui } from "../../domain/value-objects/rx-cui.ts";
import { PHARMACY_INVENTORY_COLLECTION } from "../../persistence/validators/index.ts";
import { unwrapMongoSession } from "./mongo-session-tx-manager.ts";

interface InventoryDoc extends Document {
  pharmacyId: string; rxcui: string; displayName: string; strength: string; doseForm: string;
  availableUnits: number; reservedUnits: number; unitNadacCents: number;
  dispensingFeeCents: number; version: number; updatedAt: Date;
}

function toDomain(doc: InventoryDoc): PharmacyInventoryStock {
  return new PharmacyInventoryStock({
    pharmacyId: doc.pharmacyId, rxcui: RxCui.parse(doc.rxcui), displayName: doc.displayName,
    strength: doc.strength, doseForm: doc.doseForm, availableUnits: doc.availableUnits,
    reservedUnits: doc.reservedUnits, unitNadacCents: MoneyCents.of(doc.unitNadacCents),
    dispensingFeeCents: MoneyCents.of(doc.dispensingFeeCents), version: doc.version, updatedAt: doc.updatedAt,
  });
}

export class MongoInventoryRepository implements IInventoryRepository {
  private readonly col: Collection<InventoryDoc>;
  constructor(db: Db) { this.col = db.collection<InventoryDoc>(PHARMACY_INVENTORY_COLLECTION); }

  async listAll(pharmacyId: string): Promise<PharmacyInventoryStock[]> {
    return (await this.col.find({ pharmacyId }).sort({ rxcui: 1 }).toArray()).map(toDomain);
  }

  async findByRxcuis(pharmacyId: string, rxcuis: ReadonlyArray<string>, tx?: TxContext): Promise<PharmacyInventoryStock[]> {
    if (rxcuis.length === 0) return [];
    const session = unwrapMongoSession(tx);
    return (await this.col.find({ pharmacyId, rxcui: { $in: [...rxcuis] } }, { session }).toArray()).map(toDomain);
  }

  async tryOccDecrement(pharmacyId: string, item: OccDecrementItem, now: Date, tx: TxContext): Promise<PharmacyInventoryStock | null> {
    const doc = await this.col.findOneAndUpdate(
      { pharmacyId, rxcui: item.rxcui, version: item.expectedVersion, availableUnits: { $gte: item.quantity }, unitNadacCents: item.quotedUnitNadacCents },
      { $inc: { availableUnits: -item.quantity, reservedUnits: item.quantity, version: 1 }, $set: { updatedAt: now } },
      { session: unwrapMongoSession(tx), returnDocument: "after" },
    );
    return doc ? toDomain(doc) : null;
  }

  async restoreStockBatch(pharmacyId: string, sortedItems: ReadonlyArray<StockAdjustmentItem>, now: Date, tx: TxContext): Promise<PharmacyInventoryStock[]> {
    const session = unwrapMongoSession(tx);
    const updated: PharmacyInventoryStock[] = [];
    for (const item of RxCui.sortByRxcui(sortedItems)) {
      const doc = await this.col.findOneAndUpdate(
        { pharmacyId, rxcui: item.rxcui, reservedUnits: { $gte: item.quantity } },
        { $inc: { availableUnits: item.quantity, reservedUnits: -item.quantity, version: 1 }, $set: { updatedAt: now } },
        { session, returnDocument: "after" },
      );
      if (doc) updated.push(toDomain(doc));
    }
    return updated;
  }

  async decrementReservedBatch(pharmacyId: string, sortedItems: ReadonlyArray<StockAdjustmentItem>, now: Date, tx: TxContext): Promise<PharmacyInventoryStock[]> {
    const session = unwrapMongoSession(tx);
    const updated: PharmacyInventoryStock[] = [];
    for (const item of RxCui.sortByRxcui(sortedItems)) {
      const doc = await this.col.findOneAndUpdate(
        { pharmacyId, rxcui: item.rxcui, reservedUnits: { $gte: item.quantity } },
        { $inc: { reservedUnits: -item.quantity, version: 1 }, $set: { updatedAt: now } },
        { session, returnDocument: "after" },
      );
      if (doc) updated.push(toDomain(doc));
    }
    return updated;
  }
}
