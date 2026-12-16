export type ConsentDecision = "ALLOW_ONCE" | "ALWAYS_ALLOW_SESSION" | "DECLINED" | "FIREWALL_BLOCKED";

export interface PrivacyLedgerEntry {
  seq: number;
  timestampIso: string;
  destinationOrigin: string;
  actionOrPeerName: string;
  outboundPayload: string;
  withheldSlyDataFields: readonly string[];
  consentDecision: ConsentDecision;
}

export interface SignedPrivacyReceipt {
  schemaVersion: 1;
  generatedAtIso: string;
  zeroPiiConfirmed: true;
  ledgerEntries: readonly PrivacyLedgerEntry[];
  canonicalPreimageJson: string;
  sha256Digest: string;
}

const VALID_DECISIONS = new Set<string>(["ALLOW_ONCE", "ALWAYS_ALLOW_SESSION", "DECLINED", "FIREWALL_BLOCKED"]);
const SHA256_RE = /^[a-f0-9]{64}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function serializeJcs(value: unknown, depth: number): string {
  if (depth < 0) throw new RangeError("JCS canonicalization exceeded maximum depth");
  if (value === null) return "null";
  if (typeof value === "object" && typeof (value as { toJSON?: unknown }).toJSON === "function") {
    return serializeJcs((value as { toJSON: () => unknown }).toJSON(), depth - 1);
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError("JCS does not permit NaN or Infinity");
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    const items = Array.from(value, (v) => (v === undefined || typeof v === "function" || typeof v === "symbol" ? "null" : serializeJcs(v, depth - 1)));
    return `[${items.join(",")}]`;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined && typeof obj[k] !== "function" && typeof obj[k] !== "symbol")
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const pairs = keys.map((k) => `${JSON.stringify(k)}:${serializeJcs(obj[k], depth - 1)}`);
    return `{${pairs.join(",")}}`;
  }
  throw new TypeError(`Unsupported JCS value type: ${typeof value}`);
}

export function canonicalizeJcs(value: unknown): string {
  return serializeJcs(value, 32);
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sealPrivacyReceipt(
  ledgerEntries: readonly PrivacyLedgerEntry[],
  generatedAtIso = new Date().toISOString()
): Promise<SignedPrivacyReceipt> {
  const preimage = { schemaVersion: 1 as const, generatedAtIso, zeroPiiConfirmed: true as const, ledgerEntries };
  const canonicalPreimageJson = canonicalizeJcs(preimage);
  const sha256Digest = await sha256Hex(canonicalPreimageJson);
  return { ...preimage, canonicalPreimageJson, sha256Digest };
}

function isValidIso(s: unknown): s is string {
  return typeof s === "string" && ISO_RE.test(s) && !Number.isNaN(Date.parse(s));
}

function isValidLedgerEntry(e: unknown): e is PrivacyLedgerEntry {
  if (!e || typeof e !== "object") return false;
  const x = e as Record<string, unknown>;
  if (Object.keys(x).length !== 7) return false;
  return (
    typeof x.seq === "number" && Number.isInteger(x.seq) && x.seq >= 1 &&
    isValidIso(x.timestampIso) &&
    typeof x.destinationOrigin === "string" && /^https?:\/\//i.test(x.destinationOrigin) &&
    typeof x.actionOrPeerName === "string" && x.actionOrPeerName.length > 0 &&
    typeof x.outboundPayload === "string" && x.outboundPayload.length <= 140 &&
    Array.isArray(x.withheldSlyDataFields) && x.withheldSlyDataFields.every((f) => typeof f === "string") &&
    typeof x.consentDecision === "string" && VALID_DECISIONS.has(x.consentDecision)
  );
}

export async function verifyPrivacyReceipt(receipt: unknown): Promise<boolean> {
  try {
    if (!receipt || typeof receipt !== "object") return false;
    const r = receipt as Record<string, unknown>;
    if (Object.keys(r).length !== 6) return false;
    if (r.schemaVersion !== 1 || r.zeroPiiConfirmed !== true) return false;
    if (!isValidIso(r.generatedAtIso)) return false;
    if (!Array.isArray(r.ledgerEntries) || !r.ledgerEntries.every(isValidLedgerEntry)) return false;
    if (typeof r.canonicalPreimageJson !== "string" || typeof r.sha256Digest !== "string" || !SHA256_RE.test(r.sha256Digest)) return false;
    const preimage = { schemaVersion: 1, generatedAtIso: r.generatedAtIso, zeroPiiConfirmed: true, ledgerEntries: r.ledgerEntries };
    const recomputedCanonical = canonicalizeJcs(preimage);
    if (recomputedCanonical !== r.canonicalPreimageJson) return false;
    const recomputedDigest = await sha256Hex(recomputedCanonical);
    let diff = 0;
    for (let i = 0; i < recomputedDigest.length; i += 1) diff |= recomputedDigest.charCodeAt(i) ^ r.sha256Digest.charCodeAt(i);
    return diff === 0;
  } catch {
    return false;
  }
}
