import test from "node:test";
import assert from "node:assert/strict";
import { assertTopLevelContext, bootReservePopup, isAllowedCallerOrigin, resolveAllowedWriteCallerOrigins, WriteWindow } from "../src/bridge/write-window.ts";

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

test("Path A valid flow, quote-fail settlement, double-submit mutex, pre-submit Cancel, and framed/no-opener bootReservePopup", async () => {
  const { doc, root } = makeDom();
  const topWin = { location: { origin: "http://[::1]:5175" }, addEventListener() {} };
  topWin.top = topWin; topWin.self = topWin;
  const failRes = await WriteWindow.start({ items: [{ rxcui: "861007", quantity: 30 }] }, {
    callerOrigin: "http://localhost:5173", win: topWin, doc, root, apiBaseUrl: "http://localhost:4000",
    fetch: async () => new Response("boom", { status: 500 }),
  });
  assert.equal(failRes.ok, false);
  assert.equal("errorCode" in failRes && failRes.errorCode, "QUOTE_FAILED");

  let submitCalls = 0; let releaseSubmit;
  const dom2 = makeDom();
  const startP = WriteWindow.start({ items: [{ rxcui: "861007", quantity: 30 }] }, {
    callerOrigin: "http://localhost:5173", win: topWin, doc: dom2.doc, root: dom2.root, apiBaseUrl: "http://localhost:4000",
    fetch: async (url, init) => {
      if (String(url).endsWith("/quotes")) return new Response(JSON.stringify(QUOTE), { status: 200 });
      submitCalls += 1;
      const attemptKey = init.headers["idempotency-key"];
      await new Promise((r) => { releaseSubmit = r; });
      return new Response(JSON.stringify({ ...RECEIPT, clientAttemptId: attemptKey }), { status: 201 });
    },
  });
  await new Promise((r) => setTimeout(r, 15));
  findAll(dom2.root, (n) => n.attrs?.["data-field"] === "pin")[0].value = "1234";
  const form = findAll(dom2.root, (n) => n.tag === "form")[0];
  form.listeners.submit[0]({ preventDefault() {} });
  form.listeners.submit[0]({ preventDefault() {} }); // second concurrent submit must be blocked by mutex
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(submitCalls, 1);
  releaseSubmit();
  const okRes = await startP;
  assert.equal(okRes.ok, true);

  // Pre-submit Cancel sends BRIDGE_CANCELLED; framed bootReservePopup blocks immediately
  const dom3 = makeDom();
  const framed = { top: {}, self: {}, location: { origin: "http://[::1]:5175" }, addEventListener() {} };
  bootReservePopup({ win: framed, doc: dom3.doc, root: dom3.root });
  assert.ok(findAll(dom3.root, (n) => (n.textContent ?? "").includes("Blocked Framed Context")).length === 1);

  const dom4 = makeDom(); const posted4 = []; const listeners4 = [];
  const opener4 = { postMessage: (msg, origin) => posted4.push({ msg, origin }) };
  const win4 = { location: { origin: "http://[::1]:5175" }, opener: opener4, closed: false, close() { this.closed = true; }, addEventListener: (_t, fn) => listeners4.push(fn) };
  win4.top = win4; win4.self = win4;
  bootReservePopup({ win: win4, doc: dom4.doc, root: dom4.root, apiBaseUrl: "http://localhost:4000", fetch: async () => new Response(JSON.stringify(QUOTE), { status: 200 }) });
  listeners4[0]({ origin: "http://localhost:5173", source: opener4, data: { type: "BRIDGE_INIT", clientAttemptId: ATTEMPT_ID, items: [{ rxcui: "861007", quantity: 30 }] } });
  await new Promise((r) => setTimeout(r, 15));
  findAll(dom4.root, (n) => n.tag === "button" && n.textContent === "Cancel")[0].listeners.click[0]();
  assert.equal(posted4.some((p) => p.msg.type === "BRIDGE_CANCELLED" && p.msg.clientAttemptId === ATTEMPT_ID && p.origin === "http://localhost:5173"), true);
  assert.equal(win4.closed, true);

  // Post-submit unknown -> Close emits UNKNOWN_OUTCOME (never BRIDGE_CANCELLED)
  const dom5 = makeDom();
  const unkP = WriteWindow.start({ items: [{ rxcui: "861007", quantity: 30 }] }, {
    callerOrigin: "http://localhost:5173", win: topWin, doc: dom5.doc, root: dom5.root, apiBaseUrl: "http://localhost:4000",
    fetch: async (url) => (String(url).endsWith("/quotes") ? new Response(JSON.stringify(QUOTE), { status: 200 }) : Promise.reject(new Error("DROP"))),
  });
  await new Promise((r) => setTimeout(r, 15));
  findAll(dom5.root, (n) => n.attrs?.["data-field"] === "pin")[0].value = "1234";
  findAll(dom5.root, (n) => n.tag === "form")[0].listeners.submit[0]({ preventDefault() {} });
  await new Promise((r) => setTimeout(r, 15));
  findAll(dom5.root, (n) => n.tag === "button" && n.textContent === "Close Window")[0].listeners.click[0]();
  const unkRes = await unkP;
  assert.equal(unkRes.ok, false);
  assert.equal("errorCode" in unkRes && unkRes.errorCode, "UNKNOWN_OUTCOME");
});

test("resolveAllowedWriteCallerOrigins parameterizes HTTPS CareBasket origin and drops localhost", () => {
  const prod = resolveAllowedWriteCallerOrigins("https://carebasket.civic-health.org", { requireHttps: true });
  assert.deepEqual(prod, ["https://carebasket.civic-health.org"]);
  assert.equal(isAllowedCallerOrigin("https://carebasket.civic-health.org", prod), true);
  assert.equal(isAllowedCallerOrigin("http://localhost:5173", prod), false);
  assert.throws(() => resolveAllowedWriteCallerOrigins("*", { requireHttps: true }), /WILDCARD/);
  assert.throws(() => resolveAllowedWriteCallerOrigins("http://carebasket.civic-health.org", { requireHttps: true }), /NON_HTTPS/);
  assert.throws(() => resolveAllowedWriteCallerOrigins("", { requireHttps: true }), /REQUIRED_FOR_HTTPS/);
});
