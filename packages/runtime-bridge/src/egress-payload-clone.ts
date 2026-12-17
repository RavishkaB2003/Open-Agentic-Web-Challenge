const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype", "toJSON"]);

export type PlainCloneResult =
  | { ok: true; cloned: unknown; serialized: string }
  | { ok: false; reason: string };

function cloneNode(value: unknown, depth: number, seen: Set<object>): unknown {
  if (depth > 16) throw new Error("MAX_DEPTH_EXCEEDED");
  if (value === null || value === undefined || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("NON_FINITE_NUMBER");
    return value;
  }
  if (typeof value !== "object") throw new Error("UNSUPPORTED_VALUE_TYPE");
  if (seen.has(value)) throw new Error("CIRCULAR_REFERENCE");
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (Object.getPrototypeOf(value) !== Array.prototype) throw new Error("NON_PLAIN_ARRAY");
      const out: unknown[] = [];
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, i);
        if (desc && (desc.get || desc.set)) throw new Error("ACCESSOR_PROPERTY_FORBIDDEN");
        const v = desc ? cloneNode(desc.value, depth + 1, seen) : null;
        out.push(v === undefined ? null : v);
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw new Error("NON_PLAIN_OBJECT");
    const out: Record<string, unknown> = {};
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string" || FORBIDDEN_KEYS.has(key)) throw new Error("FORBIDDEN_KEY");
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || desc.get || desc.set) throw new Error("ACCESSOR_PROPERTY_FORBIDDEN");
      if (!desc.enumerable) continue;
      const clonedVal = cloneNode(desc.value, depth + 1, seen);
      if (clonedVal !== undefined) out[key] = clonedVal;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function clonePlainEgressValue(value: unknown): PlainCloneResult {
  try {
    const cloned = cloneNode(value, 0, new Set<object>());
    const serialized = typeof cloned === "string" ? cloned : JSON.stringify(cloned ?? "");
    return { ok: true, cloned, serialized };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "UNSERIALIZABLE_PAYLOAD" };
  }
}

export function validateHttpOrigin(origin: string): string {
  const parsed = new URL(origin);
  if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username || parsed.password || parsed.origin !== origin) {
    throw new Error("INVALID_HTTP_ORIGIN");
  }
  return parsed.origin;
}

export function decodeSafeUrlPart(raw: string): string | null {
  try {
    let cur = raw;
    for (let i = 0; i < 2; i += 1) {
      const next = decodeURIComponent(cur);
      if (next === cur) break;
      cur = next;
    }
    return cur;
  } catch {
    return null;
  }
}
