import test from "node:test";
import assert from "node:assert/strict";
import { NihRxNormAdapter } from "../../src/infrastructure/external/nih-rxnorm.adapter.ts";
import { OpenFdaAdapter } from "../../src/infrastructure/external/open-fda.adapter.ts";

test("SLICE-M5-07 federal adapters trip 5-fail 30s circuit breaker on 429/timeout and recover in HALF_OPEN", async () => {
  let nowMs = Date.parse("2026-12-20T12:00:00.000Z");
  const clock = { now: () => new Date(nowMs), nowMs: () => nowMs };
  let calls = 0;
  let mode = "429";
  const fetchImpl = async (_u, init) => {
    calls += 1;
    if (mode === "timeout") {
      await new Promise((resolve, rej) => {
        const t = setTimeout(resolve, 200);
        init?.signal?.addEventListener("abort", () => { clearTimeout(t); rej(new Error("timeout")); }, { once: true });
      });
    }
    if (mode === "429") return new Response("rate limited", { status: 429 });
    return new Response(JSON.stringify({ results: [{ id: "ok" }] }), { status: 200, headers: { "content-type": "application/json" } });
  };

  const fda = new OpenFdaAdapter({ fetchImpl, clock, timeoutMs: 25 });
  for (let i = 0; i < 4; i += 1) assert.equal(await fda.lookupLabelByRxcui("617310"), null);
  mode = "timeout";
  assert.equal(await fda.lookupLabelByRxcui("617310"), null); // 5th failure via timeout -> OPEN
  assert.equal(calls, 5);
  assert.equal(fda.breaker.getState(clock.now()), "OPEN");

  // While OPEN, zero upstream fetches occur
  assert.equal(await fda.lookupLabelByRxcui("617310"), null);
  assert.equal(calls, 5);

  // Advance +30,001 ms -> HALF_OPEN -> probe succeeds -> CLOSED
  nowMs += 30_001;
  assert.equal(fda.breaker.getState(clock.now()), "HALF_OPEN");
  mode = "ok";
  const ok = await fda.lookupLabelByRxcui("617310");
  assert.deepEqual(ok, { results: [{ id: "ok" }] });
  assert.equal(fda.breaker.getState(clock.now()), "CLOSED");

  // NihRxNormAdapter rejects non-numeric rxcui without calling fetch
  const rx = new NihRxNormAdapter({ fetchImpl, clock, timeoutMs: 25 });
  const before = calls;
  assert.equal(await rx.lookupRelatedConcepts("../evil"), null);
  assert.equal(calls, before);
});
