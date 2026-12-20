import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { CANONICAL_LLM_MODEL, LlmStreamInterruptedEventSchema } from "@carebasket/contracts/llm";
import { LlmGatewayService } from "../../src/application/services/llm/llm-gateway.service.ts";
import { ModelAliasTranslator } from "../../src/application/services/llm/model-alias-translator.ts";
import { SseLineFramer } from "../../src/application/services/llm/sse-line-framer.ts";
import { LlmUpstreamsUnavailableError } from "../../src/domain/errors/domain-error.ts";

const enc = (s) => new TextEncoder().encode(s);
const DELTA = (c) => `data: ${JSON.stringify({ id: "c1", object: "chat.completion.chunk", created: 1, model: "q", choices: [{ index: 0, delta: { content: c } }] })}\n\n`;
const REQ = { model: CANONICAL_LLM_MODEL, messages: [{ role: "user", content: "Compare metformin" }], stream: true };

function makeWriter() {
  let committed = false; let status = 0; let ended = false; const chunks = [];
  return {
    writer: { commitHeaders: (s) => { committed = true; status = s; }, writeChunk: (t) => { chunks.push(t); }, end: () => { ended = true; }, isCommitted: () => committed },
    get state() { return { committed, status, ended, text: chunks.join("") }; },
  };
}

function makeStubClient(name, streamFactory) {
  let failures = 0; let lastModel = ""; let lastMaxTokens = undefined;
  return {
    providerName: name, get failures() { return failures; }, get lastModel() { return lastModel; }, get lastMaxTokens() { return lastMaxTokens; },
    isCircuitOpen: () => failures >= 5,
    recordSuccess: () => { failures = 0; },
    recordUpstreamFailure: () => { failures += 1; },
    openCompletionStream: async (req, model, signal) => { lastModel = model; lastMaxTokens = req.maxTokens; return streamFactory(signal); },
  };
}

