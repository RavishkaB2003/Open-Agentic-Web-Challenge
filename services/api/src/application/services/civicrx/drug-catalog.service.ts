import type { AllergyClassTag, CarePackId, CatalogSourceMode, DrugCatalogItemDto } from "@carebasket/contracts/drugs";
import type { IOpenFdaClient, IRxNormClient } from "../../ports/external-clients.ts";
import type { IDrugRepository, IRxCacheRepository } from "../../ports/repositories.ts";
import type { IClock } from "../../ports/runtime-ports.ts";
import type { DrugCatalogItem } from "../../../domain/entities/drug-catalog-item.ts";
import { ResourceNotFoundError } from "../../../domain/errors/domain-error.ts";
import { RxCui } from "../../../domain/value-objects/rx-cui.ts";

export function toDrugDto(item: DrugCatalogItem): DrugCatalogItemDto {
  const p = item.props;
  return {
    rxcui: p.rxcui.value, ndc11: p.ndc11, displayName: p.displayName, activeIngredient: p.activeIngredient,
    brandExamples: [...p.brandExamples], isBrand: !p.isGeneric, orangeBookRating: p.orangeBookRating,
    genericGroupId: p.equivalenceGroupId, pricingUnit: p.pricingUnit,
    nadacUnitPriceCents: p.unitNadacCents.cents, typicalRetailUnitPriceCents: p.typicalRetailUnitPriceCents.cents,
    defaultQty: p.defaultQty, nadacEffectiveDate: p.nadacEffectiveDate,
    carePackIds: [...p.carePackTags], allergyClassTags: [...p.allergyClassTags],
  };
}

export class DrugCatalogService {
  private readonly drugRepo: IDrugRepository;
  private readonly rxCacheRepo: IRxCacheRepository;
  private readonly rxNormClient: IRxNormClient;
  private readonly openFdaClient: IOpenFdaClient;
  private readonly clock: IClock;
  rxCacheHitCount = 0;
  rxCacheMissCount = 0;

  constructor(deps: { drugRepo: IDrugRepository; rxCacheRepo: IRxCacheRepository; rxNormClient: IRxNormClient; openFdaClient: IOpenFdaClient; clock: IClock }) {
    this.drugRepo = deps.drugRepo;
    this.rxCacheRepo = deps.rxCacheRepo;
    this.rxNormClient = deps.rxNormClient;
    this.openFdaClient = deps.openFdaClient;
    this.clock = deps.clock;
  }

  async searchDrugs(params: { q?: string; carePackId?: CarePackId; allergyClass?: AllergyClassTag; limit?: number }): Promise<{ items: DrugCatalogItemDto[]; sourceMode: CatalogSourceMode }> {
    let rows: DrugCatalogItem[];
    if (params.carePackId) rows = await this.drugRepo.findByCarePackId(params.carePackId);
    else if (params.allergyClass) rows = await this.drugRepo.findByAllergyClass(params.allergyClass);
    else if (params.q) rows = await this.drugRepo.searchByQuery(params.q, params.limit ?? 20);
    else rows = await this.drugRepo.findByCarePackId("diabetes");
    if (params.allergyClass && params.carePackId) {
      rows = rows.filter((r) => r.props.allergyClassTags.includes(params.allergyClass!));
    }
    if (params.q && (params.carePackId || params.allergyClass)) {
      const ql = params.q.toLowerCase();
      rows = rows.filter((r) =>
        r.props.displayName.toLowerCase().includes(ql)
        || r.props.activeIngredient.toLowerCase().includes(ql)
        || r.props.rxcui.value.startsWith(ql)
        || r.props.ndc11.startsWith(ql)
        || r.props.brandExamples.some((b) => b.toLowerCase().includes(ql)));
    }
    return { items: rows.slice(0, params.limit ?? 20).map(toDrugDto), sourceMode: "SEEDED_FALLBACK" };
  }

  async lookupEquivalence(rxcuiRaw: string): Promise<{ primary: DrugCatalogItemDto; alternatives: DrugCatalogItemDto[]; sourceMode: CatalogSourceMode; enrichment: Record<string, unknown> | null }> {
    const rxcui = RxCui.parse(rxcuiRaw).value;
    const drug = await this.drugRepo.findByRxcui(rxcui);
    if (!drug) throw new ResourceNotFoundError(`Medication RxCUI "${rxcui}" not found`);
    const group = await this.drugRepo.findEquivalenceGroup(drug.props.equivalenceGroupId);
    const cacheKey = `rxnorm:related:${rxcui}`;
    const now = this.clock.now();
    const cached = await this.rxCacheRepo.findByKey(cacheKey, now);
    if (cached) {
      this.rxCacheHitCount += 1;
      return { primary: toDrugDto(drug), alternatives: group.map(toDrugDto), sourceMode: "CACHE_HIT", enrichment: cached.payload };
    }
    this.rxCacheMissCount += 1;
    const [rxData, fdaData] = await Promise.all([this.rxNormClient.lookupRelatedConcepts(rxcui), this.openFdaClient.lookupLabelByRxcui(rxcui)]);
    if (rxData || fdaData) {
      const payload = { rxnorm: rxData, openfda: fdaData };
      await this.rxCacheRepo.upsertCache({ cacheKey, upstreamSource: rxData ? "NIH_RXNORM" : "OPENFDA", payload, fetchedAt: now, expiresAt: new Date(now.getTime() + 86_400_000) });
      return { primary: toDrugDto(drug), alternatives: group.map(toDrugDto), sourceMode: "LIVE_ENRICHED", enrichment: payload };
    }
    return { primary: toDrugDto(drug), alternatives: group.map(toDrugDto), sourceMode: "SEEDED_FALLBACK", enrichment: null };
  }

  async computeNadacQuote(items: ReadonlyArray<{ rxcui: string; quantity: 30 | 60 | 90 }>): Promise<{ lines: Array<{ rxcui: string; displayName: string; quantity: number; nadacTotalCents: number; retailTotalCents: number; estimatedSavingsCents: number }>; totalNadacCents: number; totalRetailCents: number }> {
    const drugs = await this.drugRepo.findByRxcuis(items.map((i) => i.rxcui));
    const byRxcui = new Map(drugs.map((d) => [d.props.rxcui.value, d]));
    let totalNadacCents = 0; let totalRetailCents = 0;
    const lines = items.map((i) => {
      const d = byRxcui.get(i.rxcui);
      if (!d) throw new ResourceNotFoundError(`Medication RxCUI "${i.rxcui}" not found`);
      const nadacTotalCents = d.props.unitNadacCents.multiply(i.quantity).cents;
      const retailTotalCents = d.props.typicalRetailUnitPriceCents.multiply(i.quantity).cents;
      totalNadacCents += nadacTotalCents; totalRetailCents += retailTotalCents;
      return { rxcui: i.rxcui, displayName: d.props.displayName, quantity: i.quantity, nadacTotalCents, retailTotalCents, estimatedSavingsCents: Math.max(0, retailTotalCents - nadacTotalCents) };
    });
    return { lines, totalNadacCents, totalRetailCents };
  }
}
