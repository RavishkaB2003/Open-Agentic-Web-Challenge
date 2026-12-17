import test from "node:test";
import assert from "node:assert/strict";
import { AgentWriteDiffGate, EngineBootAdapter, RuntimeSessionController, SpecialistWriteGuard, TransportEgressInterceptor, WriteWindowLauncher } from "../src/index.ts";
import { createStubBridgeHost } from "./doubles/stub-bridge-host.mjs";
import { createStubCognizantRuntime } from "./doubles/stub-cognizant-engine.mjs";

test("FND-M3-004/005/006 SpecialistWriteGuard non-throwing, DiffGate discardAll post-wipe, SessionController concurrent boot & mid-boot destroy", async () => {
  const guard = new SpecialistWriteGuard("carebasket_concierge");
  assert.equal(guard.checkWriteAllowed("w", "write", undefined).errorCode, "SPECIALIST_WRITE_FORBIDDEN");
  assert.equal(guard.checkWriteAllowed("w", "write", " carebasket_concierge ").ok, false);

  assert.throws(() => new AgentWriteDiffGate({ getState: () => ({ pendingDiffQueue: [] }) }), /DIFF_GATE_READONLY_STORE/);
  let st = { pendingDiffQueue: [] };
  const gate = new AgentWriteDiffGate({ getState: () => st, setState: (p) => { st = { ...st, ...(typeof p === "function" ? p(st) : p) }; } });
  const p = gate.requestApproval({ diffId: "d1", actionName: "w", summary: "s", beforeSnapshot: 0, afterSnapshot: 1 });
  st = { pendingDiffQueue: [] }; // external wipeAllLocalData()
  gate.discardAll();
  assert.equal((await p).errorCode, "VISITOR_DECLINED_CHANGE");

  const bridge = createStubBridgeHost();
  const origFetch = bridge.host.fetch;
  let releaseBoot;
  const stub = createStubCognizantRuntime();
  const ic = new TransportEgressInterceptor({ selfOrigin: "https://carebasket.example", host: bridge.host, getSlyData: () => ({ householdIncomeUsd: 28500, householdSize: 2, fplBracket: "100_138_FPL", insuranceTier: "MEDICARE", allergies: [] }) });
  const ctrl = new RuntimeSessionController({
    config: { originUrl: "https://carebasket.example", frontAgentName: "carebasket_concierge", runtimeLoader: async () => { await new Promise((r) => { releaseBoot = r; }); return stub.runtimeModule; } },
    interceptor: ic,
    onUiConsent: async () => true,
  });
  const b1 = ctrl.boot();
  const b2 = ctrl.boot();
  ctrl.destroy();
  releaseBoot();
  await Promise.all([b1, b2]);
  assert.equal(stub.bootCalls.length, 1);
  assert.equal(stub.engineState.destroyed, true);
  assert.equal(ctrl.getEngine(), null);
  assert.equal(bridge.host.fetch, origFetch);
});

