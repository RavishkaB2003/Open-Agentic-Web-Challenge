import fs from "node:fs";
import path from "node:path";

export function parseCloudflareHeaders(text) {
  const blocks = new Map();
  let current = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (!rawLine.startsWith(" ") && !rawLine.startsWith("\t") && !line.includes(":")) {
      current = line;
      if (!blocks.has(current)) blocks.set(current, {});
    } else if (current) {
      const idx = line.indexOf(":");
      if (idx > 0) blocks.get(current)[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
    }
  }
  return blocks;
}

function vercelHeaderMap(vercelJson) {
  const blocks = new Map();
  for (const rule of vercelJson.headers ?? []) {
    const map = {};
    for (const h of rule.headers ?? []) map[h.key.toLowerCase()] = h.value;
    blocks.set(rule.source, map);
  }
  return blocks;
}

function assertHeaderSet(label, blocks, keys) {
  const errors = [];
  const check = (cond, msg) => { if (!cond) errors.push(`${label}: ${msg}`); };
  for (const [src, hdrs] of blocks.entries()) {
    for (const [k, v] of Object.entries(hdrs)) {
      check(!v.includes("http://[::1]:*"), `invalid CSP3 literal http://[::1]:* in ${src}`);
      if (src === "/*" || src === "/(.*)") {
        const forbidden = ["x-frame-options", "cross-origin-opener-policy", "cross-origin-resource-policy", "content-security-policy"];
        check(!forbidden.includes(k) && !v.includes("frame-ancestors"), `wildcard ${src} must not set COOP/CORP/CSP/XFO`);
      }
    }
  }
  const wildcard = blocks.get(keys.wildcard) ?? {};
  check(wildcard["strict-transport-security"] === "max-age=31536000; includeSubDomains", "wildcard HSTS (SEC-011) required");
  check(wildcard["x-content-type-options"] === "nosniff", "wildcard X-Content-Type-Options (SEC-011) required");
  check(wildcard["referrer-policy"] === "no-referrer", "wildcard Referrer-Policy (SEC-011) required");
  check(wildcard["permissions-policy"] === "camera=(), microphone=(), geolocation=(), payment=()", "wildcard Permissions-Policy (SEC-011) required");

  const main = blocks.get(keys.main) ?? {};
  check(main["cross-origin-opener-policy"] === "same-origin-allow-popups", "main COOP must be same-origin-allow-popups");
  check(main["cross-origin-resource-policy"] === "same-origin", "main CORP must be same-origin");
  check(!main["x-frame-options"], "main must omit X-Frame-Options");
  check((main["content-security-policy"] ?? "").includes("frame-ancestors 'none'"), "main CSP must include frame-ancestors 'none'");
  check((main["content-security-policy"] ?? "").includes("require-trusted-types-for 'script'"), "main CSP must require trusted-types");

  const bridge = blocks.get(keys.bridge) ?? {};
  check(bridge["cross-origin-opener-policy"] === "unsafe-none", "bridge COOP must be unsafe-none");
  check(bridge["cross-origin-resource-policy"] === "cross-origin", "bridge CORP must be cross-origin");
  check(!bridge["x-frame-options"], "bridge must omit X-Frame-Options");
  check(Boolean(bridge["content-security-policy"]) && !bridge["content-security-policy"].includes("frame-ancestors"), "bridge CSP must omit frame-ancestors");

  const worker = blocks.get("/runtime/sandbox-worker.js") ?? {};
  check(worker["cross-origin-resource-policy"] === "cross-origin", "worker CORP must be cross-origin");
  check(worker["content-security-policy"] === "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'", "worker CSP exact match required");
  for (const pubKey of keys.publicArtifacts) {
    const pub = blocks.get(pubKey) ?? {};
    check(pub["access-control-allow-origin"] === "*", `${pubKey} ACAO must be *`);
    check(pub["cross-origin-resource-policy"] === "cross-origin", `${pubKey} CORP must be cross-origin`);
  }
  return errors;
}
export function verifyAppHeaders(appDir, appName) {
  const vercelJson = JSON.parse(fs.readFileSync(path.join(appDir, "vercel.json"), "utf8"));
  const cfText = fs.readFileSync(path.join(appDir, "public", "_headers"), "utf8");
  const errors = [
    ...assertHeaderSet(`${appName}/vercel.json`, vercelHeaderMap(vercelJson), {
      wildcard: "/(.*)", main: "/", bridge: "/bridge/:path*",
      publicArtifacts: ["/agent-manifest.json", "/links.json", "/agent-mcp.json", "/.well-known/:path*", "/:network.network.json"],
    }),
    ...assertHeaderSet(`${appName}/_headers`, parseCloudflareHeaders(cfText), {
      wildcard: "/*", main: "/", bridge: "/bridge/*",
      publicArtifacts: ["/agent-manifest.json", "/links.json", "/agent-mcp.json", "/.well-known/*", "/*.network.json"],
    }),
  ];
  const rewrites = vercelJson.rewrites ?? [];
  const spa = rewrites.find((r) => r.destination === "/index.html");
  if (spa && !String(spa.source).includes("agent-manifest")) errors.push(`${appName}/vercel.json: SPA rewrite must exclude agent/machine paths for non-SPA 404`);
  if (appName === "civicrx-web" && !rewrites.some((r) => r.source === "/mcp" && r.destination === "/api/mcp-proxy")) {
    errors.push("civicrx-web/vercel.json: missing /mcp -> /api/mcp-proxy rewrite");
  }
  return errors;
}

export function verifyAllAppHeaders(rootDir = process.cwd()) {
  const allErrors = [];
  for (const app of ["carebasket-web", "civicrx-web", "greenleaf-web"]) {
    allErrors.push(...verifyAppHeaders(path.join(rootDir, "apps", app), app));
  }
  if (allErrors.length > 0) throw new Error(`Header verification failed:\n- ${allErrors.join("\n- ")}`);
  return true;
}

if (process.argv[1]?.endsWith("verify-headers.mjs")) {
  verifyAllAppHeaders(process.cwd());
  process.stdout.write("All 3 origins passed Security Header Matrix verification (ISO-12)\n");
}
