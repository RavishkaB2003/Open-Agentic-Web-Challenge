import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { StoreBridgeRegistry } from "@carebasket/runtime-bridge";
import { parseHocon } from "../../../scripts/build-all-networks.mjs";
import { AssistantMount, bootCareBasketSite } from "../src/agent/site.ts";
import { CAREBASKET_ACTION_NAMES, careBasketDiffGate, invokeCareBasketAction } from "../src/agent/site-actions.ts";
import { careBasketStore } from "../src/store/carebasket.store.ts";
import { createStubCareBasketReceipt } from "./doubles/stub-carebasket-host.mjs";

const APP_DIR = path.resolve(import.meta.dirname, "..");

test("CareBasket manifest, masked workspace, specialist block, diff gate, OCC TOCTOU, and boot firewall", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(APP_DIR, "public/agent-manifest.json"), "utf8"));
  const hocon = parseHocon(fs.readFileSync(path.join(APP_DIR, "public/carebasket_desk.hocon"), "utf8"));
  assert.deepEqual(manifest.actions.agentTools, [...CAREBASKET_ACTION_NAMES]);
  assert.deepEqual(manifest.sample_queries, hocon.sample_queries);
  assert.equal(manifest.publisher_funded, true);
  assert.equal(manifest.mock, false);
  assert.deepEqual(manifest.allow_sly_data, []);
  for (const ag of hocon.tools) assert.ok(ag.instructions.length < 5000);
  assert.equal(typeof AssistantMount.GREETING, "string");
  assert.ok(StoreBridgeRegistry.get("carebasket"));

  careBasketStore.getState().wipeAllLocalData();
  careBasketStore.getState().setSlyProfile({ householdIncomeUsd: 24000, householdSize: 2, insuranceTier: "MEDICARE_PART_D", allergies: ["PENICILLIN_BETA_LACTAM"] });
  careBasketStore.getState().setPrivateReceipt(createStubCareBasketReceipt());

  const ws = await invokeCareBasketAction("get_workspace_state", {}, "carebasket_concierge");
  assert.equal(ws.ok, true);
  assert.equal(ws.data.holdMaskedCode, "GL-****2X");
  assert.ok(!JSON.stringify(ws.data).includes("GL-7K4M9P2X") && !JSON.stringify(ws.data).includes("24000"));

  const blocked = await invokeCareBasketAction("upsert_medication_basket", { rxcuis: ["861007"], expectedBasketVersion: 1 }, "assistance_navigator");
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, "SPECIALIST_WRITE_FORBIDDEN");

  const declineP = invokeCareBasketAction("upsert_medication_basket", { rxcuis: ["861007"], expectedBasketVersion: 1 }, "carebasket_concierge");
  await new Promise((r) => setTimeout(r, 5));
  careBasketDiffGate.discard(careBasketStore.getState().pendingDiffQueue[0].diffId);
  assert.equal((await declineP).errorCode, "VISITOR_DECLINED_CHANGE");

  // OCC TOCTOU: version advances while approval card is pending -> must reject STALE_BASKET_VERSION
  const staleP = invokeCareBasketAction("upsert_medication_basket", { rxcuis: ["861007"], expectedBasketVersion: 1 }, "carebasket_concierge");
  await new Promise((r) => setTimeout(r, 5));
  careBasketStore.getState().setBasketItems([{ rxcui: "617318", quantity: 30 }]);
  careBasketDiffGate.commit(careBasketStore.getState().pendingDiffQueue[0].diffId);
  assert.equal((await staleP).errorCode, "STALE_BASKET_VERSION");
  assert.deepEqual(careBasketStore.getState().basketItems.map((i) => i.rxcui), ["617318"]);

  // Happy path: apply_savings_plan + compile_doctor_subsidy_packet
  const v = careBasketStore.getState().basketVersion;
  const planP = invokeCareBasketAction("apply_savings_plan", { expectedBasketVersion: v, switches: [{ fromRxcui: "617318", toRxcui: "617314" }], matchedProgramIds: ["prog-lis-extra-help"] }, "carebasket_concierge");
  await new Promise((r) => setTimeout(r, 5));
  careBasketDiffGate.commit(careBasketStore.getState().pendingDiffQueue[0].diffId);
  assert.equal((await planP).ok, true);
  const pkt = await invokeCareBasketAction("compile_doctor_subsidy_packet", { expectedBasketVersion: careBasketStore.getState().basketVersion, quotedTotalCents: 520 }, "carebasket_concierge");
  assert.equal(pkt.ok, true);
  assert.equal(pkt.data.packetReady, true);

  // bootCareBasketSite MUST wire TransportEgressInterceptor onto a clean unwrapped engine automatically
  const origFetch = globalThis.fetch;
  const rawEngine = { alwaysAllowed: new Set(["http://127.0.0.1:5174"]), async requestConsent() { return { allowed: true, alwaysAllowed: true }; }, destroy() {} };
  const booted = await bootCareBasketSite({ runtimeLoader: async () => ({ boot: async () => rawEngine }), onConsentPrompt: async () => true });
  assert.ok(booted);
  assert.notEqual(globalThis.fetch, origFetch);
  const leakRes = await booted.requestConsent({ target: "http://127.0.0.1:5174", payload: "income $24000 rxcui 617318", alwaysAllowed: true });
  assert.equal(leakRes.allowed, false);
  assert.equal(leakRes.blockedByFirewall, true);
  booted.destroy?.();
  assert.equal(globalThis.fetch, origFetch);
});
