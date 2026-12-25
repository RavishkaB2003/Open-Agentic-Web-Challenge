import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { evaluateLiveSubsidies, fetchCarePackSavings } from "../../../../apps/carebasket-web/src/store/carebasket-live.ts";
import { careBasketStore } from "../../../../apps/carebasket-web/src/store/carebasket.store.ts";
import { evaluateCivicRxProgramsLive, fetchCivicRxCatalogLive } from "../../../../apps/civicrx-web/src/store/civicrx-live.ts";
import { civicRxStore } from "../../../../apps/civicrx-web/src/store/civicrx.store.ts";
import { WriteWindowClient } from "../../../../apps/greenleaf-web/src/bridge/write-window-client.ts";
import { fetchGreenLeafInventory, submitLivePickupHold } from "../../../../apps/greenleaf-web/src/store/greenleaf-live.ts";
import { fetchPublicBoardLive, stageTicketReadyLive, updateTicketStatusLive } from "../../../../apps/greenleaf-web/src/store/greenleaf-staff-live.ts";
import { greenLeafStore } from "../../../../apps/greenleaf-web/src/store/greenleaf.store.ts";
import { parseEnvConfig } from "../../src/config/env-config.ts";
import { ApiContainer } from "../../src/container.ts";
import { runSeed } from "../../src/seeds/seed-runner.ts";

const ENV = parseEnvConfig({
  NODE_ENV: "test", MONGODB_URI: "mongodb://127.0.0.1:27017", MONGODB_DB: "cb_live_ui_e2e",
  IP_HASH_PEPPER: "pepper-1234567890-abcdef", EDGE_PROXY_SECRET: "edge-secret-1234567890",
  DEMO_PHARMACIST_TOKEN: "pharm-token-1234567890", OTARI_API_KEY: "otari-key-12345", BACKUP_LLM_API_KEY: "backup-key-12345",
});

test("End-to-end live 3-origin frontend adapters against real Express 5 + MongoDB 7.0.14 API", async () => {
  const replSet = await MongoMemoryReplSet.create({ binary: { version: "7.0.14" }, replSet: { count: 1 } });
  const client = new MongoClient(replSet.getUri(), { maxPoolSize: 10 });
  await client.connect();
  await runSeed(client.db(ENV.MONGODB_DB));
  const container = ApiContainer.create(ENV, client, { pharmacyReadCap: 60, pharmacyWriteCap: 30, sseHeartbeatMs: 0 });
  const server = await new Promise((resolve) => { const s = container.app.listen(0, "127.0.0.1", () => resolve(s)); });
  const apiBase = `http://127.0.0.1:${server.address().port}`;
  try {
    // 1. CareBasket live care pack + private coarse FPL subsidy evaluation
    careBasketStore.getState().wipeAllLocalData();
    careBasketStore.getState().setSlyProfile({ householdIncomeUsd: 24000, householdSize: 2, insuranceTier: "MEDICARE_PART_D", allergies: ["NONE"] });
    const cbPack = await fetchCarePackSavings("diabetes", { apiBase });
    assert.equal(cbPack.offlineFallback, false);
    assert.ok(cbPack.items.length >= 3);
    assert.ok(careBasketStore.getState().basketItems.length >= 3);
    const cbSubs = await evaluateLiveSubsidies({ apiBase });
    assert.equal(cbSubs.offlineFallback, false);

    // 2. CivicRx live catalog search + program evaluation + eager store page facts
    const crx = await fetchCivicRxCatalogLive({ query: "metformin", apiBase });
    assert.equal(crx.offlineFallback, false);
    assert.ok(crx.items.length >= 1);
    assert.ok(civicRxStore.getState().getPageFacts().resultCount >= 1);
    const crxPrograms = await evaluateCivicRxProgramsLive("Medicare Part D", { apiBase });
    assert.ok(Array.isArray(crxPrograms));

    // 3. GreenLeaf live inventory -> quote -> 24h pickup hold -> WriteWindowClient idempotency recovery
    const glInv = await fetchGreenLeafInventory({ apiBase });
    assert.equal(glInv.offlineFallback, false);
    assert.ok(glInv.items.some((i) => i.id === "861007"));
    assert.ok(greenLeafStore.getState().inventoryByRxcui["861007"]);
    const attemptId = randomUUID();
    const hold = await submitLivePickupHold({ itemId: "861007", pin: "4821", attemptId }, { apiBase });
    assert.equal(hold.kind, "confirmed");
    assert.match(hold.code, /^GL-[0-9A-HJKMNP-TV-Z]{8}$/);
    const wwClient = new WriteWindowClient({ apiBaseUrl: apiBase, storage: null });
    const poll = await wwClient.pollHoldStatus(attemptId);
    assert.equal("found" in poll && poll.found, true);

    // 4. GreenLeaf Staff live board -> stage-ready (OCC If-Match) -> PIN completion
    const board = await fetchPublicBoardLive({ apiBase });
    assert.equal(board.offlineFallback, false);
    assert.equal(board.tickets.length, 1);
    const staged = await stageTicketReadyLive(board.tickets[0].id, board.tickets[0].version, { apiBase });
    assert.equal(staged.ok, true);
    assert.equal(staged.ticket?.status, "Ready for Pickup");
    const completed = await updateTicketStatusLive(
      { fullCode: hold.code, targetStatus: "COMPLETED", pin: "4821", expectedVersion: staged.ticket.version },
      { apiBase },
    );
    assert.equal(completed.ok, true);
    assert.equal(completed.ticket?.status, "Completed");
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
    await container.dispose();
    await client.close();
    await replSet.stop();
  }
});
