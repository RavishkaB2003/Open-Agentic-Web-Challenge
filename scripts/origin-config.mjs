export const DEV_ORIGINS = {
  carebasket: "http://localhost:5173",
  civicrx: "http://127.0.0.1:5174",
  greenleaf: "http://[::1]:5175",
  rxguard: "https://ihnpop.github.io",
};

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1", "0.0.0.0"]);

function validateOrigin(name, raw, requireHttps) {
  let u;
  try { u = new URL(raw); } catch { throw new Error(`Invalid origin URL for ${name}: "${raw}"`); }
  if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) {
    throw new Error(`Origin ${name} must be clean http(s) without credentials`);
  }
  if (requireHttps && (u.protocol !== "https:" || LOOPBACK_HOSTS.has(u.hostname.toLowerCase()))) {
    throw new Error(`Production origin ${name} must be a non-loopback https:// origin (got "${u.origin}")`);
  }
  return u.origin;
}

export function resolveOriginConfig(env = process.env, opts = {}) {
  const requireHttps = opts.requireHttps ?? (env.REQUIRE_HTTPS_ORIGINS === "true" || env.NODE_ENV === "production");
  const rawCb = (env.CAREBASKET_ORIGIN || env.VITE_CAREBASKET_ORIGIN || DEV_ORIGINS.carebasket).trim();
  const rawCx = (env.CIVICRX_ORIGIN || env.VITE_CIVICRX_ORIGIN || DEV_ORIGINS.civicrx).trim();
  const rawGl = (env.GREENLEAF_ORIGIN || env.VITE_GREENLEAF_URL || DEV_ORIGINS.greenleaf).trim();
  const rawRx = (env.RXGUARD_ORIGIN || DEV_ORIGINS.rxguard).trim();
  return {
    requireHttps,
    carebasket: validateOrigin("CAREBASKET_ORIGIN", rawCb, requireHttps),
    civicrx: validateOrigin("CIVICRX_ORIGIN", rawCx, requireHttps),
    greenleaf: validateOrigin("GREENLEAF_ORIGIN", rawGl, requireHttps),
    rxguard: validateOrigin("RXGUARD_ORIGIN", rawRx, requireHttps),
  };
}

export function rewriteOriginStrings(text, origins) {
  return text
    .replaceAll(DEV_ORIGINS.carebasket, origins.carebasket)
    .replaceAll(DEV_ORIGINS.civicrx, origins.civicrx)
    .replaceAll(DEV_ORIGINS.greenleaf, origins.greenleaf)
    .replaceAll(DEV_ORIGINS.rxguard, origins.rxguard);
}

export function assertNoLoopbackInText(text, label) {
  if (/http:\/\/|localhost|127\.0\.0\.1|\[::1\]/i.test(text)) {
    throw new Error(`${label}: non-HTTPS or loopback origin detected in production artifact`);
  }
}
