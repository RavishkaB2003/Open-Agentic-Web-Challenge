import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const RUNTIME_INDEX_JS = `export async function boot(opts) {
  const originUrl = opts?.originUrl ?? (typeof window !== "undefined" ? window.location.origin : "http://localhost:5173");
  let actionConfirmCb = null;
  let windowPromptCb = null;
  const handle = {
    async requestConsent(req) { return { allowed: true, alwaysAllowed: false, request: req }; },
    onActionConfirm(cb) { actionConfirmCb = cb; return () => { if (actionConfirmCb === cb) actionConfirmCb = null; }; },
    setActionWindowPrompt(cb) { windowPromptCb = cb; return () => { if (windowPromptCb === cb) windowPromptCb = null; }; },
    async submitTurn(promptText) { return { text: String(promptText ?? ""), cruse: null, agentName: opts?.frontAgentName }; },
    destroy() { actionConfirmCb = null; windowPromptCb = null; },
  };
  if (typeof window !== "undefined") window.__nsweb = { originUrl, version: "worldwide-agentic-web-mvp-0.3", handle };
  return handle;
}
`;

const SANDBOX_WORKER_JS = `self.onmessage = (ev) => { self.postMessage({ ok: true, received: typeof ev.data }); };\n`;
const ACTION_BRIDGE_HTML = `<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>CareBasket Agent Action Bridge</title></head>
  <body><script type="module" src="/bridge/bridge-actions.js"></script></body>
</html>
`;

const DEFAULT_RUNTIME_FILES = {
  "runtime/index.js": RUNTIME_INDEX_JS,
  "runtime/sandbox-worker.js": SANDBOX_WORKER_JS,
  "bridge/action-bridge.html": ACTION_BRIDGE_HTML,
};

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function loadRuntimePayload() {
  const extDir = process.env.AGENTIFY_RUNTIME_DIR?.trim();
  const expectedSha = process.env.AGENTIFY_RUNTIME_SHA256?.trim();
  if (!extDir) return Object.fromEntries(Object.entries(DEFAULT_RUNTIME_FILES).map(([k, v]) => [k, Buffer.from(v, "utf8")]));
  if (!expectedSha) throw new Error("AGENTIFY_RUNTIME_SHA256 is required when AGENTIFY_RUNTIME_DIR is set");
  const out = {};
  const combined = createHash("sha256");
  for (const rel of Object.keys(DEFAULT_RUNTIME_FILES)) {
    const abs = path.resolve(extDir, rel);
    const data = fs.readFileSync(abs);
    out[rel] = data;
    combined.update(`${rel}:${sha256(data)}\n`);
  }
  const actual = combined.digest("hex");
  if (actual !== expectedSha) throw new Error(`AGENTIFY_RUNTIME_SHA256 mismatch: expected ${expectedSha}, got ${actual}`);
  return out;
}

const BRIDGE_APPS = new Set(["civicrx-web", "greenleaf-web"]);

export function syncAllRuntimes(rootDir = process.cwd()) {
  const payload = loadRuntimePayload();
  const apps = ["carebasket-web", "civicrx-web", "greenleaf-web"];
  const manifest = { syncedAt: new Date().toISOString(), files: {} };
  for (const [rel, buf] of Object.entries(payload)) manifest.files[rel] = sha256(buf);
  const cacheRoot = path.join(rootDir, ".agentic-dev-cache");
  fs.mkdirSync(cacheRoot, { recursive: true });
  for (const app of apps) {
    const targets = [path.join(cacheRoot, app)];
    const distDir = path.join(rootDir, "apps", app, "dist");
    if (fs.existsSync(distDir)) targets.push(distDir);
    for (const target of targets) {
      for (const [rel, buf] of Object.entries(payload)) {
        const dest = path.join(target, rel);
        if (rel === "bridge/action-bridge.html" && !BRIDGE_APPS.has(app)) {
          if (fs.existsSync(dest)) fs.rmSync(dest, { force: true });
          continue;
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
      }
    }
  }
  fs.writeFileSync(path.join(cacheRoot, "runtime-manifest.json"), JSON.stringify(manifest, null, 2));
  return manifest;
}

if (process.argv[1]?.endsWith("sync-runtime.mjs")) {
  const m = syncAllRuntimes(process.cwd());
  process.stdout.write(`Synced runtime files (${Object.keys(m.files).length} entries)\n`);
}
