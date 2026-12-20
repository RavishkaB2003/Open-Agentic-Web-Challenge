import { ValidationError } from "../errors/domain-error.ts";

const MAX_INT32 = 2_147_483_647;

export class MoneyCents {
  readonly cents: number;
  private constructor(cents: number) { this.cents = cents; }

  static of(cents: number): MoneyCents {
    if (!Number.isSafeInteger(cents) || cents < 0 || cents > MAX_INT32) {
      throw new ValidationError(`Invalid non-negative Int32 cents value: ${String(cents)}`);
    }
    return new MoneyCents(cents);
  }

  add(other: MoneyCents): MoneyCents { return MoneyCents.of(this.cents + other.cents); }
  subtractFloorZero(other: MoneyCents): MoneyCents { return MoneyCents.of(Math.max(0, this.cents - other.cents)); }

  multiply(factor: number): MoneyCents {
    if (!Number.isSafeInteger(factor) || factor < 0) {
      throw new ValidationError(`Invalid non-negative integer multiplier: ${String(factor)}`);
    }
    return MoneyCents.of(this.cents * factor);
  }

  toUsdString(): string { return `$${(this.cents / 100).toFixed(2)}`; }
}
