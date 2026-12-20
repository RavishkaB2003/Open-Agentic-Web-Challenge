import type { AllergyClassTag, CarePackId } from "@carebasket/contracts/drugs";

export interface DrugSeedDoc {
  rxcui: string; ndc11: string; displayName: string; activeIngredient: string;
  brandExamples: string[]; strength: string; doseForm: string; isBrand: boolean;
  orangeBookRating: "AB" | "NONE"; genericGroupId: string;
  nadacUnitPriceCents: number; typicalRetailUnitPriceCents: number;
  pricingUnit: "EA"; nadacEffectiveDate: string; defaultQty: 30 | 60 | 90;
  carePackIds: string[]; allergyClassTags: AllergyClassTag[];
  searchTokens: string[]; schemaVersion: number;
}

export interface CompactDrugRow {
  rxcui: string; ndc11: string; displayName: string; activeIngredient: string;
  brandExamples: string[]; strength: string; doseForm: string; isBrand: boolean;
  ob: "AB" | "NONE"; group: string; nadac: number; retail: number;
  qty: 30 | 60 | 90; packs: CarePackId[]; allergies: AllergyClassTag[];
}

const TOKEN_RE = /^[a-z0-9-]{2,40}$/;

export function buildSearchTokens(displayName: string, activeIngredient: string, brandExamples: ReadonlyArray<string>, strength: string, rxcui: string): string[] {
  const out = new Set<string>();
  const add = (raw: string) => {
    for (const part of raw.toLowerCase().split(/[^a-z0-9-]+/)) {
      if (TOKEN_RE.test(part)) out.add(part);
    }
  };
  add(activeIngredient);
  add(displayName);
  for (const b of brandExamples) add(b);
  const compactStrength = strength.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (TOKEN_RE.test(compactStrength)) out.add(compactStrength);
  if (TOKEN_RE.test(rxcui)) out.add(rxcui);
  return [...out].slice(0, 24);
}

export function makeDrugSeed(r: CompactDrugRow): DrugSeedDoc {
  return {
    rxcui: r.rxcui, ndc11: r.ndc11, displayName: r.displayName, activeIngredient: r.activeIngredient,
    brandExamples: [...r.brandExamples], strength: r.strength, doseForm: r.doseForm, isBrand: r.isBrand,
    orangeBookRating: r.ob, genericGroupId: r.group, nadacUnitPriceCents: r.nadac, typicalRetailUnitPriceCents: r.retail,
    pricingUnit: "EA", nadacEffectiveDate: "2026-11-20", defaultQty: r.qty,
    carePackIds: r.packs.map((p) => `care_pack_${p}`), allergyClassTags: [...r.allergies],
    searchTokens: buildSearchTokens(r.displayName, r.activeIngredient, r.brandExamples, r.strength, r.rxcui),
    schemaVersion: 1,
  };
}
