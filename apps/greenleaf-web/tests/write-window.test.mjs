import test from "node:test";
import assert from "node:assert/strict";
import { assertTopLevelContext, bootReservePopup, isAllowedCallerOrigin, WriteWindow } from "../src/bridge/write-window.ts";

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";
const BOARD_ID = "22222222-2222-4222-8222-222222222222";
const QUOTE = {
  pharmacyId: "greenleaf-001", quotedAt: "2026-12-22T10:00:00.000Z", totalCents: 520,
  lines: [{ rxcui: "861007", displayName: "Metformin 500mg", quantity: 30, unitNadacCents: 4, dispensingFeeCents: 400, lineTotalCents: 520, availableUnits: 90, inStock: true, inventoryVersion: 2 }],
};
const RECEIPT = {
  reservationCode: "GL-8492K7MP", maskedCode: "GL-****MP", boardEntryId: BOARD_ID, clientAttemptId: ATTEMPT_ID,
  pharmacyId: "greenleaf-001", status: "RESERVED", counterInitials: "AB",
  lineItems: [{ rxcui: "861007", displayName: "Metformin 500mg", quantity: 30, unitNadacCents: 4, dispensingFeeCents: 400, lineTotalCents: 520 }],
  lockedTotalCents: 520, version: 1, createdAt: "2026-12-22T10:01:00.000Z", expiresAt: "2026-12-23T10:01:00.000Z",
};

function makeDom() {
  const mk = (tag) => ({
    tag, className: "", textContent: null, value: "", disabled: false, attrs: {}, children: [], listeners: {},
    setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); return c; },
    addEventListener(ev, fn) { (this.listeners[ev] ??= []).push(fn); }, replaceChildren(...ns) { this.children = [...ns]; },
  });
  return { doc: { createElement: mk }, root: mk("main") };
}
function findAll(n, p, a = []) { if (p(n)) a.push(n); for (const c of n.children ?? []) findAll(c, p, a); return a; }

test("ISO-05 & SEC-002: rejects framed context and untrusted/wildcard caller origins", async () => {
  const framed = { top: {}, self: {}, location: { origin: "http://[::1]:5175" }, addEventListener() {} };
  assert.equal(assertTopLevelContext(framed), false);
  assert.equal(isAllowedCallerOrigin("http://localhost:5173"), true);
  assert.equal(isAllowedCallerOrigin("*"), false);
  assert.equal(isAllowedCallerOrigin("https://evil.test"), false);
  assert.equal(isAllowedCallerOrigin("http://localhost:5173.evil.test"), false);
  const topWin = { location: { origin: "http://[::1]:5175" }, addEventListener() {} };
  topWin.top = topWin; topWin.self = topWin;
  const r1 = await WriteWindow.start({ items: [{ rxcui: "861007", quantity: 30 }] }, { callerOrigin: "https://evil.test", win: topWin });
  assert.equal(r1.ok, false);
  assert.equal("errorCode" in r1 && r1.errorCode, "ORIGIN_DENIED");
  const r2 = await WriteWindow.start({ items: [{ rxcui: "861007", quantity: 30 }] }, { callerOrigin: "http://localhost:5173", win: framed });
  assert.equal(r2.ok, false);
  assert.equal("errorCode" in r2 && r2.errorCode, "ORIGIN_DENIED");
});

test("Path B popup: BRIDGE_READY uses exact origin, drops network into unknown, recovers via Check Hold Status", async () => {
  const { doc, root } = makeDom();
  const posted = []; const listeners = [];
  const opener = { postMessage: (msg, origin) => posted.push({ msg, origin }) };
  const win = { location: { origin: "http://[::1]:5175" }, opener, closed: false, close() { this.closed = true; }, addEventListener: (_t, fn) => listeners.push(fn) };
  win.top = win; win.self = win;
  let pollStep = 0;
  const fetchMock = async (url) => {
    const s = String(url);
    if (s.endsWith("/quotes")) return new Response(JSON.stringify(QUOTE), { status: 200 });
    if (s.endsWith("/reservations")) throw new Error("NETWORK_DROP");
    pollStep += 1;
    if (pollStep === 1) return new Response(JSON.stringify({ pending: true, retryAfterSeconds: 2 }), { status: 202 });
    return new Response(JSON.stringify({ found: true, receipt: RECEIPT }), { status: 200 });
  };
  bootReservePopup({ win, doc, root, apiBaseUrl: "http://localhost:4000", fetch: fetchMock });
  assert.deepEqual(posted[0], { msg: { type: "BRIDGE_READY" }, origin: "http://localhost:5173" });
  listeners[0]({ origin: "https://evil.test", source: opener, data: { type: "BRIDGE_INIT", clientAttemptId: ATTEMPT_ID, items: [{ rxcui: "861007", quantity: 30 }] } });
  assert.equal(root.children.length, 0);
  listeners[0]({ origin: "http://localhost:5173", source: opener, data: { type: "BRIDGE_INIT", clientAttemptId: ATTEMPT_ID, items: [{ rxcui: "861007", quantity: 30 }] } });
  await new Promise((r) => setTimeout(r, 15));
  findAll(root, (n) => n.attrs?.["data-field"] === "pin")[0].value = "1234";
  findAll(root, (n) => n.tag === "form")[0].listeners.submit[0]({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 15));
  const checkBtn1 = findAll(root, (n) => n.tag === "button" && n.textContent === "Check Hold Status")[0];
  assert.ok(checkBtn1);
  checkBtn1.listeners.click[0]();
  await new Promise((r) => setTimeout(r, 15));
  const checkBtn2 = findAll(root, (n) => n.tag === "button" && n.textContent === "Check Hold Status")[0];
  checkBtn2.listeners.click[0]();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(posted.some((p) => p.origin === "http://localhost:5173" && p.msg.type === "BRIDGE_COMPLETE" && p.msg.clientAttemptId === ATTEMPT_ID), true);
});
