import assert from "node:assert/strict";
import test from "node:test";
import { PharmacySseEventSchema } from "@carebasket/contracts/pharmacy";
import { RateLimitExceededError } from "../../src/domain/errors/domain-error.ts";
import { SingleNodeSseBroker } from "../../src/infrastructure/sse/single-node-sse-broker.ts";

function makeSink(id, bufferedBytes = 0) {
  const frames = []; let ended = false; let onDisc = null;
  return {
    sink: { clientId: id, writeFrame: (c) => { frames.push(c); return true; }, getBufferedBytes: () => bufferedBytes, onClientDisconnect: (cb) => { onDisc = cb; }, end: () => { ended = true; } },
    setBuffered: (b) => { bufferedBytes = b; },
    disconnect: () => { onDisc?.(); },
    get frames() { return frames; }, get ended() { return ended; },
  };
}

test("SingleNodeSseBroker enforces <epoch>-<seq>, ring replay vs snapshot, 5/IP & global caps, heartbeats, and slow-socket eviction", async () => {
  let nowMs = Date.parse("2026-05-01T12:00:00Z");
  const clock = { now: () => new Date(nowMs), nowMs: () => nowMs };
  const broker = new SingleNodeSseBroker({
    clock, streamEpoch: "ep1234abcd", maxRingFrames: 3, maxPerIp: 2, maxGlobal: 3, maxBufferedBytes: 65_536, heartbeatIntervalMs: 25,
    loadSnapshot: async () => [],
  });
  try {
    const s1 = makeSink("c1");
    broker.subscribe(s1.sink, "ip1", null);
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(s1.frames.some((f) => f.includes("event: snapshot")));
    const snapJson = JSON.parse(s1.frames.find((f) => f.includes("event: snapshot")).split("data: ")[1]);
    PharmacySseEventSchema.parse(snapJson);

    for (let i = 1; i <= 4; i += 1) broker.publish("inventory.updated", { rxcui: "861007", availableUnits: 600 - i, inventoryVersion: i + 1, dispensingFeeCents: 400 });
    const invFrame = s1.frames.find((f) => f.includes("event: inventory.updated"));
    PharmacySseEventSchema.parse(JSON.parse(invFrame.split("data: ")[1]));

    // Resume from seq 2 -> replays seq 3 and 4 (ring holds 2,3,4)
    const sReplay = makeSink("c2");
    broker.subscribe(sReplay.sink, "ip1", "ep1234abcd-2");
    assert.equal(sReplay.frames.length, 2);
    assert.match(sReplay.frames[0], /id: ep1234abcd-3/);

    // 3rd connection from ip1 hits maxPerIp=2
    assert.throws(() => broker.subscribe(makeSink("c3").sink, "ip1", null), RateLimitExceededError);

    // Stale epoch triggers snapshot
    const sStale = makeSink("c4");
    broker.subscribe(sStale.sink, "ip2", "oldEpoch-1");
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(sStale.frames.some((f) => f.includes("event: snapshot")));

    // 4th total connection hits maxGlobal=3
    assert.throws(() => broker.subscribe(makeSink("c5").sink, "ip3", null), RateLimitExceededError);

    // Slow socket (> 65_536 bytes) evicted on next publish
    sStale.setBuffered(70_000);
    broker.publish("inventory.updated", { rxcui: "861007", availableUnits: 500, inventoryVersion: 6, dispensingFeeCents: 400 });
    assert.equal(sStale.ended, true);
    assert.equal(broker.getActiveClientCount(), 2);

    // Heartbeat received
    await new Promise((r) => setTimeout(r, 40));
    assert.ok(s1.frames.some((f) => f === ": heartbeat\n\n"));
  } finally { broker.closeAll(); }
});
