import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createZustandActionAdapter, StoreBridgeRegistry } from "../src/action-adapter.ts";

test("ISO-02 / OPP-S3-002 action-adapter isolates per-invocation agent identity without throwing", async () => {
  StoreBridgeRegistry.clear();
  let state = { version: 1, writes: [] };
  StoreBridgeRegistry.register("carebasket", {
    getState: () => state,
    setState: (p) => { state = { ...state, ...(typeof p === "function" ? p(state) : p) }; },
  });
  const adapter = createZustandActionAdapter({
    storeName: "carebasket",
    frontAgentName: "carebasket_concierge",
    actions: [
      { name: "get_workspace_state", effect: "read", execute: ({ state: s }) => ({ ok: true, data: s.version }) },
      { name: "upsert_medication_basket", effect: "write", execute: async ({ store, input, invocationAgent }) => {
        await new Promise((r) => setTimeout(r, 15));
        store.setState?.((p) => ({ version: p.version + 1, writes: [...p.writes, `${invocationAgent}:${input}`] }));
        return { ok: true, data: store.getState().version };
      } },
    ],
  });
  const [concierge, specialist, readSpec] = await Promise.all([
    adapter.invoke("upsert_medication_basket", "617310", "carebasket_concierge"),
    adapter.invoke("upsert_medication_basket", "861007", "assistance_navigator"),
    adapter.invoke("get_workspace_state", undefined, "assistance_navigator"),
  ]);
  assert.equal(concierge.ok, true);
  assert.equal(specialist.ok, false);
  assert.equal(specialist.errorCode, "SPECIALIST_WRITE_FORBIDDEN");
  assert.equal(readSpec.ok, true);
  assert.deepEqual(state.writes, ["carebasket_concierge:617310"]);
});

test("OPP-S3-010 lightweight ./action-adapter imports zero privacy-firewall, contracts, or Engine modules", () => {
  const files = ["action-adapter.ts", "store-bridge-registry.ts", "specialist-write-guard.ts", "zustand-action-adapter.ts"];
  for (const f of files) {
    const src = fs.readFileSync(path.resolve(import.meta.dirname, "../src", f), "utf8");
    assert.ok(!/@carebasket\/(?:privacy-firewall|contracts)|zod|engine-boot|runtime\/index/i.test(src), `bloat import in ${f}`);
  }
});
