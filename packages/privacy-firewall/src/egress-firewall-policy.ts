import { MAX_EGRESS_QUERY_CHARS } from "./compact-query-formatter.ts";
import { inspectEgressPayload } from "./json-egress-inspector.ts";
import { escapeRegex, normalizeForSecurityScan, scanPiiPatterns } from "./pii-pattern-scanner.ts";

export interface SlyDataContext {
  householdIncomeUsd?: number;
  allergies?: readonly string[];
  redactedPiiSpans?: readonly string[];
  catalogDrugTokens?: readonly string[];
}

export type EgressFirewallDecision =
  | { allowed: true }
  | { allowed: false; code: "EGRESS_TOO_LONG" | "EGRESS_FIREWALL_BLOCKED"; message: string; reasons: readonly string[] };

const ALLERGY_CTX_RE =
  /\b(?:allerg(?:y|ic|ies)|intoleran(?:t|ce)|reaction|anaphylaxis|hives|rash|swelling|hypersensitivity|avoid|contraindicated)\b/i;

function buildIncomeVariants(income: number): string[] {
  const variants = new Set<string>();
  const exact = String(income);
  const trunc = Math.trunc(income);
  const rounded = Math.round(income);
  variants.add(exact);
  variants.add(String(trunc));
  variants.add(String(rounded));
  variants.add(trunc.toLocaleString("en-US"));
  variants.add(rounded.toLocaleString("en-US"));
  if (exact.includes(".")) {
    const [intPart, frac] = exact.split(".");
    variants.add(`${Number(intPart).toLocaleString("en-US")}.${frac}`);
  }
  return [...variants].filter((v) => v.length >= 4);
}

const CANONICAL_ALLERGY_SYNONYMS: Record<string, readonly string[]> = {
  PENICILLIN_BETA_LACTAM: ["penicillin", "beta lactam", "beta-lactam"],
  SULFONAMIDE: ["sulfa", "sulfonamide", "sulfonamides"],
  NSAID_SALICYLATE: ["nsaid", "nsaids", "salicylate", "aspirin"],
  ACE_INHIBITOR: ["ace inhibitor", "ace-inhibitor"],
  STATIN: ["statin", "statins"],
  STATIN_MYOPATHY: ["statin", "statins", "myopathy"],
};

function expandAllergyTokens(rawAllergies: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of rawAllergies) {
    const norm = normalizeForSecurityScan(raw).trim();
    const upper = norm.toUpperCase();
    if (!norm || upper === "NONE") continue;
    for (const syn of CANONICAL_ALLERGY_SYNONYMS[upper] ?? []) out.add(syn);
    for (const part of norm.split(/[(),/;_]+/)) {
      const tok = part.trim();
      if (tok.length >= 3 && tok.toUpperCase() !== "NONE") out.add(tok);
    }
  }
  return [...out];
}

export function evaluateEgressPayload(
  payload: string,
  sly: SlyDataContext = {},
  options: { enforceLengthCap?: boolean } = {}
): EgressFirewallDecision {
  const enforceLen = options.enforceLengthCap ?? true;
  if (enforceLen && payload.length > MAX_EGRESS_QUERY_CHARS) {
    const msg = `EGRESS_TOO_LONG (${payload.length}/${MAX_EGRESS_QUERY_CHARS} chars): shorten to compact canonical format`;
    return { allowed: false, code: "EGRESS_TOO_LONG", message: msg, reasons: ["LENGTH_EXCEEDED"] };
  }
  const normalized = normalizeForSecurityScan(payload);
  const reasons = new Set<string>(scanPiiPatterns(normalized, sly.redactedPiiSpans).map((m) => m.category));
  const view = inspectEgressPayload(normalized);
  const decodedNorm = view.ok && view.decodedText !== null ? normalizeForSecurityScan(view.decodedText) : null;
  if (decodedNorm !== null) {
    for (const m of scanPiiPatterns(decodedNorm, sly.redactedPiiSpans)) reasons.add(m.category);
  }
  if (!view.ok) {
    reasons.add(view.reason);
  } else if (typeof sly.householdIncomeUsd === "number" && Number.isFinite(sly.householdIncomeUsd) && sly.householdIncomeUsd >= 1000) {
    const variants = buildIncomeVariants(sly.householdIncomeUsd).map(escapeRegex);
    if (variants.length > 0 && new RegExp(`(?<!\\d)(?:${variants.join("|")})(?!\\d)`).test(view.incomeText)) {
      reasons.add("SLY_INCOME");
    }
  }
  const catalogSet = new Set((sly.catalogDrugTokens ?? []).map((t) => normalizeForSecurityScan(t).toLowerCase()));
  const allergyText = decodedNorm !== null ? `${normalized} ${decodedNorm}` : normalized;
  const hasAllergyCtx = ALLERGY_CTX_RE.test(allergyText);
  for (const tok of expandAllergyTokens(sly.allergies ?? [])) {
    if (new RegExp(`\\b${escapeRegex(tok)}\\b`, "i").test(allergyText) && (hasAllergyCtx || !catalogSet.has(tok.toLowerCase()))) {
      reasons.add("SLY_ALLERGY");
    }
  }
  if (reasons.size > 0) {
    const list = [...reasons];
    return { allowed: false, code: "EGRESS_FIREWALL_BLOCKED", message: `EGRESS_FIREWALL_BLOCKED: withheld private data (${list.join(", ")})`, reasons: list };
  }
  return { allowed: true };
}
