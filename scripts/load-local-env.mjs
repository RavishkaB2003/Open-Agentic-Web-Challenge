import fs from "node:fs";
import path from "node:path";

export const FULL_STACK_REQUIRED_KEYS = [
  "MONGODB_URI",
  "IP_HASH_PEPPER",
  "EDGE_PROXY_SECRET",
  "DEMO_PHARMACIST_TOKEN",
  "OTARI_API_KEY",
  "BACKUP_LLM_API_KEY",
];

export function parseDotEnv(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) out[key] = val;
  }
  return out;
}

export function loadLocalEnv(rootDir = process.cwd(), baseEnv = process.env) {
  const envPath = path.join(rootDir, ".env");
  const fileVars = fs.existsSync(envPath) ? parseDotEnv(fs.readFileSync(envPath, "utf8")) : {};
  const merged = { ...fileVars, ...baseEnv };
  const apiPort = (merged.PORT || "8787").trim();
  if (!merged.VITE_API_BASE_URL) merged.VITE_API_BASE_URL = `http://127.0.0.1:${apiPort}`;
  if (!merged.VITE_GREENLEAF_URL) merged.VITE_GREENLEAF_URL = merged.GREENLEAF_ORIGIN || "http://[::1]:5175";
  if (!merged.VITE_CAREBASKET_ORIGIN && merged.CAREBASKET_ORIGIN) merged.VITE_CAREBASKET_ORIGIN = merged.CAREBASKET_ORIGIN;
  return merged;
}

export function findMissingFullStackKeys(env) {
  return FULL_STACK_REQUIRED_KEYS.filter((k) => !env[k] || !String(env[k]).trim());
}
