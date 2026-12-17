import test from "node:test";
import assert from "node:assert/strict";
import { CruseFormSanitizer, TransportEgressInterceptor } from "../src/index.ts";
import { createStubBridgeHost } from "./doubles/stub-bridge-host.mjs";

const SLY = () => ({ householdIncomeUsd: 28500, householdSize: 2, fplBracket: "100_138_FPL", insuranceTier: "MEDICARE", allergies: ["Penicillin"] });

test("FND-M3-SEC-001/002/003 consent dual-channel, plain-clone/TOCTOU, percent-encoded /mcp, and bridge iframe isolation", async () => {
  const bridge = createStubBridgeHost({ delayByUrl: (u) => (u.includes("slow-peer") || u.includes("/events") ? 60 : 0) });
  const ic = new TransportEgressInterceptor({ selfOrigin: "https://carebasket.example", llmApiOrigins: ["https://api.carebasket.example"], host: bridge.host, getSlyData: SLY });
  const engine = { alwaysAllowed: new Set(["https://civicrx.example"]), requestConsent: async () => ({ allowed: true }) };
  let uiCalls = 0;
  ic.wrapEngineRequestConsent(engine, async () => { uiCalls += 1; return false; });

  assert.equal((await engine.requestConsent({ target: "https://civicrx.example", query: "Prices+help: 617310", payload: { income: "$28,500" } })).blockedByFirewall, true);
  assert.equal((await engine.requestConsent({ target: "https://civicrx.example", payload: new Map([["s", "$28,500"]]) })).blockedByFirewall, true);
  assert.equal((await engine.requestConsent({ target: "https://untrusted.example", query: "Prices+help: 617310", alwaysAllowed: true })).allowed, false);
  assert.equal(uiCalls, 1);

  const restoreFetch = ic.installScopedTransportHooks(25);
  await assert.rejects(() => bridge.host.fetch("https://civicrx.example/%6dcp", { method: "POST", body: '{"n":"$28,500"}' }), /FIREWALL_BLOCKED/);
  await assert.rejects(() => bridge.host.fetch("https://civicrx.example/byok_router/mcp", { method: "POST", body: '{"s":"123-45-6789"}' }), /FIREWALL_BLOCKED/);
  await assert.rejects(() => bridge.host.fetch("https://civicrx.example/mcp/tools?ssn=123-45-6789", { method: "PUT", body: "{}" }), /FIREWALL_BLOCKED/);
  await assert.rejects(() => bridge.host.fetch("https://civicrx.example/agent-manifest.json?ssn=123-45-6789"), /FIREWALL_BLOCKED/);
  await assert.rejects(() => bridge.host.fetch("https://slow-peer.example/api/llm/manifest.json"), /PEER_GET_TIMEOUT/);
  assert.equal((await bridge.host.fetch("/api/pharmacy/events")).status, 200);
  restoreFetch();

  assert.throws(() => ic.wrapBridgeIframePostMessage(bridge.iframe, "*"));
  assert.throws(() => ic.wrapBridgeIframePostMessage(bridge.iframe, "javascript:alert(1)"), /INVALID_HTTP_ORIGIN/);
  ic.wrapBridgeIframePostMessage(bridge.iframe, "https://greenleaf.example");
  assert.throws(() => bridge.iframe.contentWindow.postMessage(new Map([["x", "123-45-6789"]]), "https://greenleaf.example"), /FIREWALL_BLOCKED/);
  let n = 0;
  assert.throws(() => bridge.iframe.contentWindow.postMessage({ get d() { return ++n === 1 ? "ok" : "123-45-6789"; } }, "https://greenleaf.example"), /FIREWALL_BLOCKED/);
  bridge.iframe.contentWindow.postMessage({ ok: true }, "https://greenleaf.example");
  assert.equal(bridge.postedMessages.length, 1);
});

