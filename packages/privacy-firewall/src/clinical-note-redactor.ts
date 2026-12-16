import { DIRECT_PII_REDACT_RE, escapeRegex, normalizeForSecurityScan, scanPiiPatterns } from "./pii-pattern-scanner.ts";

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
const PLACEHOLDER = "[removed privately]";
const LABEL_RE = /\b(Patient(?:[ \t]+Name)?|Full[ \t]+Name|Name|Caregiver|Provider|Doctor|Physician)[ \t]*:[ \t]*/gi;
const SALUTE_RE = /\b(Hi|Hello|Dear|Sincerely|Regards|Signed)(?:[ \t]*[,:])?[ \t]+/gi;
const TITLE_NAME_RE = /^(?:(?:Dr\.?|Mr\.?|Mrs\.?|Ms\.?)[ \t]+)?([A-Z][a-zA-Z'-]+,[ \t]+[A-Z][a-zA-Z'-]+(?:[ \t]+[A-Z]\.?)?|[A-Z][a-zA-Z'-]+(?:[ \t]+(?:[A-Z]\.|[A-Z][a-zA-Z'-]+)){1,3})/;
const SINGLE_SALUTE_NAME_RE = /^(?:(?:Dr\.?|Mr\.?|Mrs\.?|Ms\.?)[ \t]+)?([A-Z][a-zA-Z'-]+)(?=[ \t]*[,!:\r\n]|$)/;
const STANDALONE_DR_RE = /\bDr\.?[ \t]+(?!(?:Apt|Suite|Ste|Unit|Bldg|Floor)\b)([A-Z][a-zA-Z'-]+(?:[ \t]+(?:[A-Z]\.|[A-Z][a-zA-Z'-]+)){0,2})/g;

function extractNamesByPrefix(text: string, prefixRe: RegExp, allowSingle: boolean, names: Set<string>): string {
  const lines = text.split(/\r?\n/);
  return lines.map((line) => {
    prefixRe.lastIndex = 0;
    let out = "";
    let cursor = 0;
    for (const m of line.matchAll(prefixRe)) {
      const start = m.index ?? 0;
      const after = start + m[0].length;
      if (start < cursor) continue;
      const tail = line.slice(after);
      const hit = TITLE_NAME_RE.exec(tail) ?? (allowSingle ? SINGLE_SALUTE_NAME_RE.exec(tail) : null);
      if (hit) {
        names.add(hit[1].trim());
        out += line.slice(cursor, after) + PLACEHOLDER;
        cursor = after + hit[0].length;
      }
    }
    return out + line.slice(cursor);
  }).join("\n");
}

export function redactClinicalNoteTransient(
  rawNote: string,
  catalogAllowlist: readonly CatalogDrugMatcher[] = []
): TransientRedactionResult {
  const start = performance.now();
  const bounded = normalizeForSecurityScan(rawNote.slice(0, MAX_NOTE_CHARS));
  const names = new Set<string>();
  const spans = new Set<string>();

  let redacted = extractNamesByPrefix(bounded, LABEL_RE, false, names);
  redacted = extractNamesByPrefix(redacted, SALUTE_RE, true, names);
  const preHits = scanPiiPatterns(redacted);
  const streetVals = new Set<string>();
  for (const h of preHits) {
    if (h.bareValue.length >= 3) spans.add(h.bareValue);
    if (h.category === "STREET_ADDRESS" && h.value.length >= 3) streetVals.add(h.value);
  }
  if (streetVals.size > 0) {
    const orderedStreets = [...streetVals].sort((a, b) => b.length - a.length).slice(0, 100);
    redacted = redacted.replace(new RegExp(orderedStreets.map(escapeRegex).join("|"), "gi"), PLACEHOLDER);
  }
  redacted = redacted.replace(STANDALONE_DR_RE, (_m, name: string) => { names.add(name.trim()); return PLACEHOLDER; });
  for (const n of names) {
    spans.add(n);
    if (n.includes(",")) {
      const [last, first] = n.split(",").map((s) => s.trim());
      if (first && last) spans.add(`${first} ${last}`);
    }
  }
  const nameList = [...names, ...[...spans].filter((s) => s.includes(" "))].filter((s) => s.length >= 3).sort((a, b) => b.length - a.length);
  if (nameList.length > 0) {
    redacted = redacted.replace(new RegExp([...new Set(nameList)].map(escapeRegex).join("|"), "gi"), PLACEHOLDER);
  }
  DIRECT_PII_REDACT_RE.lastIndex = 0;
  redacted = redacted.replace(DIRECT_PII_REDACT_RE, PLACEHOLDER);
  const lower = redacted.toLowerCase();
  const matchedRxcuis = catalogAllowlist
    .filter((d) => d.matchTerms.some((t) => t.length >= 3 && new RegExp(`\\b${escapeRegex(t.toLowerCase())}\\b`).test(lower)))
    .map((d) => d.rxcui);
  return {
    redactedPreview: redacted,
    redactedPiiSpans: [...spans].sort((a, b) => b.length - a.length),
    matchedRxcuis,
    durationMs: Math.round((performance.now() - start) * 100) / 100,
  };
}
