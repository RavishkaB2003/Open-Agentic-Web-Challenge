import { ValidationError } from "../errors/domain-error.ts";

const RXCUI_RE = /^[0-9]{2,12}$/;

export class RxCui {
  readonly value: string;
  private constructor(value: string) { this.value = value; }

  static parse(raw: string): RxCui {
    if (typeof raw !== "string" || !RXCUI_RE.test(raw)) {
      throw new ValidationError(`Invalid RxCUI "${String(raw)}"`);
    }
    return new RxCui(raw);
  }

  static sortByRxcui<T extends { rxcui: string }>(items: ReadonlyArray<T>): T[] {
    return [...items].sort((a, b) => (a.rxcui < b.rxcui ? -1 : a.rxcui > b.rxcui ? 1 : 0));
  }

  static sortAndDeduplicateItems<T extends { rxcui: string }>(items: ReadonlyArray<T>): T[] {
    if (!Array.isArray(items) || items.length === 0) {
      throw new ValidationError("Items list must contain at least one RxCUI");
    }
    const seen = new Set<string>();
    for (const item of items) {
      RxCui.parse(item.rxcui);
      if (seen.has(item.rxcui)) throw new ValidationError(`Duplicate rxcui "${item.rxcui}" is forbidden`);
      seen.add(item.rxcui);
    }
    return RxCui.sortByRxcui(items);
  }
}
