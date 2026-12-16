import { scanPiiPatterns } from "./pii-pattern-scanner.ts";

export interface CatalogDrugMatcher {
  rxcui: string;
  displayName: string;
  matchTerms: readonly string[];
}

export interface TransientRedactionResult {
  redactedPreview: string;
  redactedPiiSpans: readonly string[];
  matchedRxcuis: readonly string[];
  durationMs: number;
}

const MAX_NOTE_CHARS = 16_384;
const LABELED_NAME_RE = /\b(Patient(?:\s+Name)?|Full\s+Name|Name)\s*:\s*([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+){1,3})/g;
const SALUTATION_NAME_RE = /\b(Hi|Hello|Dear|Sincerely,?|Regards,?|Signed,?)\s+(?:(?:Dr\.?|Mr\.?|Mrs\.?|Ms\.?)\s+)?([A-Z][a-zA-Z'-]+\s+[A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)?)/g;
const PLACEHOLDER = "[removed privately]";

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function redactClinicalNoteTransient(
  rawNote: string,
  catalogAllowlist: readonly CatalogDrugMatcher[] = []
): TransientRedactionResult {
  const start = performance.now();
  const bounded = rawNote.slice(0, MAX_NOTE_CHARS);
  const spans = new Set<string>();
  let redacted = bounded.replace(LABELED_NAME_RE, (_m, label: string, name: string) => {
    spans.add(name.trim());
    return `${label}: ${PLACEHOLDER}`;
  });
  redacted = redacted.replace(SALUTATION_NAME_RE, (_m, lead: string, name: string) => {
    spans.add(name.trim());
    return `${lead} ${PLACEHOLDER}`;
  });
  const patternHits = scanPiiPatterns(redacted);
  for (const hit of patternHits) {
    const clean = hit.value.trim();
    if (clean.length >= 3) spans.add(clean);
  }
  const ordered = [...spans].sort((a, b) => b.length - a.length);
  for (const span of ordered) {
    redacted = redacted.replace(new RegExp(escapeRe(span), "gi"), PLACEHOLDER);
  }
  const lower = redacted.toLowerCase();
  const matchedRxcuis: string[] = [];
  for (const drug of catalogAllowlist) {
    if (drug.matchTerms.some((t) => t.length >= 3 && new RegExp(`\\b${escapeRe(t.toLowerCase())}\\b`).test(lower))) {
      matchedRxcuis.push(drug.rxcui);
    }
  }
  return {
    redactedPreview: redacted,
    redactedPiiSpans: ordered,
    matchedRxcuis,
    durationMs: Math.round((performance.now() - start) * 100) / 100,
  };
}
