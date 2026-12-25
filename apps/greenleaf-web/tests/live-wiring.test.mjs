import assert from "node:assert/strict";
import test from "node:test";
import { greenLeafStore } from "../src/store/greenleaf.store.ts";
import { fetchGreenLeafInventory, submitLivePickupHold } from "../src/store/greenleaf-live.ts";
import { stageTicketReadyLive, subscribeGreenLeafBoardSse, updateTicketStatusLive } from "../src/store/greenleaf-staff-live.ts";

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";
const BOARD_ID = "22222222-2222-4222-8222-222222222222";
const INV_ITEM = {
  pharmacyId: "greenleaf-001", rxcui: "861007", displayName: "Metformin 500mg",
  availableUnits: 120, reservedUnits: 0, unitNadacCents: 4, dispensingFeeCents: 400, version: 3, updatedAt: "2026-12-25T10:00:00.000Z",
};
const BOARD_ENTRY = {
  boardEntryId: BOARD_ID, maskedCode: "GL-****MP", status: "RESERVED", stagedBy: null, counterInitials: null,
  itemCount: 1, lockedTotalCents: 520, version: 1, createdAt: "2026-12-25T10:00:00.000Z", expiresAt: "2026-12-26T10:00:00.000Z",
};

test("fetchGreenLeafInventory and submitLivePickupHold quote then send full CreateReservation payload", async () => {
  const inv = await fetchGreenLeafInventory({
    apiBase: "http://localhost:4000",
    fetchImpl: async () => new Response(JSON.stringify({ pharmacyId: "greenleaf-001", items: [INV_ITEM] }), { status: 200 }),
  });
  assert.equal(inv.items[0].id, "861007");
  assert.equal(inv.items[0].totalCents, 520);
  assert.equal(greenLeafStore.getState().inventoryByRxcui["861007"]?.version, 3);

  let holdPayload = null; let sentKey = "";
  const hold = await submitLivePickupHold({ itemId: "861007", pin: "4821", attemptId: ATTEMPT_ID }, {
    apiBase: "http://localhost:4000",
    fetchImpl: async (url, init) => {
      if (String(url).endsWith("/quotes")) {
        return new Response(JSON.stringify({ lines: [{ rxcui: "861007", quantity: 30, unitNadacCents: 4, inventoryVersion: 3 }] }), { status: 200 });
      }
      sentKey = init?.headers?.["idempotency-key"] ?? "";
      holdPayload = JSON.parse(String(init?.body ?? "{}"));
      return new Response(JSON.stringify({ reservationCode: "GL-8492K7MP", lockedTotalCents: 520 }), { status: 201 });
    },
  });
  assert.equal(hold.kind, "confirmed");
  assert.equal(sentKey, ATTEMPT_ID);
  assert.equal(holdPayload.items[0].expectedInventoryVersion, 3);
  assert.equal(holdPayload.items[0].quotedUnitNadacCents, 4);
});

test("subscribeGreenLeafBoardSse, stageTicketReadyLive, and updateTicketStatusLive handle live events and OCC/PIN codes", async () => {
  const handlers = {};
  let latestTickets = [];
  const unsub = subscribeGreenLeafBoardSse((t) => { latestTickets = t; }, {
    apiBase: "http://localhost:4000",
    createEventSource: () => ({ addEventListener: (k, fn) => { handlers[k] = fn; }, onopen: null, onerror: null, close() {} }),
  });
  handlers.snapshot({ data: JSON.stringify({ id: "ep1-1", entries: [BOARD_ENTRY] }) });
  assert.equal(latestTickets.length, 1);
  assert.equal(latestTickets[0].maskedCode, "GL-****MP");
  unsub();

  let ifMatch = "";
  const staged = await stageTicketReadyLive(BOARD_ID, 1, {
    apiBase: "http://localhost:4000",
    fetchImpl: async (_u, init) => {
      ifMatch = init?.headers?.["if-match"] ?? "";
      return new Response(JSON.stringify({ ...BOARD_ENTRY, status: "READY_FOR_PICKUP", version: 2 }), { status: 200 });
    },
  });
  assert.equal(staged.ok, true);
  assert.equal(ifMatch, '"1"');
  assert.equal(staged.ticket?.status, "Ready for Pickup");

  const locked = await updateTicketStatusLive(
    { fullCode: "GL-8492K7MP", targetStatus: "COMPLETED", pin: "0000", expectedVersion: 2 },
    { apiBase: "http://localhost:4000", fetchImpl: async () => new Response("locked", { status: 429 }) },
  );
  assert.equal(locked.ok, false);
  assert.match(locked.message ?? "", /locked/i);

  let sentOverride = "";
  const override = await updateTicketStatusLive(
    { fullCode: "GL-8492K7MP", targetStatus: "COMPLETED", overrideCode: "mgr-secret", expectedVersion: 2 },
    {
      apiBase: "http://localhost:4000",
      fetchImpl: async (_u, init) => {
        sentOverride = init?.headers?.["x-pharmacist-token"] ?? "";
        return new Response(JSON.stringify({ ...BOARD_ENTRY, status: "COMPLETED", version: 3 }), { status: 200 });
      },
    },
  );
  assert.equal(override.ok, true);
  assert.equal(sentOverride, "mgr-secret");
});
