import type { AllergyClassTag, CarePackId, ORANGE_BOOK_RATINGS, PRICING_UNITS } from "@carebasket/contracts/drugs";
import type { MoneyCents } from "../value-objects/money-cents.ts";
import type { RxCui } from "../value-objects/rx-cui.ts";

export type OrangeBookRating = (typeof ORANGE_BOOK_RATINGS)[number];
export type PricingUnit = (typeof PRICING_UNITS)[number];

export interface DrugCatalogItemProps {
  rxcui: RxCui;
  ndc11: string;
  displayName: string;
  activeIngredient: string;
  brandExamples: ReadonlyArray<string>;
  strength: string;
  dosageForm: string;
  isGeneric: boolean;
  orangeBookRating: OrangeBookRating;
  equivalenceGroupId: string;
  allergyClassTags: ReadonlyArray<AllergyClassTag>;
  unitNadacCents: MoneyCents;
  typicalRetailUnitPriceCents: MoneyCents;
  pricingUnit: PricingUnit;
  defaultQty: 30 | 60 | 90;
  nadacEffectiveDate: string;
  carePackTags: ReadonlyArray<CarePackId>;
}

export class DrugCatalogItem {
  readonly props: DrugCatalogItemProps;
  readonly typicalRetailBrandMonthCents: MoneyCents;

  constructor(props: DrugCatalogItemProps) {
    this.props = props;
    this.typicalRetailBrandMonthCents = props.typicalRetailUnitPriceCents.multiply(props.defaultQty);
  }

  matchesAllergyTags(patientTags: ReadonlyArray<string>): string[] {
    const normalized = new Set(patientTags.map((t) => t.trim().toUpperCase()).filter((t) => t && t !== "NONE"));
    if (normalized.size === 0) return [];
    const hits: string[] = [];
    for (const tag of this.props.allergyClassTags) {
      if (tag === "NONE") continue;
      if (normalized.has(tag) || (tag === "CEPHALOSPORIN_BETA_LACTAM" && normalized.has("PENICILLIN_BETA_LACTAM"))) {
        hits.push(tag);
      }
    }
    return hits;
  }
}
