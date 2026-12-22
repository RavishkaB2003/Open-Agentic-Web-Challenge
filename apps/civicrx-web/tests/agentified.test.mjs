import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { StoreBridgeRegistry } from "@carebasket/runtime-bridge/action-adapter";
import { parseHocon } from "../../../scripts/build-all-networks.mjs";
import { AssistantMount, bootCivicRxSite } from "../src/agent/site.ts";
import { CIVICRX_ACTION_NAMES, invokeCivicRxAction } from "../src/agent/site-actions.ts";
import { CIVICRX_BRIDGE_ACTIONS } from "../src/bridge/bridge-actions.ts";
import { civicRxStore } from "../src/store/civicrx.store.ts";

const APP_DIR = path.resolve(import.meta.dirname, "..");

test("CivicRx manifest, self-origin /mcp allowlist, HOCON budget, eager store, and bridge action contract", async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(APP_DIR, "public/agent-manifest.json"), "utf8"));
  const hocon = parseHocon(fs.readFileSync(path.join(APP_DIR, "public/civicrx_commons.hocon"), "utf8"));
  assert.deepEqual(manifest.actions.agentTools, [...CIVICRX_ACTION_NAMES]);
  assert.deepEqual(manifest.sample_queries, hocon.sample_queries);
  assert.ok(manifest.allowed_peers.includes("http://127.0.0.1:5174"));
  assert.equal(manifest.publisher_funded, true);
  assert.deepEqual(manifest.allow_sly_data, []);
  assert.ok(hocon.tools[0].instructions.length <= 2500);
  assert.equal(typeof AssistantMount.GREETING, "string");
  assert.ok(StoreBridgeRegistry.get("civicrx"));

  civicRxStore.getState().setSearchQuery("metformin");
  civicRxStore.getState().setSelectedRxcui("861007");
  const siteRes = await invokeCivicRxAction("get_civicrx_page_facts", {});
  assert.equal(siteRes.ok, true);
  assert.equal(siteRes.data.searchQuery, "metformin");

  assert.deepEqual(CIVICRX_BRIDGE_ACTIONS.get_civicrx_page_facts.callerOrigins, ["*"]);
  const bridgeRes = await CIVICRX_BRIDGE_ACTIONS.get_civicrx_page_facts.run();
  assert.equal(bridgeRes.ok, true);
  assert.equal(bridgeRes.data.selectedRxcui, "861007");

  const booted = await bootCivicRxSite({ runtimeLoader: async () => ({ boot: async () => ({ async requestConsent() { return { allowed: true }; } }) }) });
  assert.ok(booted);
});
