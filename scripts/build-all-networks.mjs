import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { assertNoLoopbackInText, resolveOriginConfig, rewriteOriginStrings } from "./origin-config.mjs";
import { syncAllRuntimes } from "./sync-runtime.mjs";

const APP_SPECS = [
  { app: "carebasket-web", network: "carebasket_desk", hasBridge: false, caps: { carebasket_concierge: 3900, assistance_navigator: 1800 } },
  { app: "civicrx-web", network: "civicrx_commons", hasBridge: true, caps: { civicrx_advisor: 2500 } },
  { app: "greenleaf-web", network: "greenleaf_pharmacy", hasBridge: true, caps: { greenleaf_pharmacist_desk: 2600 } },
];

export function parseHocon(text) {
  const stripped = text.replace(/^\s*(#|\/\/).*$/gm, "");
  return JSON.parse(stripped);
}

export function assertNoAgentCycles(agents) {
  const byName = new Map(agents.map((a) => [a.name, a]));
  const visiting = new Set(); const visited = new Set();
  const dfs = (name) => {
    if (visiting.has(name)) throw new Error(`Agent tool cycle detected at "${name}"`);
    if (visited.has(name)) return;
    visiting.add(name);
    for (const t of byName.get(name)?.tools ?? []) { if (byName.has(t)) dfs(t); }
    visiting.delete(name); visited.add(name);
  };
  for (const a of agents) dfs(a.name);
}

export function buildAndCheckAllNetworks(rootDir = process.cwd(), checkOnly = false, opts = {}) {
  const origins = resolveOriginConfig(opts.env ?? process.env, { requireHttps: opts.requireHttps });
  const results = [];
  for (const spec of APP_SPECS) {
    const appDir = path.join(rootDir, "apps", spec.app);
    const pubDir = path.join(appDir, "public");
    const rawManifest = rewriteOriginStrings(fs.readFileSync(path.join(pubDir, "agent-manifest.json"), "utf8"), origins);
    const rawLinks = rewriteOriginStrings(fs.readFileSync(path.join(pubDir, "links.json"), "utf8"), origins);
    const rawHocon = rewriteOriginStrings(fs.readFileSync(path.join(pubDir, `${spec.network}.hocon`), "utf8"), origins);
    if (origins.requireHttps) {
      assertNoLoopbackInText(rawManifest, `${spec.app}/agent-manifest.json`);
      assertNoLoopbackInText(rawLinks, `${spec.app}/links.json`);
      assertNoLoopbackInText(rawHocon, `${spec.app}/${spec.network}.hocon`);
    }
    const manifest = JSON.parse(rawManifest);
    const links = JSON.parse(rawLinks);
    const hocon = parseHocon(rawHocon);

    if (manifest.publisher_funded !== true) throw new Error(`${spec.app}: publisher_funded must be true`);
    if (manifest.mock !== false) throw new Error(`${spec.app}: mock must be false`);
    if (!Array.isArray(manifest.allow_sly_data) || manifest.allow_sly_data.length !== 0) throw new Error(`${spec.app}: allow_sly_data must be []`);
    if (links.version !== 1) throw new Error(`${spec.app}: links.json version must be 1`);

    const agents = hocon.tools ?? [];
    assertNoAgentCycles(agents);
    const manifestQueries = JSON.stringify(manifest.sample_queries ?? []);
    const hoconQueries = JSON.stringify(hocon.sample_queries ?? []);
    if (manifestQueries !== hoconQueries) throw new Error(`${spec.app}: sample_queries mismatch between manifest and .hocon`);

    const toolSchemaBudget = (manifest.actions?.agentTools?.length ?? 0) * 800;
    for (const ag of agents) {
      const len = String(ag.instructions ?? "").length;
      const cap = spec.caps[ag.name] ?? 5000;
      if (len > cap || len >= 5000) throw new Error(`${spec.app}/${ag.name}: instructions ${len} > cap ${cap}`);
      const callBudget = len + 2000 + toolSchemaBudget;
      if (callBudget >= 16000) throw new Error(`${spec.app}/${ag.name}: CALL_BUDGET ${callBudget} >= 16000`);
    }

    const distDir = path.join(appDir, "dist");
    if (!checkOnly && fs.existsSync(distDir)) {
      fs.writeFileSync(path.join(distDir, "agent-manifest.json"), rawManifest);
      fs.writeFileSync(path.join(distDir, "links.json"), rawLinks);
      fs.writeFileSync(path.join(distDir, `${spec.network}.hocon`), rawHocon);
      fs.writeFileSync(path.join(distDir, `${spec.network}.network.json`), JSON.stringify(hocon, null, 2));
      fs.writeFileSync(path.join(distDir, "agent-mcp.json"), JSON.stringify({ protocolVersion: "2025-03-26", network: spec.network, tools: manifest.mcp_tools ?? [] }, null, 2));
      const wkDir = path.join(distDir, ".well-known");
      fs.mkdirSync(wkDir, { recursive: true });
      fs.writeFileSync(path.join(wkDir, "nsdeploy.json"), JSON.stringify({ schemaVersion: 1, profile: "worldwide-agentic-web-mvp-0.3", network: spec.network, manifest: "/agent-manifest.json" }, null, 2));
    }
    if (!checkOnly && !fs.existsSync(distDir)) throw new Error(`${spec.app}: dist/ missing; run npm run build before build:networks`);
    if (fs.existsSync(distDir)) {
      const bridgeFile = path.join(distDir, "bridge", "bridge-actions.js");
      if (spec.hasBridge) {
        if (!checkOnly && !fs.existsSync(bridgeFile)) throw new Error(`${spec.app}: missing dist/bridge/bridge-actions.js`);
        if (fs.existsSync(bridgeFile)) {
          const gz = gzipSync(fs.readFileSync(bridgeFile)).byteLength;
          if (gz > 15_360) throw new Error(`${spec.app}: bridge-actions.js gzip ${gz} > 15360 bytes`);
        }
      }
      const assetsDir = path.join(distDir, "assets");
      const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
      const mainJs = assetFiles.find((f) => f.startsWith("main-") && f.endsWith(".js"));
      const mainCss = assetFiles.find((f) => f.startsWith("main-") && f.endsWith(".css"));
      if (!checkOnly && !mainJs) throw new Error(`${spec.app}: missing dist/assets/main-*.js`);
      if (mainJs) {
        const jsGz = gzipSync(fs.readFileSync(path.join(assetsDir, mainJs))).byteLength;
        const cssGz = mainCss ? gzipSync(fs.readFileSync(path.join(assetsDir, mainCss))).byteLength : 0;
        if (jsGz + cssGz > 225_280) throw new Error(`${spec.app}: main JS+CSS gzip ${jsGz + cssGz} > 225280 bytes`);
      }
    }
    results.push({ app: spec.app, network: spec.network, agents: agents.length });
  }
  if (!checkOnly) syncAllRuntimes(rootDir);
  return results;
}

if (process.argv[1]?.endsWith("build-all-networks.mjs")) {
  const checkOnly = process.argv.includes("--check");
  const requireHttps = process.argv.includes("--require-https") ? true : undefined;
  const out = buildAndCheckAllNetworks(process.cwd(), checkOnly, { requireHttps });
  process.stdout.write(`${checkOnly ? "Checked" : "Built"} ${out.length} agent networks cleanly\n`);
}
