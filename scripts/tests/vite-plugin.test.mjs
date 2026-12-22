import assert from "node:assert/strict";
import test from "node:test";
import { computeEntryFileName, createAgenticViteConfig, WORKSPACE_EXCLUDES } from "../vite-agentic-plugin.mjs";

test("createAgenticViteConfig enforces strict entry signatures, unhashed agent entries, and dev URL rewrites", () => {
  const cfg = createAgenticViteConfig({
    rootDir: "/tmp/app",
    host: "localhost",
    port: 5173,
    reactPlugin: { name: "mock-react" },
    extraEntries: { "bridge/bridge-actions": "src/bridge/bridge-actions.ts" },
  });
  assert.equal(cfg.build.rollupOptions.preserveEntrySignatures, "strict");
  assert.deepEqual(cfg.optimizeDeps.exclude, WORKSPACE_EXCLUDES);
  assert.equal(computeEntryFileName({ name: "site" }), "[name].js");
  assert.equal(computeEntryFileName({ name: "site-actions" }), "[name].js");
  assert.equal(computeEntryFileName({ name: "bridge/bridge-actions" }), "[name].js");
  assert.equal(computeEntryFileName({ name: "main" }), "assets/[name]-[hash].js");

  const rewritePlugin = cfg.plugins[1];
  let middleware = null;
  rewritePlugin.configureServer({ middlewares: { use: (fn) => { middleware = fn; } } });
  const headers = new Map();
  const req = { url: "/bridge/bridge-actions.js?v=1" };
  middleware(req, { setHeader: (k, v) => headers.set(k, v) }, () => {});
  assert.equal(req.url, "/src/bridge/bridge-actions.ts");
  assert.equal(headers.get("Cross-Origin-Opener-Policy"), "unsafe-none");
  assert.equal(headers.get("Cross-Origin-Resource-Policy"), "cross-origin");
});
