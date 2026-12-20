import type { AllergyClassTag, CarePackId, ORANGE_BOOK_RATINGS, PRICING_UNITS } from "@carebasket/contracts/drugs";
import type { Collection, Db, Document } from "mongodb";
import type { IDrugRepository } from "../../application/ports/repositories.ts";
import { DrugCatalogItem } from "../../domain/entities/drug-catalog-item.ts";
import { MoneyCents } from "../../domain/value-objects/money-cents.ts";
import { RxCui } from "../../domain/value-objects/rx-cui.ts";
import { DRUGS_NADAC_COLLECTION } from "../../persistence/validators/index.ts";
import { assertSafeString, assertSafeStringArray, clampLimit } from "./mongo-query-guards.ts";

interface DrugDoc extends Document {
  rxcui: string; ndc11: string; displayName: string; activeIngredient: string;
  brandExamples: string[]; strength: string; doseForm: string; isBrand: boolean;
  orangeBookRating: (typeof ORANGE_BOOK_RATINGS)[number]; genericGroupId: string;
  nadacUnitPriceCents: number; typicalRetailUnitPriceCents: number;
  pricingUnit: (typeof PRICING_UNITS)[number]; nadacEffectiveDate: string;
  defaultQty: 30 | 60 | 90; carePackIds: string[]; allergyClassTags: AllergyClassTag[];
}

export function nextPrefixBound(prefix: string): string {
  return prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1);
}

function toDomain(doc: DrugDoc): DrugCatalogItem {
  return new DrugCatalogItem({
    rxcui: RxCui.parse(doc.rxcui), ndc11: doc.ndc11, displayName: doc.displayName,
    activeIngredient: doc.activeIngredient, brandExamples: doc.brandExamples,
    strength: doc.strength, dosageForm: doc.doseForm, isGeneric: !doc.isBrand,
    orangeBookRating: doc.orangeBookRating, equivalenceGroupId: doc.genericGroupId,
    allergyClassTags: doc.allergyClassTags, unitNadacCents: MoneyCents.of(doc.nadacUnitPriceCents),
    typicalRetailUnitPriceCents: MoneyCents.of(doc.typicalRetailUnitPriceCents),
    pricingUnit: doc.pricingUnit, defaultQty: doc.defaultQty,
    nadacEffectiveDate: doc.nadacEffectiveDate,
    carePackTags: doc.carePackIds.map((id) => id.replace(/^care_pack_/, "") as CarePackId),
  });
}

export class MongoDrugRepository implements IDrugRepository {
  private readonly col: Collection<DrugDoc>;
  constructor(db: Db) { this.col = db.collection<DrugDoc>(DRUGS_NADAC_COLLECTION); }

  async findByRxcui(rxcui: string): Promise<DrugCatalogItem | null> {
    const doc = await this.col.findOne({ rxcui: { $eq: assertSafeString(rxcui, "rxcui") } });
    return doc ? toDomain(doc) : null;
  }

  async findByRxcuis(rxcuis: ReadonlyArray<string>): Promise<DrugCatalogItem[]> {
    const safe = assertSafeStringArray(rxcuis, "rxcuis");
    if (safe.length === 0) return [];
    return (await this.col.find({ rxcui: { $in: safe } }).toArray()).map(toDomain);
  }

  async findByNdc11(ndc11: string): Promise<DrugCatalogItem | null> {
    const doc = await this.col.findOne({ ndc11: { $eq: assertSafeString(ndc11, "ndc11") } });
    return doc ? toDomain(doc) : null;
  }

  async findEquivalenceGroup(genericGroupId: string): Promise<DrugCatalogItem[]> {
    const docs = await this.col.find({ genericGroupId: { $eq: assertSafeString(genericGroupId, "genericGroupId") } }).sort({ isBrand: 1, nadacUnitPriceCents: 1 }).toArray();
    return docs.map(toDomain);
  }

  async searchByQuery(q: string, limit = 20): Promise<DrugCatalogItem[]> {
    const safeQ = assertSafeString(q, "q");
    const norm = safeQ.trim().toLowerCase().replace(/[^a-z0-9-]+/g, " ").trim().split(/\s+/)[0] ?? "";
    if (norm.length < 2) return [];
    const filter = { searchTokens: { $elemMatch: { $gte: norm, $lt: nextPrefixBound(norm) } } };
    return (await this.col.find(filter).limit(clampLimit(limit, 50)).toArray()).map(toDomain);
  }

  async findByCarePackId(carePackId: CarePackId): Promise<DrugCatalogItem[]> {
    const safe = assertSafeString(carePackId, "carePackId");
    return (await this.col.find({ carePackIds: { $eq: `care_pack_${safe}` } }).toArray()).map(toDomain);
  }

  async findByAllergyClass(tag: AllergyClassTag): Promise<DrugCatalogItem[]> {
    const safeTag = assertSafeString(tag, "tag") as AllergyClassTag;
    return (await this.col.find({ allergyClassTags: { $eq: safeTag } }).toArray()).map(toDomain);
  }
}
