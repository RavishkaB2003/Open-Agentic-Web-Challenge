const RXCUI_KEY_RE = /^(?:rxcuis?|rxcuiList|fromRxcui|toRxcui|toGenericRxcui)$/i;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const RXCUI_VAL_RE = /^[0-9]{2,12}$/;
const COMPACT_GREENLEAF_RE = /^Stock\+price: [0-9]{2,12}x(?:30|60|90)(?:,[0-9]{2,12}x(?:30|60|90)){0,5}$/;
const COMPACT_CIVICRX_RE = /^Prices\+help: [0-9]{2,12}(?:,[0-9]{2,12}){0,5} (\([A-Z0-9_]+, [A-Z0-9_]+\))$/;

function inspectRawJsonKeys(raw: string, maxDepth = 16): "MAX_DEPTH_EXCEEDED" | "UNSAFE_JSON_STRUCTURE" | null {
  const stack: Array<{ kind: "obj" | "arr"; keys?: Set<string>; expectKey?: boolean }> = [];
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") continue;
    if (ch === "{") {
      if (stack.length > maxDepth) return "MAX_DEPTH_EXCEEDED";
      stack.push({ kind: "obj", keys: new Set(), expectKey: true });
    } else if (ch === "[") {
      if (stack.length > maxDepth) return "MAX_DEPTH_EXCEEDED";
      stack.push({ kind: "arr" });
    } else if (ch === "}" || ch === "]") {
      stack.pop();
    } else if (ch === "," || ch === ":") {
      const top = stack[stack.length - 1];
      if (top?.kind === "obj") top.expectKey = ch === ",";
    } else if (ch === '"') {
      let j = i + 1;
      while (j < raw.length && raw[j] !== '"') j += raw[j] === "\\" ? 2 : 1;
      const top = stack[stack.length - 1];
      if (top?.kind === "obj" && top.expectKey) {
        let key: string;
        try { key = JSON.parse(raw.slice(i, j + 1)) as string; } catch { return "UNSAFE_JSON_STRUCTURE"; }
        if (FORBIDDEN_KEYS.has(key) || top.keys!.has(key)) return "UNSAFE_JSON_STRUCTURE";
        top.keys!.add(key);
      }
      i = j;
    }
  }
  return null;
}

function collectJsonText(node: unknown, incomeOut: string[], fullOut: string[], depth: number, underRxcuiKey: boolean): boolean {
  if (depth < 0) return false;
  if (node === null || node === undefined) return true;
  if (typeof node === "string") {
    fullOut.push(node);
    if (!underRxcuiKey || !RXCUI_VAL_RE.test(node)) incomeOut.push(node);
    return true;
  }
  if (typeof node === "number" || typeof node === "boolean") {
    const str = String(node);
    fullOut.push(str);
    incomeOut.push(str);
    return true;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const canExempt = underRxcuiKey && typeof item === "string" && RXCUI_VAL_RE.test(item);
      if (!collectJsonText(item, incomeOut, fullOut, depth - 1, canExempt)) return false;
    }
    return true;
  }
  if (typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const isRxKey = RXCUI_KEY_RE.test(k);
      fullOut.push(k);
      if (!isRxKey) incomeOut.push(k);
      const allowExempt = isRxKey && (typeof v === "string" || Array.isArray(v));
      if (!collectJsonText(v, incomeOut, fullOut, depth - 1, allowExempt)) return false;
    }
  }
  return true;
}

export function inspectEgressPayload(
  normalized: string
): { ok: true; incomeText: string; decodedText: string | null } | { ok: false; reason: string } {
  const trimmed = normalized.trim();
  const looksJson = (trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"));
  if (!looksJson) {
    if (COMPACT_GREENLEAF_RE.test(trimmed)) return { ok: true, incomeText: "Stock+price:", decodedText: null };
    const civicMatch = COMPACT_CIVICRX_RE.exec(trimmed);
    if (civicMatch) return { ok: true, incomeText: `Prices+help: ${civicMatch[1]}`, decodedText: null };
    const safe = normalized.replace(/\b\d+(?:\.\d+)?[ \t]*(?:mg|mcg|g|ml|iu|%)\b/gi, " ");
    return { ok: true, incomeText: safe, decodedText: null };
  }
  const rawIssue = inspectRawJsonKeys(trimmed);
  if (rawIssue !== null) return { ok: false, reason: rawIssue };
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const incomeOut: string[] = [];
    const fullOut: string[] = [];
    if (!collectJsonText(parsed, incomeOut, fullOut, 16, false)) return { ok: false, reason: "MAX_DEPTH_EXCEEDED" };
    return { ok: true, incomeText: incomeOut.join(" "), decodedText: fullOut.join(" ") };
  } catch {
    return { ok: true, incomeText: normalized, decodedText: null };
  }
}
