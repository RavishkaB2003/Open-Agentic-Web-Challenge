import fs from "node:fs";
import path from "node:path";

export const WORKSPACE_EXCLUDES = [
  "@carebasket/contracts", "@carebasket/privacy-firewall", "@carebasket/runtime-bridge", "@carebasket/ui-kit",
];
export const UNHASHED_ENTRIES = new Set(["site", "site-actions", "bridge/bridge-actions", "bridge/write-window"]);
export const computeEntryFileName = (chunkInfo) => (UNHASHED_ENTRIES.has(chunkInfo.name) ? "[name].js" : "assets/[name]-[hash].js");

export function createDevEntryRewritePlugin(entryMap, cacheDir = null) {
  const rewrites = new Map(Object.entries(entryMap));
  const resolvedCache = cacheDir ? path.resolve(cacheDir) : null;
  return {
    name: "carebasket-dev-entry-rewrite",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanPath = (req.url ?? "/").split("?")[0];
        if (cleanPath.startsWith("/bridge/")) {
          res.setHeader("Cross-Origin-Opener-Policy", "unsafe-none");
          res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        } else if (cleanPath === "/" || cleanPath === "/index.html") {
          res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
          res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        } else if (cleanPath === "/runtime/sandbox-worker.js") {
          res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
          res.setHeader("Content-Security-Policy", "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'");
        } else if (/^\/(agent-manifest\.json|links\.json|agent-mcp\.json|\.well-known\/|[^/]+\.network\.json)/.test(cleanPath)) {
          res.setHeader("Access-Control-Allow-Origin", "*");
          res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        }
        if (resolvedCache && (cleanPath.startsWith("/runtime/") || cleanPath === "/bridge/action-bridge.html")) {
          const candidate = path.resolve(resolvedCache, cleanPath.slice(1));
          const inside = candidate.startsWith(resolvedCache + path.sep);
          if (inside && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            res.setHeader("Content-Type", candidate.endsWith(".html") ? "text/html; charset=utf-8" : "application/javascript; charset=utf-8");
            res.end(fs.readFileSync(candidate));
            return;
          }
        }
        const target = rewrites.get(cleanPath);
        if (target) req.url = target;
        next();
      });
    },
  };
}

export function createAgenticViteConfig({ rootDir, host, port, reactPlugin, extraEntries = {} }) {
  const input = { main: path.resolve(rootDir, "index.html"), site: path.resolve(rootDir, "src/agent/site.ts"), "site-actions": path.resolve(rootDir, "src/agent/site-actions.ts") };
  const devMap = { "/site.js": "/src/agent/site.ts", "/site-actions.js": "/src/agent/site-actions.ts" };
  for (const [entryName, relSrc] of Object.entries(extraEntries)) {
    input[entryName] = path.resolve(rootDir, relSrc);
    devMap[`/${entryName}.js`] = `/${relSrc.replace(/^\/+/, "")}`;
  }
  const cacheDir = path.resolve(rootDir, "..", "..", ".agentic-dev-cache", path.basename(rootDir));
  const define = {};
  const cbOrigin = process.env.VITE_CAREBASKET_ORIGIN || process.env.CAREBASKET_ORIGIN;
  const glOrigin = process.env.VITE_GREENLEAF_URL || process.env.GREENLEAF_ORIGIN;
  const reqHttps = process.env.VITE_REQUIRE_HTTPS || process.env.REQUIRE_HTTPS_ORIGINS;
  if (cbOrigin) define["import.meta.env.VITE_CAREBASKET_ORIGIN"] = JSON.stringify(cbOrigin);
  if (glOrigin) define["import.meta.env.VITE_GREENLEAF_URL"] = JSON.stringify(glOrigin);
  if (reqHttps) define["import.meta.env.VITE_REQUIRE_HTTPS"] = JSON.stringify(reqHttps);
  return {
    define: Object.keys(define).length ? define : undefined,
    plugins: [reactPlugin, createDevEntryRewritePlugin(devMap, cacheDir)],
    optimizeDeps: { exclude: [...WORKSPACE_EXCLUDES] },
    build: { outDir: "dist", emptyOutDir: true, rollupOptions: { preserveEntrySignatures: "strict", input, output: { entryFileNames: computeEntryFileName } } },
    server: { host, port, strictPort: true },
  };
}
