import { AssistanceProgram } from "../../src/domain/entities/assistance-program.ts";
import { DrugCatalogItem } from "../../src/domain/entities/drug-catalog-item.ts";
import { MoneyCents } from "../../src/domain/value-objects/money-cents.ts";
import { RxCui } from "../../src/domain/value-objects/rx-cui.ts";
import { ALL_ASSISTANCE_SEEDS, ALL_DRUG_SEEDS } from "../../src/seeds/seed-runner.ts";

export function createInMemoryCivicRxRepos() {
  const drugs = ALL_DRUG_SEEDS.map((d) => new DrugCatalogItem({
    rxcui: RxCui.parse(d.rxcui), ndc11: d.ndc11, displayName: d.displayName, activeIngredient: d.activeIngredient,
    brandExamples: d.brandExamples, strength: d.strength, dosageForm: d.doseForm, isGeneric: !d.isBrand,
    orangeBookRating: d.orangeBookRating, equivalenceGroupId: d.genericGroupId, allergyClassTags: d.allergyClassTags,
    unitNadacCents: MoneyCents.of(d.nadacUnitPriceCents), typicalRetailUnitPriceCents: MoneyCents.of(d.typicalRetailUnitPriceCents),
    pricingUnit: d.pricingUnit, defaultQty: d.defaultQty, nadacEffectiveDate: d.nadacEffectiveDate,
    carePackTags: d.carePackIds.map((c) => c.replace(/^care_pack_/, "")),
  }));
  const programs = ALL_ASSISTANCE_SEEDS.map((a) => new AssistanceProgram({
    programId: a.programId, programName: a.programName, programType: a.programType, sponsorName: a.sponsorName,
    eligibleFplBrackets: a.eligibleFplBrackets, eligibleInsuranceTiers: a.eligibleInsuranceTiers,
    coveredRxcuis: a.eligibleRxcuis, eligibleGenericGroupIds: a.eligibleGenericGroupIds,
    estimatedMonthlyCopayCapCents: MoneyCents.of(a.estimatedMonthlyOutOfPocketCents),
    eligibilitySummary: a.benefitSummary, checklistSteps: a.requiredChecklistItems,
    officialProgramUrl: a.officialUrl, ruleEffectiveDate: a.ruleEffectiveDate, version: a.version,
  }));
  const cache = new Map();
  return {
    drugRepo: {
      async findByRxcui(r) { return drugs.find((d) => d.props.rxcui.value === r) ?? null; },
      async findByRxcuis(rs) { const s = new Set(rs); return drugs.filter((d) => s.has(d.props.rxcui.value)); },
      async findByNdc11(n) { return drugs.find((d) => d.props.ndc11 === n) ?? null; },
      async findEquivalenceGroup(g) { return drugs.filter((d) => d.props.equivalenceGroupId === g); },
      async searchByQuery(q, limit = 20) { const ql = q.toLowerCase(); return drugs.filter((d) => d.props.displayName.toLowerCase().includes(ql) || d.props.rxcui.value.startsWith(ql)).slice(0, limit); },
      async findByCarePackId(p) { return drugs.filter((d) => d.props.carePackTags.includes(p)); },
      async findByAllergyClass(t) { return drugs.filter((d) => d.props.allergyClassTags.includes(t)); },
    },
    rxCacheRepo: {
      async findByKey(k, now) { const e = cache.get(k.toLowerCase()); return e && e.expiresAt > now ? e : null; },
      async upsertCache(e) { cache.set(e.cacheKey.toLowerCase(), e); },
    },
    assistanceRepo: {
      async findById(id) { return programs.find((p) => p.props.programId === id) ?? null; },
      async findByRxcuisAndProfile(rs, b, t) { return programs.filter((p) => p.props.eligibleFplBrackets.includes(b) && p.props.eligibleInsuranceTiers.includes(t) && rs.some((r) => p.props.coveredRxcuis.includes(r))); },
      async findByGroupIdsAndProfile(gs, b, t) { return programs.filter((p) => p.props.eligibleFplBrackets.includes(b) && p.props.eligibleInsuranceTiers.includes(t) && gs.some((g) => p.props.eligibleGenericGroupIds.includes(g))); },
    },
  };
}
