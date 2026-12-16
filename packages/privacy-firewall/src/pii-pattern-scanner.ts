export type PiiCategory =
  | "SSN"
  | "MRN"
  | "DOB"
  | "EMAIL"
  | "PHONE"
  | "STREET_ADDRESS"
  | "CURRENCY_AMOUNT"
  | "REDACTED_SPAN";

export interface PiiMatch {
  category: PiiCategory;
  value: string;
}

const PHARMACOLOGY_MASKS: readonly RegExp[] = [
  /\b\d+(?:\.\d+)?\s*(?:mg|mcg|ml|g|iu)\s+(?:DR|ER|SR|XR|CR|IR|LA)\b/gi,
  /\bSt\.?\s+John(?:'s)?(?:\s+Wort)?\b/gi,
];

const DIRECT_PATTERNS: ReadonlyArray<{ category: PiiCategory; regex: RegExp }> = [
  { category: "SSN", regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  { category: "MRN", regex: /\b(?:MRN|Medical\s+Record(?:\s+No\.?|\s+#)?)\s*[:#-]?\s*[A-Z0-9-]{4,20}\b/gi },
  { category: "DOB", regex: /\b(?:DOB|Date\s+of\s+Birth|Born)\s*[:#-]?\s*(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})\b/gi },
  { category: "EMAIL", regex: /\b[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,128}\.[A-Z]{2,12}\b/gi },
  { category: "PHONE", regex: /(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\b\d{3})[-.\s]\d{3}[-.\s]\d{4}\b/g },
  { category: "CURRENCY_AMOUNT", regex: /\$\s?\d[\d,]*(?:\.\d{1,2})?/g },
];

const STREET_PATTERN =
  /\b\d{1,5}\s+[A-Za-z0-9.]+(?:\s+[A-Za-z0-9.]+){0,4}\s+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Way|Parkway|Pkwy)\b\.?/gi;

export function maskPharmacologyTokens(text: string): string {
  let masked = text;
  for (const re of PHARMACOLOGY_MASKS) {
    masked = masked.replace(re, (m) => " ".repeat(m.length));
  }
  return masked;
}

export function scanPiiPatterns(text: string, redactedPiiSpans: readonly string[] = []): PiiMatch[] {
  const matches: PiiMatch[] = [];
  for (const { category, regex } of DIRECT_PATTERNS) {
    regex.lastIndex = 0;
    for (const hit of text.matchAll(regex)) {
      matches.push({ category, value: hit[0] });
    }
  }
  const streetSafeText = maskPharmacologyTokens(text);
  STREET_PATTERN.lastIndex = 0;
  for (const hit of streetSafeText.matchAll(STREET_PATTERN)) {
    matches.push({ category: "STREET_ADDRESS", value: hit[0] });
  }
  const lower = text.toLowerCase();
  for (const rawSpan of redactedPiiSpans) {
    const span = rawSpan.trim();
    if (span.length >= 3 && lower.includes(span.toLowerCase())) {
      matches.push({ category: "REDACTED_SPAN", value: span });
    }
  }
  return matches;
}
