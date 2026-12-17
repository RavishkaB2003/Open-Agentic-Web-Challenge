import test from "node:test";
import assert from "node:assert/strict";
import { WriteWindowLauncher } from "../src/index.ts";

function makeStore() {
  let state = { unknownOutcomeSlice: undefined };
  return {
    get state() { return state; },
    handle: { getState: () => state, setState: (p) => { state = { ...state, ...(typeof p === "function" ? p(state) : p) }; } },
  };
}

test("FR-017 / FR-024 / ISO-11 sync window.open mints CSPRNG attemptId, checks exact origin, handles popup_blocked, unknown drop, and 202->200 poll", async () => {
  const store = makeStore();
  let listener = null;
  let openCount = 0;
  const posted = [];
  const popup = { closed: false, postMessage: (msg, origin) => posted.push({ msg, origin }) };
  const host = {
    openWindow: () => { openCount += 1; return openCount === 1 ? null : popup; },
    addMessageListener: (fn) => { listener = fn; return () => { listener = null; }; },
    fetch: async (url) => {
      assert.match(String(url), /\/api\/pharmacy\/reservations\/by-idempotency\/[0-9a-f-]{36}$/i);
      const isSecond = host.pollCalls++ > 0;
      return isSecond
        ? new Response(JSON.stringify({ found: false, pending: false }), { status: 200, headers: { "content-type": "application/json" } })
        : new Response(JSON.stringify({ pending: true, retryAfterSeconds: 2 }), { status: 202, headers: { "content-type": "application/json" } });
    },
    pollCalls: 0,
  };
  const launcher = new WriteWindowLauncher(store.handle, host);

  // 1) Popup blocked returns fallback cleanly synchronously
  const blocked = await launcher.launchSync({ greenleafOrigin: "https://greenleaf.example", items: [{ rxcui: "617310", quantity: 30 }] });
  assert.equal(blocked.status, "popup_blocked");
  assert.equal(store.state.unknownOutcomeSlice.status, "popup_blocked");

  // 2) Second launch opens synchronously BEFORE awaiting, mints NEW attemptId, ignores spoofed origin, classifies drop as unknown (0 retries)
  const pendingPromise = launcher.launchSync({ greenleafOrigin: "https://greenleaf.example", items: [{ rxcui: "617310", quantity: 30 }], pollClosedIntervalMs: 10 });
  assert.equal(openCount, 2); // called synchronously!
  const attemptId = store.state.unknownOutcomeSlice.clientAttemptId;
  assert.notEqual(attemptId, blocked.clientAttemptId);
  listener({ origin: "https://evil.example", source: popup, data: { type: "BRIDGE_READY" } });
  assert.equal(posted.length, 0);
  listener({ origin: "https://greenleaf.example", source: popup, data: { type: "BRIDGE_READY" } });
  assert.equal(posted.length, 1);
  assert.equal(posted[0].origin, "https://greenleaf.example");
  assert.equal(posted[0].msg.clientAttemptId, attemptId);

  popup.closed = true;
  const dropped = await pendingPromise;
  assert.equal(dropped.status, "unknown");
  assert.equal(dropped.clientAttemptId, attemptId);
  assert.equal(openCount, 2); // zero auto-retries!

  // 3) Poll 202 pending then 200 not-found
  const p1 = await launcher.pollIdempotencyStatus("https://api.example", attemptId);
  assert.equal(p1.pending, true);
  const p2 = await launcher.pollIdempotencyStatus("https://api.example", attemptId);
  assert.equal(p2.found, false);
});
