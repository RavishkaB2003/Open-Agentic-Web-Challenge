const DEFAULT_DEV_CALLER_ORIGINS = ["http://localhost:5173"] as const;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1", "0.0.0.0"]);

export function parseOriginList(raw: string | undefined, opts: { requireHttps?: boolean } = {}): string[] {
  if (!raw || !raw.trim()) return [];
  const origins: string[] = [];
  for (const part of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    if (part === "*") throw new Error("WILDCARD_CALLER_ORIGIN_FORBIDDEN");
    const u = new URL(part);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) {
      throw new Error(`INVALID_CALLER_ORIGIN:${part}`);
    }
    if (opts.requireHttps && (u.protocol !== "https:" || LOOPBACK_HOSTS.has(u.hostname.toLowerCase()))) {
      throw new Error(`NON_HTTPS_CALLER_ORIGIN:${part}`);
    }
    if (!origins.includes(u.origin)) origins.push(u.origin);
  }
  return origins;
}

export function resolveAllowedWriteCallerOrigins(
  rawEnv?: string,
  opts: { requireHttps?: boolean } = {},
): readonly string[] {
  const envVal = rawEnv !== undefined
    ? rawEnv
    : (typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_CAREBASKET_ORIGIN === "string"
        ? import.meta.env.VITE_CAREBASKET_ORIGIN : "");
  const requireHttps = opts.requireHttps ?? (typeof import.meta !== "undefined" && import.meta.env?.VITE_REQUIRE_HTTPS === "true");
  const parsed = parseOriginList(envVal, { requireHttps });
  if (parsed.length > 0) return Object.freeze(parsed);
  if (requireHttps) throw new Error("VITE_CAREBASKET_ORIGIN_REQUIRED_FOR_HTTPS");
  return DEFAULT_DEV_CALLER_ORIGINS;
}

export const ALLOWED_WRITE_CALLER_ORIGINS: readonly string[] = resolveAllowedWriteCallerOrigins();
