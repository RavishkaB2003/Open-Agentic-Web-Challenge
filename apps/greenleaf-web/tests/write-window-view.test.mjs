import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatUsd, WriteWindowView } from "../src/bridge/write-window-view.ts";

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function createFakeDom() {
  const mk = (tag) => {
    const node = {
      tag, className: "", textContent: null, value: "", disabled: false, attrs: {}, children: [], listeners: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(ev, fn) { (this.listeners[ev] ??= []).push(fn); },
      replaceChildren(...ns) { this.children = [...ns]; },
    };
    return node;
  };
  return { doc: { createElement: mk }, root: mk("main") };
}

function findAll(node, pred, acc = []) {
  if (pred(node)) acc.push(node);
  for (const c of node.children ?? []) findAll(c, pred, acc);
  return acc;
}

const QUOTE = {
  pharmacyId: "greenleaf-001", quotedAt: "2026-12-22T10:00:00.000Z", totalCents: 520,
  lines: [{ rxcui: "861007", displayName: "Metformin 500mg", quantity: 30, unitNadacCents: 4, dispensingFeeCents: 400, lineTotalCents: 520, availableUnits: 90, inStock: true, inventoryVersion: 2 }],
};

test("write-window-view source contains zero innerHTML or insertAdjacentHTML (BND-04)", () => {
  const src = fs.readFileSync(path.join(APP_ROOT, "src/bridge/write-window-view.ts"), "utf8");
  assert.doesNotMatch(src, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

test("renderQuoteForm renders PIN input, locked total, and submits cleanly without innerHTML", () => {
  const { doc, root } = createFakeDom();
  let submitted = null; let cancelled = false;
  const view = new WriteWindowView(doc, root, {
    onConfirm: (pin, init) => { submitted = { pin, init }; },
    onCancel: () => { cancelled = true; },
    onCheckStatus: () => undefined, onDone: () => undefined,
  });
  view.renderQuoteForm(QUOTE);
  assert.equal(formatUsd(520), "$5.20");
  const pinInput = findAll(root, (n) => n.attrs?.["data-field"] === "pin")[0];
  const initInput = findAll(root, (n) => n.attrs?.["data-field"] === "initials")[0];
  assert.equal(pinInput.attrs.type, "password");
  assert.equal(pinInput.attrs.inputmode, "numeric");
  pinInput.value = "4821"; initInput.value = "rk";
  const form = findAll(root, (n) => n.tag === "form")[0];
  form.listeners.submit[0]({ preventDefault() {} });
  assert.deepEqual(submitted, { pin: "4821", init: "RK" });
  const cancelBtn = findAll(root, (n) => n.tag === "button" && n.textContent === "Cancel")[0];
  cancelBtn.listeners.click[0]();
  assert.equal(cancelled, true);
});

test("renderUnknownOutcome wires Check Hold Status and renderReceipt displays codes", () => {
  const { doc, root } = createFakeDom();
  let checked = false;
  const view = new WriteWindowView(doc, root, {
    onConfirm: () => undefined, onCancel: () => undefined, onCheckStatus: () => { checked = true; }, onDone: () => undefined,
  });
  view.renderUnknownOutcome("11111111-1111-4111-8111-111111111111", "Network dropped.");
  const checkBtn = findAll(root, (n) => n.tag === "button" && n.textContent === "Check Hold Status")[0];
  checkBtn.listeners.click[0]();
  assert.equal(checked, true);
  view.renderReceipt({
    reservationCode: "GL-8492K7MP", maskedCode: "GL-****MP", boardEntryId: "22222222-2222-4222-8222-222222222222",
    clientAttemptId: "11111111-1111-4111-8111-111111111111", pharmacyId: "greenleaf-001", status: "RESERVED",
    counterInitials: null, lineItems: [{ rxcui: "861007", displayName: "Metformin 500mg", quantity: 30, unitNadacCents: 4, dispensingFeeCents: 400, lineTotalCents: 520 }],
    lockedTotalCents: 520, version: 1, createdAt: "2026-12-22T10:01:00.000Z", expiresAt: "2026-12-23T10:01:00.000Z",
  });
  assert.ok(findAll(root, (n) => (n.textContent ?? "").includes("GL-8492K7MP")).length === 1);
});
