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

function serializeJcs(value: unknown, depth: number): string {
  if (depth < 0) throw new RangeError("JCS canonicalization exceeded maximum depth");
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError("JCS does not permit NaN or Infinity");
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    const items = value.map((v) => (v === undefined || typeof v === "function" || typeof v === "symbol" ? "null" : serializeJcs(v, depth - 1)));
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

export async function verifyPrivacyReceipt(receipt: SignedPrivacyReceipt): Promise<boolean> {
  const preimage = {
    schemaVersion: receipt.schemaVersion,
    generatedAtIso: receipt.generatedAtIso,
    zeroPiiConfirmed: receipt.zeroPiiConfirmed,
    ledgerEntries: receipt.ledgerEntries,
  };
  const recomputedCanonical = canonicalizeJcs(preimage);
  if (recomputedCanonical !== receipt.canonicalPreimageJson) return false;
  const recomputedDigest = await sha256Hex(recomputedCanonical);
  if (recomputedDigest.length !== receipt.sha256Digest.length) return false;
  let diff = 0;
  for (let i = 0; i < recomputedDigest.length; i += 1) {
    diff |= recomputedDigest.charCodeAt(i) ^ receipt.sha256Digest.charCodeAt(i);
  }
  return diff === 0;
}
