export const SEEDED_CATALOG_RXCUIS = [
  "861007", "861004", "310488", "1545664", "2200658", "1488569", "1486977", "2709603", "665036", "617310",
  "617318", "314076", "104377", "197361", "212549", "979492", "200032", "866436", "859747", "859749",
  "1364447", "308416", "855332", "309362", "200224", "153892", "1014678", "997420", "997422", "198145",
  "1091839", "1091843", "308460", "892246", "966250", "198051", "310429", "310431", "308191", "309114",
  "198335", "152695", "197806", "966222",
] as const;

export const SEEDED_INVENTORY_RXCUIS = [
  "861007", "310488", "1545664", "1488569", "2709603", "617310", "314076", "197361",
  "979492", "200032", "866436", "859747", "1364447", "309362", "200224", "1014678",
  "997420", "198145", "1091839", "892246", "198051", "310429", "308191",
] as const;

export type SeededCatalogRxcui = (typeof SEEDED_CATALOG_RXCUIS)[number];
export type SeededInventoryRxcui = (typeof SEEDED_INVENTORY_RXCUIS)[number];

const FORBIDDEN_PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function findUnsafeObjectKey(value: unknown, maxDepth = 16): string | null {
  if (value === null || typeof value !== "object") return null;
  if (maxDepth < 0) return "<max-depth-exceeded>";
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findUnsafeObjectKey(item, maxDepth - 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_PROTOTYPE_KEYS.has(key) || key.startsWith("$") || key.includes(".")) {
      return key;
    }
    const hit = findUnsafeObjectKey((value as Record<string, unknown>)[key], maxDepth - 1);
    if (hit) return hit;
  }
  return null;
}

export function assertNoUnsafeObjectKeys(value: unknown): void {
  const unsafe = findUnsafeObjectKey(value);
  if (unsafe !== null) {
    throw new Error(`Unsafe object key rejected: "${unsafe}"`);
  }
}
