import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findMissingFullStackKeys, loadLocalEnv } from "./load-local-env.mjs";
import { syncAllRuntimes } from "./sync-runtime.mjs";

const BACKEND_SECRET_KEYS = new Set([
  "MONGODB_URI", "MONGODB_ADMIN_URI", "MONGODB_DB", "OTARI_API_KEY", "BACKUP_LLM_API_KEY",
  "OPENAI_API_KEY", "OPENROUTER_API_KEY", "DEMO_PHARMACIST_TOKEN",
  "EDGE_PROXY_SECRET", "IP_HASH_PEPPER", "LLM_PRIMARY_BASE_URL",
  "LLM_BACKUP_BASE_URL", "LLM_PRIMARY_MODEL", "LLM_BACKUP_MODEL",
]);

export function buildChildEnv(script, fullEnv) {
  if (script === "dev:api") return { ...fullEnv };
  const scoped = {};
  for (const [k, v] of Object.entries(fullEnv)) {
    if (!BACKEND_SECRET_KEYS.has(k)) scoped[k] = v;
  }
  return scoped;
}

export function resolveNpmSpawn(script, env = process.env, platform = process.platform, execPath = process.execPath) {
  if (env.npm_execpath && env.npm_execpath.endsWith(".js")) {
    return { command: execPath, args: [env.npm_execpath, "run", script], shell: false };
  }
  return platform === "win32"
    ? { command: "npm.cmd", args: ["run", script], shell: true }
    : { command: "npm", args: ["run", script], shell: false };
}

function main() {
  const withApi = process.argv.includes("--with-api");
  const env = loadLocalEnv(process.cwd(), process.env);
  if (withApi) {
    const missing = findMissingFullStackKeys(env);
    if (missing.length > 0) {
      process.stderr.write(`Missing required .env variables for dev:full: ${missing.join(", ")}\nCopy .env.example to .env and populate your MongoDB replica set URI and LLM keys.\n`);
      process.exit(1);
    }
  }
  syncAllRuntimes(process.cwd());
  const scripts = withApi
    ? ["dev:api", "dev:carebasket", "dev:civicrx", "dev:greenleaf"]
    : ["dev:carebasket", "dev:civicrx", "dev:greenleaf"];
  const children = scripts.map((script) => {
    const spec = resolveNpmSpawn(script, env);
    return spawn(spec.command, spec.args, { stdio: "inherit", env: buildChildEnv(script, env), shell: spec.shell });
  });
  const shutdown = () => {
    for (const child of children) { if (!child.killed) child.kill("SIGTERM"); }
    process.exit(0);
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
