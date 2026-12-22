import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { computeEntryFileName, createAgenticViteConfig, createDevEntryRewritePlugin, WORKSPACE_EXCLUDES } from "../vite-agentic-plugin.mjs";
import { syncAllRuntimes } from "../sync-runtime.mjs";

test("createAgenticViteConfig enforces strict entry signatures, unhashed entries, and serves staged dev cache safely", () => {
  const cfg = createAgenticViteConfig({
    rootDir: "/tmp/app", host: "localhost", port: 5173, reactPlugin: { name: "mock-react" },
    extraEntries: { "bridge/bridge-actions": "src/bridge/bridge-actions.ts" },
  });
  assert.equal(cfg.build.rollupOptions.preserveEntrySignatures, "strict");
  assert.deepEqual(cfg.optimizeDeps.exclude, WORKSPACE_EXCLUDES);
  assert.equal(computeEntryFileName({ name: "site" }), "[name].js");
  assert.equal(computeEntryFileName({ name: "bridge/bridge-actions" }), "[name].js");
  assert.equal(computeEntryFileName({ name: "main" }), "assets/[name]-[hash].js");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cb-vite-"));
  try {
    fs.mkdirSync(path.join(tmp, "runtime"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "runtime", "index.js"), "export const ok = 1;");
    const plugin = createDevEntryRewritePlugin({ "/bridge/bridge-actions.js": "/src/bridge/bridge-actions.ts" }, tmp);
    let mw = null;
    plugin.configureServer({ middlewares: { use: (fn) => { mw = fn; } } });
    let served = null; const headers = new Map();
    mw({ url: "/runtime/index.js" }, { setHeader: (k, v) => headers.set(k, v), end: (b) => { served = b.toString(); } }, () => {});
    assert.equal(served, "export const ok = 1;");
    assert.match(headers.get("Content-Type"), /javascript/);
    let nextCalled = false;
    mw({ url: "/runtime/../package.json" }, { setHeader() {}, end() { assert.fail("traversal served"); } }, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("syncAllRuntimes omits bridge/action-bridge.html on carebasket-web and requires SHA256 for external dir", () => {
  const prevDir = process.env.AGENTIFY_RUNTIME_DIR;
  const prevSha = process.env.AGENTIFY_RUNTIME_SHA256;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cb-sync-"));
  try {
    delete process.env.AGENTIFY_RUNTIME_DIR; delete process.env.AGENTIFY_RUNTIME_SHA256;
    syncAllRuntimes(tmp);
    assert.equal(fs.existsSync(path.join(tmp, ".agentic-dev-cache/carebasket-web/bridge/action-bridge.html")), false);
    assert.equal(fs.existsSync(path.join(tmp, ".agentic-dev-cache/civicrx-web/bridge/action-bridge.html")), true);
    process.env.AGENTIFY_RUNTIME_DIR = tmp;
    assert.throws(() => syncAllRuntimes(tmp), /AGENTIFY_RUNTIME_SHA256 is required/);
  } finally {
    if (prevDir === undefined) delete process.env.AGENTIFY_RUNTIME_DIR; else process.env.AGENTIFY_RUNTIME_DIR = prevDir;
    if (prevSha === undefined) delete process.env.AGENTIFY_RUNTIME_SHA256; else process.env.AGENTIFY_RUNTIME_SHA256 = prevSha;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
