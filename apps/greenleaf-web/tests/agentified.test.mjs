import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { greenLeafStore } from "../src/store/greenleaf.store.ts";
import { GREENLEAF_SITE_ACTION_NAMES, invokeGreenLeafAction } from "../src/agent/site-actions.ts";
import { ALLOWED_WRITE_CALLER_ORIGINS, GREENLEAF_BRIDGE_ACTIONS } from "../src/bridge/bridge-actions.ts";
import { AssistantMount } from "../src/agent/site.ts";

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("GreenLeaf manifest, links, and HOCON satisfy OPP-S1-004 and spec invariants", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(APP_ROOT, "public/agent-manifest.json"), "utf8"));
  const links = JSON.parse(fs.readFileSync(path.join(APP_ROOT, "public/links.json"), "utf8"));
  const hocon = fs.readFileSync(path.join(APP_ROOT, "public/greenleaf_pharmacy.hocon"), "utf8");
  assert.equal(manifest.name, "greenleaf_pharmacy");
  assert.equal(manifest.mock, false);
  assert.equal(manifest.publisher_funded, true);
  assert.deepEqual(manifest.allow_sly_data, []);
  assert.deepEqual(links.peers, []);
  assert.match(hocon, /only when the visitor asks/i);
  assert.doesNotMatch(hocon, /reserve_pickup_basket/);
  const declared = new Set([...GREENLEAF_SITE_ACTION_NAMES, ...manifest.actions.bridgeOnlyTools]);
  assert.deepEqual(new Set(manifest.actions.agentTools), declared);
  assert.equal(typeof AssistantMount.GREETING, "string");
});

test("GreenLeaf site-actions read inventory and masked pickup board without PII or PINs", async () => {
  greenLeafStore.getState().setInventoryItems([{
    pharmacyId: "greenleaf-001", rxcui: "861007", displayName: "Metformin 500mg",
    availableUnits: 120, reservedUnits: 30, unitNadacCents: 4, dispensingFeeCents: 400, version: 2, updatedAt: "2026-12-22T09:00:00.000Z",
  }]);
  greenLeafStore.getState().syncSnapshot([{
    boardEntryId: "22222222-2222-4222-8222-222222222222", maskedCode: "GL-****MP", status: "RESERVED",
    stagedBy: null, counterInitials: null, itemCount: 1, lockedTotalCents: 520, version: 1,
    createdAt: "2026-12-22T09:00:00.000Z", expiresAt: "2026-12-23T09:00:00.000Z",
  }], "ep1-1");
  const stockRes = await invokeGreenLeafAction("check_stock_and_price", { rxcuis: ["861007"] });
  assert.equal(stockRes.ok, true);
  assert.equal(stockRes.data.items[0].thirtyDayTotalCents, 520);
  const boardRes = await invokeGreenLeafAction("get_pickup_board_summary", {});
  assert.equal(boardRes.ok, true);
  assert.equal(boardRes.data.entries[0].maskedCode, "GL-****MP");
  assert.equal("reservationCode" in boardRes.data.entries[0], false);
});

test("GreenLeaf bridge-actions restrict reserve_pickup_basket to exact CareBasket origin (never *)", async () => {
  assert.deepEqual(GREENLEAF_BRIDGE_ACTIONS.check_stock_and_price.callerOrigins, ["*"]);
  assert.deepEqual(GREENLEAF_BRIDGE_ACTIONS.reserve_pickup_basket.callerOrigins, ALLOWED_WRITE_CALLER_ORIGINS);
  assert.equal(GREENLEAF_BRIDGE_ACTIONS.reserve_pickup_basket.confirmsInWindow, true);
  assert.equal(GREENLEAF_BRIDGE_ACTIONS.reserve_pickup_basket.callerOrigins.includes("*"), false);
  const res = await GREENLEAF_BRIDGE_ACTIONS.check_stock_and_price.run({ rxcuis: ["861007"] });
  assert.equal(res.ok, true);
  assert.equal(res.data.items.length, 1);
});
