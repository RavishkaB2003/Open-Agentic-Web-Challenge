import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { RuntimeSessionController } from "../src/runtime-session-controller.ts";
import { TransportEgressInterceptor } from "../src/transport-egress-interceptor.ts";
import { createStubBridgeHost } from "./doubles/stub-bridge-host.mjs";
import { createStubCognizantRuntime } from "./doubles/stub-cognizant-engine.mjs";

test("ISO-14 / NFR-009 / OPP-S3-002 blocks alwaysAllowed $28,500 leak, aborts slow peer GET, bypasses LLM, sanitizes CRUSE", async () => {
  const bridge = createStubBridgeHost({ delayByUrl: (u) => (u.includes("slow-peer") ? 200 : 0) });
  const loadedUrls = [];
  const stub = createStubCognizantRuntime({
    alwaysAllowed: ["https://civicrx.example"],
    cruse: [{ kind: "form", id: "f1", title: "Pick Qty", submitActionId: "upsert_medication_basket", effect: "write", fields: [{ name: "qty", label: "Qty", type: "number" }, { name: "user_pin", label: "PIN", type: "text" }] }],
  });
  const interceptor = new TransportEgressInterceptor({
    selfOrigin: "https://carebasket.example",
    llmApiOrigins: ["https://api.carebasket.example"],
    host: bridge.host,
    getSlyData: () => ({ householdIncomeUsd: 28500, householdSize: 2, fplBracket: "100_138_FPL", insuranceTier: "MEDICARE", allergies: [] }),
  });
  let uiPrompts = 0;
  const controller = new RuntimeSessionController({
    config: {
      originUrl: "https://carebasket.example/app",
      frontAgentName: "carebasket_concierge",
      runtimeLoader: async (u) => { loadedUrls.push(u); return stub.runtimeModule; },
    },
    interceptor,
    peerGetTimeoutMs: 35,
    onUiConsent: async () => { uiPrompts += 1; return true; },
  });
  await controller.boot();
  assert.deepEqual(loadedUrls, ["https://carebasket.example/runtime/index.js"]);

  // Always-allowed target STILL blocked on $28,500 leak!
  const blocked = await controller.getEngine().requestConsent({ target: "https://civicrx.example", query: "Income $28,500 Lipitor", alwaysAllowed: true });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.blockedByFirewall, true);
  assert.equal(uiPrompts, 0);

  // Clean compact query passes on alwaysAllowed target without re-prompting
  const okConsent = await controller.getEngine().requestConsent({ target: "https://civicrx.example", query: "Prices+help: 617310;100_138_FPL;MEDICARE", alwaysAllowed: true });
  assert.equal(okConsent.allowed, true);

  // Peer GET timeout aborts slow peer, while allowlisted /api/llm/ bypasses timeout & /mcp POST inspects body
  await assert.rejects(() => bridge.host.fetch("https://slow-peer.example/agent-manifest.json"), /PEER_GET_TIMEOUT/);
  const llmRes = await bridge.host.fetch("https://api.carebasket.example/api/llm/v1/chat/completions", { method: "POST", body: "income $28,500" });
  assert.equal(llmRes.status, 200);
  await assert.rejects(() => bridge.host.fetch("https://civicrx.example/mcp", { method: "POST", body: JSON.stringify({ method: "tools/call", params: { note: "$28,500" } }) }), /FIREWALL_BLOCKED/);

  // Turn sanitizes CRUSE and destroy() cleans up
  const out = await controller.submitTurn("Find savings");
  assert.equal(out.invocationAgent, "carebasket_concierge");
  assert.equal(out.cruse.strippedFieldCount, 1);
  assert.equal(out.cruse.nodes[0].fields.length, 1);
  controller.destroy();
  assert.equal(stub.engineState.destroyed, true);
});

test("OPP-S3-002 / OPP-S3-003 zero static /runtime/* imports and zero MessageChannel patching in runtime-bridge/src", () => {
  const srcDir = path.resolve(import.meta.dirname, "../src");
  for (const file of fs.readdirSync(srcDir).filter((f) => f.endsWith(".ts"))) {
    const content = fs.readFileSync(path.join(srcDir, file), "utf8");
    assert.ok(!/from\s+["'][^"']*\/runtime\//.test(content), `static /runtime/ import in ${file}`);
    assert.ok(!/MessageChannel/.test(content), `MessageChannel hook in ${file}`);
  }
});
