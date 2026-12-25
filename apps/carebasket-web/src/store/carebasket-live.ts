import type { AssistanceProgramDto, CarePackId, DrugCatalogItemDto } from "@carebasket/contracts/drugs";
import { DISPENSING_FEE_CENTS } from "@carebasket/contracts/pharmacy";
import { sealPrivacyReceipt, verifyPrivacyReceipt } from "@carebasket/privacy-firewall";
import { WriteWindowLauncher, type WriteWindowOutcome } from "@carebasket/runtime-bridge";
import { DEFAULT_CARE_PACK_LINES } from "../catalog.ts";
import type { SavingsLine } from "../types.ts";
import { careBasketStore } from "./carebasket.store.ts";

const PACK_MAP: Record<string, CarePackId> = { diabetes: "diabetes", heart: "cardio", asthma: "respiratory", senior: "senior" };
const DEFAULT_RESERVE_ITEMS: ReadonlyArray<{ rxcui: string; quantity: 30 | 60 | 90 }> = [
  { rxcui: "861007", quantity: 30 },
  { rxcui: "617318", quantity: 30 },
];

export function getCareBasketApiBase(): string {
  const raw = typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_API_BASE_URL === "string"
    ? import.meta.env.VITE_API_BASE_URL : "";
  return raw.replace(/\/+$/, "");
}
export function getGreenLeafOriginUrl(): string {
  const raw = typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_GREENLEAF_URL === "string"
    ? import.meta.env.VITE_GREENLEAF_URL : "http://[::1]:5175";
  return raw.replace(/\/+$/, "");
}

export function mapDrugDtoToSavingsLine(dto: DrugCatalogItemDto): SavingsLine {
  const brandCents = dto.typicalRetailUnitPriceCents * dto.defaultQty;
  const lowCents = dto.nadacUnitPriceCents * dto.defaultQty + DISPENSING_FEE_CENTS;
  const brandLabel = dto.brandExamples[0] ?? dto.displayName;
  const allergyLabel = dto.allergyClassTags.includes("NONE") ? "General" : dto.allergyClassTags[0].replace(/_/g, " ");
  return {
    id: dto.rxcui,
    brand: dto.isBrand ? dto.displayName : `${brandLabel} (Brand)`,
    generic: dto.displayName,
    subtitle: `${dto.orangeBookRating === "AB" ? "FDA-Approved Generic" : "Public Price Guide"} • ${dto.defaultQty}-day supply`,
    brandCents,
    lowCents,
    allergyClass: allergyLabel,
  };
}

let packFetchSeq = 0;
export async function fetchCarePackSavings(
  packId: string,
  opts: { query?: string; apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<{ items: SavingsLine[]; offlineFallback: boolean }> {
  const seq = ++packFetchSeq;
  const apiBase = opts.apiBase ?? getCareBasketApiBase();
  if (!apiBase) return { items: [...DEFAULT_CARE_PACK_LINES], offlineFallback: false };
  const params = new URLSearchParams({ limit: "12" });
  const mappedPack = PACK_MAP[packId];
  if (mappedPack) params.set("carePackId", mappedPack);
  const q = opts.query?.trim();
  if (q && q.length >= 2) params.set("q", q);
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/civicrx/drugs?${params.toString()}`, { headers: { accept: "application/json" } });
    if (!res.ok) return { items: [...DEFAULT_CARE_PACK_LINES], offlineFallback: true };
    const data = (await res.json()) as { items?: DrugCatalogItemDto[] };
    const dtos = Array.isArray(data.items) ? data.items : [];
    if (seq === packFetchSeq && dtos.length > 0) careBasketStore.getState().setBasketItems(dtos.slice(0, 6).map((d) => ({ rxcui: d.rxcui, quantity: d.defaultQty })));
    const mapped = dtos.map(mapDrugDtoToSavingsLine);
    return { items: mapped.length ? mapped : [...DEFAULT_CARE_PACK_LINES], offlineFallback: false };
  } catch { return { items: [...DEFAULT_CARE_PACK_LINES], offlineFallback: true }; }
}

export async function evaluateLiveSubsidies(
  opts: { apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<{ programs: AssistanceProgramDto[]; offlineFallback: boolean }> {
  const apiBase = opts.apiBase ?? getCareBasketApiBase();
  if (!apiBase) return { programs: [], offlineFallback: false };
  const state = careBasketStore.getState();
  const rxcuis = state.basketItems.length > 0 ? state.basketItems.map((b) => b.rxcui) : DEFAULT_RESERVE_ITEMS.map((b) => b.rxcui);
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/civicrx/subsidies/evaluate`, {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ rxcuis, fplBracket: state.deriveFplBracket(), insuranceTier: state.slyVault.insuranceTier }),
    });
    if (!res.ok) return { programs: [], offlineFallback: true };
    const data = (await res.json()) as { programs?: AssistanceProgramDto[]; matches?: AssistanceProgramDto[] };
    const programs = Array.isArray(data.programs) ? data.programs : Array.isArray(data.matches) ? data.matches : [];
    state.setComparisonResults({ switches: [], matchedProgramIds: programs.map((p) => p.programId), quotedTotalCents: 0, updatedAtIso: new Date().toISOString() });
    return { programs, offlineFallback: false };
  } catch { return { programs: [], offlineFallback: true }; }
}

const sharedLauncher = new WriteWindowLauncher(careBasketStore);
export function disposeGreenLeafLauncher(): void { sharedLauncher.dispose(); }
export async function launchGreenLeafWriteWindow(opts: { launcher?: WriteWindowLauncher; greenleafOrigin?: string } = {}): Promise<WriteWindowOutcome> {
  const state = careBasketStore.getState();
  const items = state.basketItems.length > 0 ? state.basketItems : DEFAULT_RESERVE_ITEMS;
  const outcome = await (opts.launcher ?? sharedLauncher).launchSync({ greenleafOrigin: opts.greenleafOrigin ?? getGreenLeafOriginUrl(), items });
  if (outcome.status === "completed") careBasketStore.getState().setPrivateReceipt(outcome.receipt);
  return outcome;
}

export async function verifyLivePrivacyReceipt(): Promise<{ verified: boolean; digestPrefix: string }> {
  const receipt = await sealPrivacyReceipt(careBasketStore.getState().privacyLedger);
  return { verified: await verifyPrivacyReceipt(receipt), digestPrefix: receipt.sha256Digest.slice(0, 12) };
}
