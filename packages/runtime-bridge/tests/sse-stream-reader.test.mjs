import assert from "node:assert/strict";
import test from "node:test";
import { readOpenAiSseStream } from "../src/sse-stream-reader.ts";

test("readOpenAiSseStream parses deltas, flushes trailing lines, and flags LLM_STREAM_INTERRUPTED", async () => {
  const enc = new TextEncoder();
  const s1 = new ReadableStream({
    start(c) {
      c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Hello "}}]}\n'));
      c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"world"}}]}'));
      c.close();
    },
  });
  let latest = "";
  const r1 = await readOpenAiSseStream(s1, (t) => { latest = t; });
  assert.equal(r1.text, "Hello world");
  assert.equal(r1.interrupted, false);
  assert.equal(latest, "Hello world");

  const s2 = new ReadableStream({
    start(c) {
      c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Partial"}}]}\n\n'));
      c.enqueue(enc.encode('data: {"error":{"code":"LLM_STREAM_INTERRUPTED","message":"Upstream reset"}}\n\n'));
      c.close();
    },
  });
  const r2 = await readOpenAiSseStream(s2);
  assert.equal(r2.text, "Partial");
  assert.equal(r2.interrupted, true);
});
