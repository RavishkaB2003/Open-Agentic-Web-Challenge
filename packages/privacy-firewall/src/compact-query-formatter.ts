import type { FplBracket } from "./fpl-bracket-normalizer.ts";

export const MAX_EGRESS_QUERY_CHARS = 140 as const;
export const MAX_FEDERATED_ITEMS = 6 as const;

export interface CompactMedSpec {
  rxcui: string;
  ingredient: string;
  strength?: string;
  quantity?: 30 | 60 | 90;
}

export type CompactQueryTarget =
  | { kind: "RXGUARD"; items: readonly CompactMedSpec[] }
  | { kind: "CIVICRX"; items: readonly CompactMedSpec[]; fplBracket: FplBracket; insuranceTier: string }
  | { kind: "GREENLEAF"; items: readonly CompactMedSpec[] };

function cleanToken(input: string, maxLen: number): string {
  return input.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function assertItemCount(items: readonly CompactMedSpec[]): void {
  if (items.length < 1 || items.length > MAX_FEDERATED_ITEMS) {
    throw new RangeError(`Expected 1..${MAX_FEDERATED_ITEMS} medications, got ${items.length}`);
  }
}

export function formatCompactQuery(target: CompactQueryTarget): string {
  assertItemCount(target.items);
  let out: string;
  if (target.kind === "GREENLEAF") {
    const body = target.items.map((i) => `${cleanToken(i.rxcui, 12)}x${i.quantity ?? 30}`).join(",");
    out = `Stock+price: ${body}`;
  } else if (target.kind === "CIVICRX") {
    const rxcuis = target.items.map((i) => cleanToken(i.rxcui, 12)).join(",");
    out = `Prices+help: ${rxcuis} (${cleanToken(target.fplBracket, 20)}, ${cleanToken(target.insuranceTier, 28)})`;
  } else {
    const perItem = Math.max(10, Math.floor((MAX_EGRESS_QUERY_CHARS - 16) / target.items.length) - 2);
    const list = target.items
      .map((i) => cleanToken(i.strength ? `${i.ingredient} ${i.strength}` : i.ingredient, perItem))
      .join(", ");
    out = `Check safety: ${list}`;
  }
  return out.length <= MAX_EGRESS_QUERY_CHARS ? out : out.slice(0, MAX_EGRESS_QUERY_CHARS);
}
