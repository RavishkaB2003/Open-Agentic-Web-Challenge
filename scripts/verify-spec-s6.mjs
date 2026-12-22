import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoAgentCycles, buildAndCheckAllNetworks, parseHocon } from "./build-all-networks.mjs";
import { verifyAllAppHeaders } from "./verify-headers.mjs";
import { CAREBASKET_ACTION_NAMES } from "../apps/carebasket-web/src/agent/site-actions.ts";
import { CIVICRX_ACTION_NAMES } from "../apps/civicrx-web/src/agent/site-actions.ts";
import { GREENLEAF_SITE_ACTION_NAMES } from "../apps/greenleaf-web/src/agent/site-actions.ts";
import { GREENLEAF_BRIDGE_ACTIONS } from "../apps/greenleaf-web/src/bridge/bridge-actions.ts";
import { WriteWindow } from "../apps/greenleaf-web/src/bridge/write-window.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORIGINS = [
  { app: "carebasket-web", network: "carebasket_desk", siteActions: CAREBASKET_ACTION_NAMES },
  { app: "civicrx-web", network: "civicrx_commons", siteActions: CIVICRX_ACTION_NAMES },
  { app: "greenleaf-web", network: "greenleaf_pharmacy", siteActions: GREENLEAF_SITE_ACTION_NAMES },
];
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));

test("Spec §6 Check 1: manifests, links, HOCON, and #agent-app mounts are valid across all 3 origins", () => {
  for (const o of ORIGINS) {
    const manifest = readJson(`apps/${o.app}/public/agent-manifest.json`);
    const links = readJson(`apps/${o.app}/public/links.json`);
    const hoconText = fs.readFileSync(path.join(ROOT, `apps/${o.app}/public/${o.network}.hocon`), "utf8");
    const html = fs.readFileSync(path.join(ROOT, `apps/${o.app}/index.html`), "utf8");
    assert.equal(manifest.schema_version, "0.3");
    assert.equal(manifest.profile, "worldwide-agentic-web-mvp-0.3");
    assert.equal(manifest.name, o.network);
    assert.equal(links.version, 1);
    assert.ok(Array.isArray(parseHocon(hoconText).tools));
    assert.match(html, /id="agent-app"/);
  }
  const glHocon = fs.readFileSync(path.join(ROOT, "apps/greenleaf-web/public/greenleaf_pharmacy.hocon"), "utf8");
  assert.doesNotMatch(glHocon, /reserve_pickup_basket/);
});

test("Spec §6 Check 2: network graph build-check and prompt/call character budgets pass", () => {
  const checked = buildAndCheckAllNetworks(ROOT, true);
  assert.equal(checked.length, 3);
});

test("Spec §6 Check 3: manifest actions.agentTools exactly match implemented site + bridge actions", () => {
  for (const o of ORIGINS) {
    const manifest = readJson(`apps/${o.app}/public/agent-manifest.json`);
    const expected = new Set([...o.siteActions, ...(manifest.actions?.bridgeOnlyTools ?? [])]);
    assert.deepEqual(new Set(manifest.actions.agentTools), expected, `Action mismatch in ${o.app}`);
  }
});

test("Spec §6 Check 4: COOP/CORP/W3C CSP3 security header matrix passes across all 3 origins (ISO-12)", () => {
  assert.equal(verifyAllAppHeaders(ROOT), true);
});

test("Spec §6 Check 5: zero-key publisher_funded mode, mock=false, and zero embedded secrets", () => {
  for (const o of ORIGINS) {
    const manifest = readJson(`apps/${o.app}/public/agent-manifest.json`);
    assert.equal(manifest.mock, false);
    assert.equal(manifest.publisher_funded, true);
    assert.equal(manifest.llm_router?.base_url, "/api/llm/v1");
    const raw = fs.readFileSync(path.join(ROOT, `apps/${o.app}/public/${o.network}.hocon`), "utf8");
    assert.doesNotMatch(raw, /sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}/);
  }
});

test("Spec §6 Check 6: allow_sly_data is [] on all origins and WriteWindowView has zero innerHTML", () => {
  for (const o of ORIGINS) {
    const manifest = readJson(`apps/${o.app}/public/agent-manifest.json`);
    assert.deepEqual(manifest.allow_sly_data, []);
  }
  const viewSrc = fs.readFileSync(path.join(ROOT, "apps/greenleaf-web/src/bridge/write-window-view.ts"), "utf8");
  assert.doesNotMatch(viewSrc, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

test("Spec §6 Check 7: cycle detector rejects cyclic graphs and WriteWindow denies untrusted/framed callers", async () => {
  assert.throws(() => assertNoAgentCycles([{ name: "a", tools: ["b"] }, { name: "b", tools: ["a"] }]), /cycle/i);
  assert.equal(GREENLEAF_BRIDGE_ACTIONS.reserve_pickup_basket.callerOrigins.includes("*"), false);
  const topWin = { location: { origin: "http://[::1]:5175" }, addEventListener() {} };
  topWin.top = topWin; topWin.self = topWin;
  const evilRes = await WriteWindow.start({ items: [{ rxcui: "861007", quantity: 30 }] }, { callerOrigin: "https://evil.test", win: topWin });
  assert.equal(evilRes.ok, false);
  assert.equal("errorCode" in evilRes && evilRes.errorCode, "ORIGIN_DENIED");
  const framedWin = { top: {}, self: {}, location: { origin: "http://[::1]:5175" }, addEventListener() {} };
  const framedRes = await WriteWindow.start({ items: [{ rxcui: "861007", quantity: 30 }] }, { callerOrigin: "http://localhost:5173", win: framedWin });
  assert.equal(framedRes.ok, false);
  assert.equal("errorCode" in framedRes && framedRes.errorCode, "ORIGIN_DENIED");
});
