import type { MoneyCents } from "../value-objects/money-cents.ts";
import type { RxCui } from "../value-objects/rx-cui.ts";
import type { DrugCatalogItem } from "./drug-catalog-item.ts";

export class GenericGroup {
  readonly equivalenceGroupId: string;
  readonly activeIngredient: string;
  readonly referenceBrandRxcui: RxCui | null;
  readonly abGenerics: ReadonlyArray<DrugCatalogItem>;

  constructor(opts: {
    equivalenceGroupId: string;
    activeIngredient: string;
    referenceBrandRxcui: RxCui | null;
    abGenerics: ReadonlyArray<DrugCatalogItem>;
  }) {
    this.equivalenceGroupId = opts.equivalenceGroupId;
    this.activeIngredient = opts.activeIngredient;
    this.referenceBrandRxcui = opts.referenceBrandRxcui;
    this.abGenerics = opts.abGenerics;
  }

  computeMonthlySavings(brand: DrugCatalogItem, generic: DrugCatalogItem, quantity: number): MoneyCents {
    return brand.props.typicalRetailUnitPriceCents.multiply(quantity).subtractFloorZero(generic.props.unitNadacCents.multiply(quantity));
  }
}
