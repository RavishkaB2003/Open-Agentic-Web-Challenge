import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { StoreBridgeRegistry, TransportEgressInterceptor } from "@carebasket/runtime-bridge";
import { parseHocon } from "../../../scripts/build-all-networks.mjs";
import { AssistantMount, bootCareBasketSite } from "../src/agent/site.ts";
import { CAREBASKET_ACTION_NAMES, careBasketDiffGate, invokeCareBasketAction } from "../src/agent/site-actions.ts";
import { careBasketStore } from "../src/store/carebasket.store.ts";
import { createStubCareBasketReceipt } from "./doubles/stub-carebasket-host.mjs";

const APP_DIR = path.resolve(import.meta.dirname, "..");

test("CareBasket manifest, HOCON budgets, AssistantMount, masked workspace, specialist block, diff gate, and pre-alwaysAllowed firewall", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(APP_DIR, "public/agent-manifest.json"), "utf8"));
  const hocon = parseHocon(fs.readFileSync(path.join(APP_DIR, "public/carebasket_desk.hocon"), "utf8"));
  assert.deepEqual(manifest.actions.agentTools, [...CAREBASKET_ACTION_NAMES]);
  assert.deepEqual(manifest.sample_queries, hocon.sample_queries);
  assert.equal(manifest.publisher_funded, true);
  assert.equal(manifest.mock, false);
  assert.deepEqual(manifest.allow_sly_data, []);
  for (const ag of hocon.tools) assert.ok(ag.instructions.length < 5000);
  assert.equal(typeof AssistantMount.GREETING, "string");
  assert.equal(typeof AssistantMount.focusConsentCard, "function");
  assert.ok(StoreBridgeRegistry.get("carebasket"));

  careBasketStore.getState().wipeAllLocalData();
  careBasketStore.getState().setSlyProfile({ householdIncomeUsd: 24000, householdSize: 2, insuranceTier: "MEDICARE_PART_D", allergies: ["PENICILLIN_BETA_LACTAM"] });
  careBasketStore.getState().setPrivateReceipt(createStubCareBasketReceipt());

  // ISO-14: get_workspace_state masks GL-XXXXXXXX and omits income/allergies
  const ws = await invokeCareBasketAction("get_workspace_state", {}, "carebasket_concierge");
  assert.equal(ws.ok, true);
  assert.equal(ws.data.holdMaskedCode, "GL-****2X");
  assert.ok(!JSON.stringify(ws.data).includes("GL-7K4M9P2X"));
  assert.ok(!JSON.stringify(ws.data).includes("24000"));
  assert.ok(!JSON.stringify(ws.data).includes("PENICILLIN"));

  // ISO-02: internal specialist assistance_navigator blocked non-throwing on write actions
  const blocked = await invokeCareBasketAction("upsert_medication_basket", { rxcuis: ["861007"], expectedBasketVersion: 1 }, "assistance_navigator");
  assert.deepEqual(blocked.ok, false);
  assert.equal(blocked.errorCode, "SPECIALIST_WRITE_FORBIDDEN");

  // ISO-03: FIFO diff card gates basket write (decline + approve)
  const declineP = invokeCareBasketAction("upsert_medication_basket", { rxcuis: ["861007"], expectedBasketVersion: 1 }, "carebasket_concierge");
  await new Promise((r) => setTimeout(r, 5));
  const pending1 = careBasketStore.getState().pendingDiffQueue[0];
  assert.ok(pending1);
  careBasketDiffGate.discard(pending1.diffId);
  const declined = await declineP;
  assert.equal(declined.ok, false);
  assert.equal(declined.errorCode, "VISITOR_DECLINED_CHANGE");

  const approveP = invokeCareBasketAction("upsert_medication_basket", { rxcuis: ["861007"], expectedBasketVersion: 1 }, "carebasket_concierge");
  await new Promise((r) => setTimeout(r, 5));
  careBasketDiffGate.commit(careBasketStore.getState().pendingDiffQueue[0].diffId);
  const approved = await approveP;
  assert.equal(approved.ok, true);
  assert.equal(careBasketStore.getState().basketItems.length, 1);

  // ISO-14: pre-alwaysAllowed firewall blocks raw income leak even if engine has alwaysAllowed
  const interceptor = new TransportEgressInterceptor({
    getSlyData: () => ({ householdIncomeUsd: 24000, allergies: ["PENICILLIN_BETA_LACTAM"], redactedPiiSpans: [], activeCatalogRxcuis: ["861007"] }),
  });
  const fakeEngine = { alwaysAllowed: new Set(["http://127.0.0.1:5174"]), async requestConsent() { return { allowed: true }; } };
  interceptor.wrapEngineRequestConsent(fakeEngine, async () => true);
  const leakRes = await fakeEngine.requestConsent({ target: "http://127.0.0.1:5174", payload: "income $24000 rxcui 861007", alwaysAllowed: true });
  assert.equal(leakRes.allowed, false);
  assert.equal(leakRes.blockedByFirewall, true);

  const booted = await bootCareBasketSite({ runtimeLoader: async () => ({ boot: async () => fakeEngine }) });
  assert.ok(booted);
});
