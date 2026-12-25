export type PiiCategory =
  | "SSN"
  | "MRN"
  | "DOB"
  | "EMAIL"
  | "PHONE"
  | "STREET_ADDRESS"
  | "CURRENCY_AMOUNT"
  | "PATIENT_NAME"
  | "HOUSEHOLD_SIZE"
  | "REDACTED_SPAN";

export interface PiiMatch {
  category: PiiCategory;
  value: string;
  bareValue: string;
}

const ZERO_WIDTH_RE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const PHARMACOLOGY_MASKS: readonly RegExp[] = [
  /\b\d+(?:\.\d+)?[ \t]*(?:mg|mcg|ml|g|iu)[ \t]+(?:DR|ER|SR|XR|CR|IR|LA)\b/gi,
  /\bSt\.?[ \t]+John(?:'s)?[ \t]+Wort\b/gi,
];

const DIRECT_PATTERNS: ReadonlyArray<{ category: PiiCategory; regex: RegExp; group?: number }> = [
  { category: "SSN", regex: /\b\d{3}[-\s]\d{2}[-\s]\d{4}\b/g },
  { category: "MRN", regex: /\b(?:MRN|Medical[ \t]+Record(?:[ \t]+(?:Number|No\.?|#))?)[ \t]*[:#-]?[ \t]*([A-Z0-9][A-Z0-9-]{3,19})\b/gi, group: 1 },
  { category: "DOB", regex: /\b(?:D\.?O\.?B\.?|Date[ \t]+of[ \t]+Birth|Born)[ \t]*[:#-]?[ \t]*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Za-z]{3,9}[ \t]+\d{1,2},?[ \t]+\d{4})\b/gi, group: 1 },
  { category: "DOB", regex: /\b(?:(?:0?[1-9]|1[0-2])[/.](?:0?[1-9]|[12]\d|3[01])[/.](?:19|20)\d{2}|(?:19|20)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))\b/g },
  { category: "EMAIL", regex: /\b[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,128}\.[A-Z]{2,24}\b/gi },
  { category: "PHONE", regex: /(?:\+?1[-. ]?)?(?:\(\d{3}\)[-. ]?|\b\d{3}[-. ])\d{3}[-. ]\d{4}\b/g },
  { category: "CURRENCY_AMOUNT", regex: /(?:\$[ \t]*|\bUSD[ \t]+)\d[\d,]*(?:\.\d{1,2})?\b/gi },
  { category: "HOUSEHOLD_SIZE", regex: /\b(?:household[ \t]+(?:of|size:?|has)[ \t]+\d{1,2}(?:[ \t]+(?:people|persons|members))?|\d{1,2}[ \t]+(?:people|persons|members)[ \t]+in[ \t]+(?:my|our)[ \t]+household)\b/gi },
];

const PATIENT_NAME_PATTERNS: readonly RegExp[] = [
  /\b(?:patient(?:[ \t]+name)?|full[ \t]+name)[ \t]*:[ \t]*([a-z][a-z'-]+(?:[ \t]+[a-z][a-z'-]+){1,2})\b/gi,
  /\bmy[ \t]+name[ \t]+is[ \t]+([a-z][a-z'-]+(?:[ \t]+[a-z][a-z'-]+){1,2})\b/gi,
];

const STREET_PATTERN =
  /\b\d{1,5}[ \t]+(?!(?:mg|mcg|ml|g|iu|tablets?|capsules?|per)\b)[A-Za-z0-9.]+(?:[ \t]+[A-Za-z0-9.]+){0,3}[ \t]+(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|Lane|Ln\.?|Court|Ct\.?|Parkway|Pkwy\.?)\b/gi;

export const DIRECT_PII_REDACT_RE = new RegExp(DIRECT_PATTERNS.map((p) => p.regex.source).join("|"), "gi");

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function normalizeForSecurityScan(text: string): string {
  return text.replace(ZERO_WIDTH_RE, "").normalize("NFKC");
}

export function maskPharmacologyTokens(text: string): string {
  let masked = text;
  for (const re of PHARMACOLOGY_MASKS) {
    masked = masked.replace(re, (m) => " ".repeat(m.length));
  }
  return masked;
}

export function scanPiiPatterns(rawText: string, redactedPiiSpans: readonly string[] = []): PiiMatch[] {
  const text = normalizeForSecurityScan(rawText);
  const matches: PiiMatch[] = [];
  for (const { category, regex, group } of DIRECT_PATTERNS) {
    regex.lastIndex = 0;
    for (const hit of text.matchAll(regex)) {
      matches.push({ category, value: hit[0], bareValue: (group ? hit[group] : hit[0]).trim() });
    }
  }
  for (const nameRe of PATIENT_NAME_PATTERNS) {
    nameRe.lastIndex = 0;
    for (const hit of text.matchAll(nameRe)) {
      matches.push({ category: "PATIENT_NAME", value: hit[0], bareValue: (hit[1] ?? hit[0]).trim() });
    }
  }
  const streetSafeText = maskPharmacologyTokens(text);
  STREET_PATTERN.lastIndex = 0;
  for (const hit of streetSafeText.matchAll(STREET_PATTERN)) {
    if (!/\bper[ \t]+Dr\.?$/i.test(hit[0])) {
      matches.push({ category: "STREET_ADDRESS", value: hit[0], bareValue: hit[0].trim() });
    }
  }
  const collapsed = text.replace(/\s+/g, " ").toLowerCase();
  const compact = collapsed.replace(/\s+/g, "");
  for (const rawSpan of redactedPiiSpans) {
    const span = normalizeForSecurityScan(rawSpan).replace(/\s+/g, " ").trim();
    const spanLower = span.toLowerCase();
    const spanCompact = spanLower.replace(/\s+/g, "");
    if (span.length >= 3 && (collapsed.includes(spanLower) || (span.includes(" ") && compact.includes(spanCompact)))) {
      matches.push({ category: "REDACTED_SPAN", value: span, bareValue: span });
    }
  }
  return matches;
}
