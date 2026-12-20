import { InsufficientStockError, OccVersionConflictError, QuotedPriceMismatchError, ValidationError } from "../errors/domain-error.ts";
import { MoneyCents } from "../value-objects/money-cents.ts";
import type { RxCui } from "../value-objects/rx-cui.ts";

export const DISPENSING_FEE_CENTS = 400 as const;

export interface PharmacyInventoryStockProps {
  pharmacyId: string;
  rxcui: RxCui;
  displayName: string;
  strength: string;
  doseForm: string;
  availableUnits: number;
  reservedUnits: number;
  unitNadacCents: MoneyCents;
  dispensingFeeCents: MoneyCents;
  version: number;
  updatedAt: Date;
}

export class PharmacyInventoryStock {
  readonly props: PharmacyInventoryStockProps;

  constructor(props: PharmacyInventoryStockProps) {
    if (props.dispensingFeeCents.cents !== DISPENSING_FEE_CENTS) {
      throw new ValidationError(`dispensingFeeCents must equal ${DISPENSING_FEE_CENTS}`);
    }
    this.props = props;
  }

  toCurrentResource(): Record<string, unknown> {
    return {
      pharmacyId: this.props.pharmacyId,
      rxcui: this.props.rxcui.value,
      availableUnits: this.props.availableUnits,
      reservedUnits: this.props.reservedUnits,
      unitNadacCents: this.props.unitNadacCents.cents,
      dispensingFeeCents: this.props.dispensingFeeCents.cents,
      version: this.props.version,
      updatedAt: this.props.updatedAt.toISOString(),
    };
  }

  computeLineTotalCents(quantity: 30 | 60 | 90): MoneyCents {
    return this.props.unitNadacCents.multiply(quantity).add(this.props.dispensingFeeCents);
  }

  assertHoldable(quantity: 30 | 60 | 90, expectedVersion: number, quotedNadacCents: number): void {
    const currentResource = this.toCurrentResource();
    if (this.props.version !== expectedVersion) {
      throw new OccVersionConflictError(`Inventory version conflict for ${this.props.rxcui.value}`, { currentResource });
    }
    if (this.props.unitNadacCents.cents !== quotedNadacCents) {
      throw new QuotedPriceMismatchError(`Quoted price changed for ${this.props.rxcui.value}`, { currentResource });
    }
    if (this.props.availableUnits < quantity) {
      throw new InsufficientStockError(`Insufficient stock for ${this.props.rxcui.value}`, { currentResource });
    }
  }
}