function makeDeps(primaryClient, backupClient, preDeltaTimeoutMs = 50, totalStreamTimeoutMs = 45_000) {
  const tokenCounts = new Map();
  const rateLimitRepo = {
    incrementDailyQuota: async () => ({ bucketKey: "", requestCount: 1, tokenCount: 0, windowResetAt: new Date() }),
    incrementLlmDailyTokens: async (k, d) => { tokenCounts.set(k, (tokenCounts.get(k) ?? 0) + d); return { bucketKey: k, requestCount: 0, tokenCount: tokenCounts.get(k), windowResetAt: new Date() }; },
    getDailyUsage: async () => null,
  };
  const clock = { now: () => new Date("2026-05-01T12:00:00Z"), nowMs: () => Date.parse("2026-05-01T12:00:00Z") };
  return { svc: new LlmGatewayService({ primaryClient, backupClient, aliasTranslator: new ModelAliasTranslator(), lineFramer: new SseLineFramer(), rateLimitRepo, clock, preDeltaTimeoutMs, totalStreamTimeoutMs }), tokenCounts };
}
test("LlmGatewayService fails over on : ping-only stall and accounts daily tokens", async () => {
  const primary = makeStubClient("otari", (signal) => ({
    statusCode: 200, close: () => {},
    bodyStream: (async function* () {
      yield enc(": ping\n\n");
      await new Promise((r) => { const t = setTimeout(r, 250); signal.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); });
    })(),
  }));
  const backup = makeStubClient("backup_llm", () => ({
    statusCode: 200, close: () => {},
    bodyStream: (async function* () { yield enc(": keepalive\n\n"); yield enc(DELTA("Backup OK")); yield enc("data: [DONE]\n\n"); })(),
  }));
  const { svc, tokenCounts } = makeDeps(primary, backup, 35);
  const w = makeWriter();
  await svc.streamChatCompletions({ request: REQ, correlationId: randomUUID(), callerIpHmac: "a".repeat(64) }, w.writer, new AbortController().signal);
  assert.equal(primary.lastModel, "alibaba/qwen3.8-flash");
  assert.equal(backup.lastModel, "qwen/qwen3.8-flash");
  assert.equal(primary.lastMaxTokens, 1200);
  assert.equal(new ModelAliasTranslator({ backupBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" }).translate(CANONICAL_LLM_MODEL, "backup"), "gemini-2.5-flash");
  assert.equal(primary.failures, 1);
  assert.equal(svc.llmFailoverRequests, 1);
  assert.equal(w.state.status, 200);
  assert.match(w.state.text, /Backup OK/);
  assert.ok((tokenCounts.get("llm:global:2026-05-01") ?? 0) > 0);
});

test("LlmGatewayService visitor disconnect does NOT trip Otari breaker", async () => {
  const ac = new AbortController();
  const primary = makeStubClient("otari", (signal) => ({
    statusCode: 200, close: () => {},
    bodyStream: (async function* () {
      await new Promise((_, rej) => { const t = setTimeout(() => rej(new Error("late")), 300); signal.addEventListener("abort", () => { clearTimeout(t); rej(new Error("aborted")); }, { once: true }); });
    })(),
  }));
  let backupCalled = false;
  const backup = makeStubClient("backup_llm", () => { backupCalled = true; throw new Error("unexpected"); });
  const { svc } = makeDeps(primary, backup, 200);
  const w = makeWriter();
  setTimeout(() => ac.abort(), 15);
  await svc.streamChatCompletions({ request: REQ, correlationId: randomUUID(), callerIpHmac: "b".repeat(64) }, w.writer, ac.signal);
  assert.equal(primary.failures, 0);
  assert.equal(backupCalled, false);
  assert.equal(w.state.committed, false);
});
test("LlmGatewayService returns pre-commit 502 on dual fail and emits LLM_STREAM_INTERRUPTED mid-stream", async () => {
  const failClient = (n) => makeStubClient(n, () => { throw new Error("503"); });
  const { svc: dualFailSvc } = makeDeps(failClient("otari"), failClient("backup_llm"));
  const w1 = makeWriter();
  await assert.rejects(() => dualFailSvc.streamChatCompletions({ request: REQ, correlationId: randomUUID(), callerIpHmac: "c".repeat(64) }, w1.writer, new AbortController().signal), LlmUpstreamsUnavailableError);
  assert.equal(w1.state.committed, false);
  const midDrop = makeStubClient("otari", () => ({ statusCode: 200, close: () => {}, bodyStream: (async function* () { yield enc(DELTA("Partial")); throw new Error("TCP reset"); })() }));
  const { svc: midSvc } = makeDeps(midDrop, failClient("backup_llm"));
  const w2 = makeWriter();
  await midSvc.streamChatCompletions({ request: REQ, correlationId: randomUUID(), callerIpHmac: "d".repeat(64) }, w2.writer, new AbortController().signal);
  assert.equal(w2.state.committed, true);
  const lines = w2.state.text.split("\n\n").filter(Boolean);
  LlmStreamInterruptedEventSchema.parse(JSON.parse(lines.find((l) => l.includes("LLM_STREAM_INTERRUPTED")).replace(/^data:\s*/, "")));
  assert.equal(lines[lines.length - 1], "data: [DONE]");

  const acPost = new AbortController();
  const postAbortClient = makeStubClient("otari", (sig) => ({
    statusCode: 200, close: () => {},
    bodyStream: (async function* () { yield enc(DELTA("Streamed before abort")); acPost.abort(); await new Promise((r) => { const t = setTimeout(r, 50); sig.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); }); })(),
  }));
  const { svc: postSvc, tokenCounts: postToks } = makeDeps(postAbortClient, failClient("backup_llm"), 50, 500);
  const w3 = makeWriter();
  await postSvc.streamChatCompletions({ request: REQ, correlationId: randomUUID(), callerIpHmac: "e".repeat(64) }, w3.writer, acPost.signal);
  assert.equal(postAbortClient.failures, 0);
  assert.ok((postToks.get("llm:global:2026-05-01") ?? 0) > 0);

  const totalStall = makeStubClient("otari", (sig) => ({
    statusCode: 200, close: () => {},
    bodyStream: (async function* () { yield enc(DELTA("Start")); await new Promise((r) => { const t = setTimeout(r, 200); sig.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); }); })(),
  }));
  const { svc: deadlineSvc } = makeDeps(totalStall, failClient("backup_llm"), 100, 30);
  const w4 = makeWriter();
  await deadlineSvc.streamChatCompletions({ request: REQ, correlationId: randomUUID(), callerIpHmac: "f".repeat(64) }, w4.writer, new AbortController().signal);
  assert.match(w4.state.text, /LLM_STREAM_INTERRUPTED/);
});
