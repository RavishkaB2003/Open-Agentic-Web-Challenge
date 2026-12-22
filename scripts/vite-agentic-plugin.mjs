import path from "node:path";

export const WORKSPACE_EXCLUDES = [
  "@carebasket/contracts", "@carebasket/privacy-firewall", "@carebasket/runtime-bridge", "@carebasket/ui-kit",
];
export const UNHASHED_ENTRIES = new Set(["site", "site-actions", "bridge/bridge-actions", "bridge/write-window"]);
export const computeEntryFileName = (chunkInfo) => (UNHASHED_ENTRIES.has(chunkInfo.name) ? "[name].js" : "assets/[name]-[hash].js");

export function createDevEntryRewritePlugin(entryMap) {
  const rewrites = new Map(Object.entries(entryMap));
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
  return {
    plugins: [reactPlugin, createDevEntryRewritePlugin(devMap)],
    optimizeDeps: { exclude: [...WORKSPACE_EXCLUDES] },
    build: { outDir: "dist", emptyOutDir: true, rollupOptions: { preserveEntrySignatures: "strict", input, output: { entryFileNames: computeEntryFileName } } },
    server: { host, port, strictPort: true },
  };
}
