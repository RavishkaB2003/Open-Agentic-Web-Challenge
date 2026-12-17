import test from "node:test";
import assert from "node:assert/strict";
import { AgentWriteDiffGate } from "../src/agent-write-diff-gate.ts";

test("OPP-S3-005 / ISO-03 FIFO diff gate queues concurrent writes without overwriting and returns VISITOR_DECLINED_CHANGE", async () => {
  let state = { pendingDiffQueue: [] };
  const store = {
    getState: () => state,
    setState: (p) => { state = { ...state, ...(typeof p === "function" ? p(state) : p) }; },
  };
  const gate = new AgentWriteDiffGate(store);
  const settled = [];
  const p1 = gate.requestApproval({ diffId: "d1", actionName: "upsert_medication_basket", summary: "Add Lipitor", beforeSnapshot: [], afterSnapshot: ["617310"] }).then((r) => { settled.push(r.diffId); return r; });
  const p2 = gate.requestApproval({ diffId: "d2", actionName: "apply_generic_switch", summary: "Switch generic", beforeSnapshot: ["617310"], afterSnapshot: ["617318"] }).then((r) => { settled.push(r.diffId); return r; });

  assert.equal(state.pendingDiffQueue.length, 2);
  assert.equal(state.pendingDiffQueue[0].diffId, "d1");
  assert.equal(gate.commit("d2"), false); // out-of-order blocked
  assert.equal(gate.discard("d1"), true);
  assert.equal(state.pendingDiffQueue.length, 1);
  assert.equal(state.pendingDiffQueue[0].diffId, "d2");
  assert.equal(gate.commit("d2"), true);

  const [r1, r2] = await Promise.all([p1, p2]);
  assert.deepEqual(settled, ["d1", "d2"]);
  assert.equal(r1.ok, false);
  assert.equal(r1.errorCode, "VISITOR_DECLINED_CHANGE");
  assert.equal(r2.ok, true);
  assert.equal(state.pendingDiffQueue.length, 0);
});
