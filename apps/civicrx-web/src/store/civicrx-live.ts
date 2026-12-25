import type { AssistanceProgramDto, CatalogSourceMode, DrugCatalogItemDto, FplBracket, InsuranceTier } from "@carebasket/contracts/drugs";
import { CIVICRX_VERIFIED_CATALOG, type CivicRxEntry } from "../catalog.ts";
import { civicRxStore } from "./civicrx.store.ts";

const FILTER_MAP: Record<string, { fplBracket: FplBracket; insuranceTier: InsuranceTier }> = {
  "150%–250% Poverty Level": { fplBracket: "FPL_150_250", insuranceTier: "UNINSURED_CASH" },
  "Under 135% Poverty Level": { fplBracket: "FPL_UNDER_135", insuranceTier: "UNINSURED_CASH" },
  "Medicare Part D": { fplBracket: "FPL_135_150", insuranceTier: "MEDICARE_PART_D" },
  "Uninsured / Cash": { fplBracket: "FPL_150_250", insuranceTier: "UNINSURED_CASH" },
};

export function getCivicRxApiBase(): string {
  const raw = typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_API_BASE_URL === "string"
    ? import.meta.env.VITE_API_BASE_URL : "";
  return raw.replace(/\/+$/, "");
}

export function mapDrugDtoToCivicRxEntry(dto: DrugCatalogItemDto): CivicRxEntry {
  const unitUsd = (dto.nadacUnitPriceCents / 100).toFixed(2);
  const monthlyUsd = ((dto.nadacUnitPriceCents * dto.defaultQty) / 100).toFixed(2);
  const retailTotal = Math.max(1, dto.typicalRetailUnitPriceCents * dto.defaultQty);
  const nadacTotal = dto.nadacUnitPriceCents * dto.defaultQty;
  const pct = Math.max(0, Math.min(99, Math.round((1 - nadacTotal / retailTotal) * 100)));
  const brandHint = dto.brandExamples[0] ? ` (Generic for ${dto.brandExamples[0]})` : "";
  const drugClass = dto.allergyClassTags.includes("NONE") ? dto.activeIngredient : dto.allergyClassTags[0].replace(/_/g, " ");
  return {
    id: dto.rxcui,
    name: `${dto.displayName}${dto.isBrand ? "" : brandHint}`,
    drugClass,
    unitPrice: `$${unitUsd} / ${dto.pricingUnit.toLowerCase()}`,
    monthly: `$${monthlyUsd} / ${dto.defaultQty}d`,
    savingsPct: `${pct}%`,
    updated: dto.nadacEffectiveDate,
  };
}

export async function fetchCivicRxCatalogLive(
  opts: { query?: string; apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<{ items: readonly CivicRxEntry[]; offlineFallback: boolean }> {
  const q = opts.query?.trim() ?? "";
  civicRxStore.getState().setSearchQuery(q);
  const apiBase = opts.apiBase ?? getCivicRxApiBase();
  if (!apiBase) return { items: CIVICRX_VERIFIED_CATALOG, offlineFallback: false };
  const params = new URLSearchParams({ limit: "20" });
  if (q.length >= 2) params.set("q", q);
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/civicrx/drugs?${params.toString()}`, { headers: { accept: "application/json" } });
    if (!res.ok) return { items: CIVICRX_VERIFIED_CATALOG, offlineFallback: true };
    const data = (await res.json()) as { items?: DrugCatalogItemDto[]; sourceMode?: CatalogSourceMode };
    const dtos = Array.isArray(data.items) ? data.items : [];
    civicRxStore.getState().setSearchResults(dtos);
    civicRxStore.getState().setSourceMode(data.sourceMode ?? "SEEDED_FALLBACK");
    civicRxStore.getState().setSelectedRxcui(dtos[0]?.rxcui ?? null);
    const mapped = dtos.map(mapDrugDtoToCivicRxEntry);
    return { items: mapped.length ? mapped : CIVICRX_VERIFIED_CATALOG, offlineFallback: false };
  } catch { return { items: CIVICRX_VERIFIED_CATALOG, offlineFallback: true }; }
}

export async function evaluateCivicRxProgramsLive(
  filterLabel: string,
  opts: { apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<string[]> {
  const apiBase = opts.apiBase ?? getCivicRxApiBase();
  if (!apiBase) return [];
  const profile = FILTER_MAP[filterLabel] ?? FILTER_MAP["150%–250% Poverty Level"];
  const visible = civicRxStore.getState().searchResults.slice(0, 10).map((d) => d.rxcui);
  const rxcuis = visible.length > 0 ? visible : ["861007", "617318"];
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/civicrx/subsidies/evaluate`, {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ rxcuis, fplBracket: profile.fplBracket, insuranceTier: profile.insuranceTier }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { matches?: AssistanceProgramDto[] };
    const matches = Array.isArray(data.matches) ? data.matches : [];
    civicRxStore.getState().setSubsidyMatches(matches);
    return matches.map((m) => `${m.programName} (${m.sponsorName}) — ${m.benefitSummary}`);
  } catch { return []; }
}

export function selectCivicRxEntry(id: string): void {
  if (/^\d{2,12}$/.test(id)) civicRxStore.getState().setSelectedRxcui(id);
}