test("FND-M3-SEC-005 / QA-005 EngineBootAdapter & WriteWindowLauncher reject URL creds, PII items, UUID v1, receipt mismatch, and overlap overwrite", async () => {
  const adapter = new EngineBootAdapter();
  await assert.rejects(() => adapter.boot({ originUrl: "https://u:p@carebasket.example", frontAgentName: "c" }), /CREDENTIALS_FORBIDDEN/);

  let st = { unknownOutcomeSlice: undefined };
  let listener = null;
  const popup = { closed: false, postMessage: () => {} };
  const receipts = [];
  const launcher = new WriteWindowLauncher(
    { getState: () => st, setState: (p) => { st = { ...st, ...(typeof p === "function" ? p(st) : p) }; } },
    {
      openWindow: () => popup,
      addMessageListener: (fn) => { listener = fn; return () => { listener = null; }; },
      fetch: async () => new Response(JSON.stringify({ found: true, receipt: receipts.shift() }), { status: 200, headers: { "content-type": "application/json" } }),
    },
  );
  assert.throws(() => launcher.launchSync({ greenleafOrigin: "https://greenleaf.example", items: [{ rxcui: "617310", quantity: 30, pin: "1234" }] }));
  const preAborted = new AbortController(); preAborted.abort();
  const rAbort = await launcher.launchSync({ greenleafOrigin: "https://greenleaf.example", items: [{ rxcui: "617310", quantity: 30 }], signal: preAborted.signal });
  assert.equal(rAbort.reason, "LAUNCH_ABORTED");

  const first = launcher.launchSync({ greenleafOrigin: "https://greenleaf.example", items: [{ rxcui: "617310", quantity: 30 }] });
  const second = launcher.launchSync({ greenleafOrigin: "https://greenleaf.example", items: [{ rxcui: "617310", quantity: 30 }] });
  assert.equal((await first).reason, "SUPERSEDED_BY_NEW_LAUNCH");
  const curId = st.unknownOutcomeSlice.clientAttemptId;
  const badReceipt = { reservationCode: "GL-7K4M9P2X", maskedCode: "GL-****2X", boardEntryId: "22222222-2222-4222-8222-222222222222", clientAttemptId: "99999999-9999-4999-8999-999999999999", pharmacyId: "greenleaf-main", status: "RESERVED", version: 1, counterInitials: null, lockedTotalCents: 1000, lineItems: [{ rxcui: "617310", displayName: "Atorvastatin", quantity: 30, unitNadacCents: 20, dispensingFeeCents: 400, lineTotalCents: 1000 }], createdAt: "2026-01-01T00:00:00.000Z", expiresAt: "2026-01-02T00:00:00.000Z" };
  listener({ origin: "https://greenleaf.example", source: popup, data: { type: "BRIDGE_COMPLETE", clientAttemptId: curId, receipt: badReceipt } });
  assert.equal((await second).reason, "RECEIPT_ATTEMPT_MISMATCH");

  await assert.rejects(() => launcher.pollIdempotencyStatus("https://u:p@api.example", curId), /INVALID_API_BASE_URL/);
  await assert.rejects(() => launcher.pollIdempotencyStatus("https://api.example", "11111111-1111-1111-8111-111111111111"), /INVALID_CLIENT_ATTEMPT_ID/);
  receipts.push(badReceipt);
  await assert.rejects(() => launcher.pollIdempotencyStatus("https://api.example", curId), /IDEMPOTENCY_RECEIPT_MISMATCH/);
});

test("FND-M3-004 / QA-008 React 19 StrictMode boot->destroy->boot keeps live /mcp firewall intact after late mount1 settles", async () => {
  const bridge = createStubBridgeHost();
  const origFetch = bridge.host.fetch;
  let releaseFirst;
  let bootCalls = 0;
  const stub = createStubCognizantRuntime();
  const ic = new TransportEgressInterceptor({ selfOrigin: "https://carebasket.example", host: bridge.host, getSlyData: () => ({ householdIncomeUsd: 28500, householdSize: 2, fplBracket: "100_138_FPL", insuranceTier: "MEDICARE", allergies: [] }) });
  const ctrl = new RuntimeSessionController({
    config: {
      originUrl: "https://carebasket.example",
      frontAgentName: "carebasket_concierge",
      runtimeLoader: async () => {
        bootCalls += 1;
        if (bootCalls === 1) await new Promise((r) => { releaseFirst = r; });
        return stub.runtimeModule;
      },
    },
    interceptor: ic,
    onUiConsent: async () => true,
  });
  const mount1 = ctrl.boot();
  ctrl.destroy();
  const mount2 = ctrl.boot();
  await mount2;
  releaseFirst();
  await mount1;
  assert.ok(ctrl.getEngine() !== null);
  await assert.rejects(() => bridge.host.fetch("https://civicrx.example/mcp", { method: "POST", body: '{"note":"$28,500"}' }), /FIREWALL_BLOCKED/);
  ctrl.destroy();
  assert.equal(bridge.host.fetch, origFetch);
});