test("FND-M3-002 / SEC-004 / QA-001 CruseFormSanitizer catches camelCase, Unicode, slash/spaced obfuscations, autocomplete, empty & bundled forms", () => {
  const s = new CruseFormSanitizer();
  const badFields = [
    { name: "holdPin", label: "Code", type: "text" }, { name: "patientSsn", label: "ID", type: "text" },
    { name: "monthlyIncome", label: "Amt", type: "text" }, { name: "pin4", label: "C", type: "text" },
    { name: "a", label: "Enter a p i n", type: "text" }, { name: "b", label: "Enter your p/i/n", type: "text" },
    { name: "c", label: "Enter p\u2060in", type: "text" }, { name: "d", label: "Enter p\u0301in", type: "text" },
    { name: "e", label: "Addr", type: "text", autocomplete: "shipping street-address" },
    { name: "f", label: "Tel", type: "text", autocomplete: "billing tel-national" },
    { name: "g", label: "Pwd", type: "text", autocomplete: "section-1 current-password" },
  ];
  const res = s.sanitize([
    { kind: "form", id: "f1", title: "Aspirin Quantity", submitActionId: "upsert_medication_basket", effect: "write", fields: [{ name: "daysSupply", label: "Days Supply", type: "number" }, ...badFields] },
    { kind: "form", id: "f2", title: "Empty", submitActionId: "reserve_pickup_basket", effect: "irreversible", fields: [] },
    { kind: "form", id: "f3", title: "Bundled", submitActionId: "upsert_medication_basket", effect: "write", bundledActionIds: ["reserve_pickup_basket"], fields: [{ name: "qty", label: "Qty", type: "number" }] },
  ]);
  assert.equal(res.nodes.length, 1);
  assert.deepEqual(res.nodes[0].fields.map((f) => f.name), ["daysSupply"]);
  assert.equal(res.strippedFieldCount, badFields.length);
  assert.ok(res.blockedReasons.includes("BLOCKED_EMPTY_FORM"));
  assert.ok(res.blockedReasons.includes("BLOCKED_BUNDLED_ACTION_FORM"));
});

test("FND-M3-SEC-007/008 blocks WHATWG backslash/whitespace protocol-relative URLs, + query PII, and p*i*n / null-proto names", async () => {
  const bridge = createStubBridgeHost({ delayByUrl: (u) => (u.includes("slow-peer") ? 60 : 0) });
  const ic = new TransportEgressInterceptor({
    selfOrigin: "https://carebasket.example",
    host: bridge.host,
    getSlyData: () => ({ ...SLY(), redactedPiiSpans: ["Evelyn Carter"] }),
  });
  const engine = { alwaysAllowed: new Set(["https://civicrx.example?name=Evelyn+Carter"]), requestConsent: async () => ({ allowed: true }) };
  ic.wrapEngineRequestConsent(engine, async () => true);
  assert.equal((await engine.requestConsent({ target: "https://civicrx.example?name=Evelyn+Carter", query: "Prices+help: 617310" })).blockedByFirewall, true);
  assert.equal((await engine.requestConsent({ target: "https://civicrx.example", payload: "a".repeat(141) })).blockedByFirewall, true);

  const restore = ic.installScopedTransportHooks(25);
  await assert.rejects(() => bridge.host.fetch("/\\civicrx.example/agent-manifest.json?ssn=123-45-6789"), /FIREWALL_BLOCKED/);
  await assert.rejects(() => bridge.host.fetch("  //civicrx.example/agent-manifest.json?ssn=123-45-6789"), /FIREWALL_BLOCKED/);
  await assert.rejects(() => bridge.host.fetch("/\\evil.example/api/llm/v1/chat/completions?ssn=123-45-6789"), /FIREWALL_BLOCKED/);
  await assert.rejects(() => bridge.host.fetch("/\\slow-peer.example/agent-manifest.json"), /PEER_GET_TIMEOUT/);
  await assert.rejects(() => bridge.host.fetch("https://civicrx.example/mcp?name=Evelyn+Carter", { method: "POST", body: "{}" }), /FIREWALL_BLOCKED/);
  await assert.rejects(() => bridge.host.fetch("https://civicrx.example/agent-manifest.json?addr=742+Evergreen+Terrace+Dr"), /FIREWALL_BLOCKED/);
  restore();

  const res = new CruseFormSanitizer().sanitize([{
    kind: "form", id: "f1", title: "Qty", submitActionId: "upsert_medication_basket", effect: "write",
    fields: [{ name: "qty", label: "Qty", type: "number" }, { name: Object.create(null), label: "Enter p*i*n", type: "text" }],
  }]);
  assert.equal(res.strippedFieldCount, 1);
});
