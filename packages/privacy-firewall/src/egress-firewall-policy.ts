import { MAX_EGRESS_QUERY_CHARS } from "./compact-query-formatter.ts";
import { scanPiiPatterns } from "./pii-pattern-scanner.ts";

export interface SlyDataContext {
  householdIncomeUsd?: number;
  allergies?: readonly string[];
  redactedPiiSpans?: readonly string[];
  catalogDrugTokens?: readonly string[];
}

export type EgressFirewallDecision =
  | { allowed: true }
  | { allowed: false; code: "EGRESS_TOO_LONG" | "EGRESS_FIREWALL_BLOCKED"; message: string; reasons: readonly string[] };

const RXCUI_KEY_RE = /^rxcui(?:s|list)?$/i;
const ALLERGY_CTX_RE = /\b(?:allerg(?:y|ic|ies)|intoleran(?:t|ce)|reaction|anaphylaxis|hives)\b/i;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function collectNonRxcuiText(node: unknown, out: string[], depth = 16, underRxcui = false): boolean {
  if (depth < 0) return false;
  if (node === null || node === undefined) return true;
  if (typeof node === "string" || typeof node === "number" || typeof node === "boolean") {
    const str = String(node);
    if (!underRxcui || !/^[0-9]{2,12}$/.test(str)) out.push(str);
    return true;
  }
  if (Array.isArray(node)) {
    for (const item of node) if (!collectNonRxcuiText(item, out, depth - 1, underRxcui)) return false;
    return true;
  }
  if (typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const isRxKey = RXCUI_KEY_RE.test(k);
      if (!isRxKey) out.push(k);
      if (!collectNonRxcuiText(v, out, depth - 1, isRxKey)) return false;
    }
  }
  return true;
}

function extractInspectableText(payload: string): { ok: true; text: string } | { ok: false } {
  const trimmed = payload.trim();
  if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const chunks: string[] = [];
      if (!collectNonRxcuiText(parsed, chunks)) return { ok: false };
      return { ok: true, text: chunks.join(" ") };
    } catch {
      return { ok: true, text: payload };
    }
  }
  return { ok: true, text: payload };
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
  const extracted = extractInspectableText(payload);
  if (!extracted.ok) {
    return { allowed: false, code: "EGRESS_FIREWALL_BLOCKED", message: "EGRESS_FIREWALL_BLOCKED: payload nesting too deep", reasons: ["MAX_DEPTH_EXCEEDED"] };
  }
  const text = extracted.text;
  const reasons = new Set<string>(scanPiiPatterns(text, sly.redactedPiiSpans).map((m) => m.category));
  if (typeof sly.householdIncomeUsd === "number" && Number.isFinite(sly.householdIncomeUsd) && sly.householdIncomeUsd > 0) {
    const raw = String(Math.round(sly.householdIncomeUsd));
    const formatted = Math.round(sly.householdIncomeUsd).toLocaleString("en-US");
    if (new RegExp(`(?<!\\d)(?:${escapeRe(raw)}|${escapeRe(formatted)})(?!\\d)`).test(text)) reasons.add("SLY_INCOME");
  }
  const catalogSet = new Set((sly.catalogDrugTokens ?? []).map((t) => t.toLowerCase()));
  const hasAllergyCtx = ALLERGY_CTX_RE.test(text);
  for (const rawAllergy of sly.allergies ?? []) {
    const tok = rawAllergy.trim();
    if (tok.length < 3) continue;
    if (new RegExp(`\\b${escapeRe(tok)}\\b`, "i").test(text) && (hasAllergyCtx || !catalogSet.has(tok.toLowerCase()))) {
      reasons.add("SLY_ALLERGY");
    }
  }
  if (reasons.size > 0) {
    const list = [...reasons];
    return { allowed: false, code: "EGRESS_FIREWALL_BLOCKED", message: `EGRESS_FIREWALL_BLOCKED: withheld private data (${list.join(", ")})`, reasons: list };
  }
  return { allowed: true };
}
