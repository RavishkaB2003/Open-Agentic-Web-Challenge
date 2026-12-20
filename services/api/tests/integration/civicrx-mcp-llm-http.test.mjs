import assert from "node:assert/strict";
import test from "node:test";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { CANONICAL_LLM_MODEL } from "@carebasket/contracts/llm";
import { parseEnvConfig } from "../../src/config/env-config.ts";
import { mountCivicRxContainer } from "../../src/container/civicrx.ts";
import { createCoreContainer } from "../../src/container/core.ts";
import { mountLlmContainer } from "../../src/container/llm.ts";
import { runSeed } from "../../src/seeds/seed-runner.ts";

const ENV = parseEnvConfig({
  NODE_ENV: "test", MONGODB_URI: "mongodb://127.0.0.1:27017", MONGODB_DB: "cb_http_test",
  IP_HASH_PEPPER: "pepper-1234567890-abcdef", EDGE_PROXY_SECRET: "edge-secret-1234567890",
  DEMO_PHARMACIST_TOKEN: "pharm-token-1234567890", OTARI_API_KEY: "otari-key-12345", BACKUP_LLM_API_KEY: "backup-key-12345",
});
const enc = (s) => new TextEncoder().encode(s);
const DELTA = `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: "g", choices: [{ index: 0, delta: { content: "Hi" } }] })}\n\n`;
const LLM_BODY = JSON.stringify({ model: CANONICAL_LLM_MODEL, messages: [{ role: "user", content: "hi" }] });

test("Real Express 5 + MongoDB 7.0.14 integration: health, CivicRx, MCP, CORS, and LLM gateway", async () => {
  const replSet = await MongoMemoryReplSet.create({ binary: { version: "7.0.14" }, replSet: { count: 1 } });
  const client = new MongoClient(replSet.getUri());
  await client.connect();
  const db = client.db("cb_http_test");
  let llmFailBoth = false;
  const primaryClient = { providerName: "otari", isCircuitOpen: () => false, recordSuccess: () => {}, recordUpstreamFailure: () => {}, openCompletionStream: async () => { throw new Error("503"); } };
  const backupClient = {
    providerName: "backup_llm", isCircuitOpen: () => false, recordSuccess: () => {}, recordUpstreamFailure: () => {},
    openCompletionStream: async () => {
      if (llmFailBoth) throw new Error("503");
      return { statusCode: 200, close: () => {}, bodyStream: (async function* () { yield enc(DELTA); yield enc("data: [DONE]\n\n"); })() };
    },
  };
  const core = createCoreContainer({ env: ENV, db, logger: () => {}, llmPerMinuteCap: 3 });
  mountCivicRxContainer({ core, db, rxNormClient: { lookupRelatedConcepts: async () => ({ ok: true }), lookupByDrugName: async () => null }, openFdaClient: { lookupLabelByRxcui: async () => null } });
  mountLlmContainer({ core, env: ENV, primaryClient, backupClient, preDeltaTimeoutMs: 100 });
  core.mountErrorBoundary();
  const server = await new Promise((resolve) => { const s = core.app.listen(0, "127.0.0.1", () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const postJson = (path, body, extra = {}) => fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...extra }, body });
  try {
    assert.equal((await fetch(`${base}/api/health/live`)).status, 200);
    assert.equal((await fetch(`${base}/api/health/ready`)).status, 503);
    await runSeed(db);
    const ready = await fetch(`${base}/api/health/ready`);
    assert.equal(ready.status, 200);
    assert.equal((await ready.json()).checks.seededDrugCount, 44);

    assert.ok((await (await fetch(`${base}/api/civicrx/drugs?q=metformin`)).json()).items.length >= 1);
    const combo = await (await fetch(`${base}/api/civicrx/drugs/search?carePackId=cardio&allergyClass=STATIN`)).json();
    assert.ok(combo.items.length >= 1 && combo.items.every((d) => d.allergyClassTags.includes("STATIN")));
    assert.equal((await (await fetch(`${base}/api/civicrx/drugs/861007/equivalence`)).json()).sourceMode, "LIVE_ENRICHED");
    assert.equal((await (await fetch(`${base}/api/civicrx/drugs/861007/equivalence`)).json()).sourceMode, "CACHE_HIT");
    assert.equal((await postJson("/api/civicrx/subsidies/evaluate", JSON.stringify({ rxcuis: ["861007"], fplBracket: "FPL_UNDER_135", insuranceTier: "MEDICARE_PART_D", household_income: 22000 }))).status, 400);

    const mcpInit = await postJson("/mcp", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }), { "X-Edge-Proxy-Secret": ENV.EDGE_PROXY_SECRET, "X-Forwarded-Client-Ip": "198.51.100.10" });
    assert.equal(mcpInit.status, 200);
    assert.equal((await mcpInit.json()).result.protocolVersion, "2025-03-26");
    assert.equal((await postJson("/mcp", JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }))).status, 202);

    const opt = await fetch(`${base}/api/llm/v1/chat/completions`, { method: "OPTIONS", headers: { Origin: ENV.CAREBASKET_ORIGIN } });
    assert.equal(opt.status, 204);
    assert.match(opt.headers.get("access-control-allow-headers") ?? "", /Authorization/);
    const modelsOk = await fetch(`${base}/api/llm/v1/models`, { headers: { Origin: ENV.CAREBASKET_ORIGIN } });
    assert.equal(modelsOk.status, 200);
    assert.equal((await modelsOk.json()).data[0].id, CANONICAL_LLM_MODEL);
    assert.equal((await fetch(`${base}/api/llm/v1/models`)).status, 403);
    assert.equal((await fetch(`${base}/api/pharmacy/reservations`, { method: "OPTIONS", headers: { Origin: ENV.CAREBASKET_ORIGIN } })).status, 403);
    assert.equal((await fetch(`${base}/api/pharmacy/reservations/by-idempotency/123`, { method: "OPTIONS", headers: { Origin: ENV.CAREBASKET_ORIGIN } })).status, 204);
    assert.equal((await fetch(`${base}/api/pharmacy/quotes`, { method: "OPTIONS", headers: { Origin: "https://peer.example" } })).status, 204);
    assert.equal((await postJson("/api/llm/v1/chat/completions", "{}", { Origin: "https://evil.example" })).status, 403);
    const badJson = await postJson("/api/llm/v1/chat/completions", "{bad", { Origin: ENV.CAREBASKET_ORIGIN });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.headers.get("access-control-allow-origin"), ENV.CAREBASKET_ORIGIN);

    const authErr = await postJson("/api/llm/v1/chat/completions", LLM_BODY, { Origin: ENV.CAREBASKET_ORIGIN, Authorization: "Bearer nope" });
    assert.equal(authErr.status, 400);
    assert.equal((await authErr.json()).error.code, "UNEXPECTED_CLIENT_AUTH_HEADER");
    const sseRes = await postJson("/api/llm/v1/chat/completions", LLM_BODY, { Origin: ENV.CAREBASKET_ORIGIN });
    assert.equal(sseRes.status, 200);
    assert.equal(sseRes.headers.get("x-accel-buffering"), "no");
    assert.match(await sseRes.text(), /\[DONE\]/);
    llmFailBoth = true;
    const fail502 = await postJson("/api/llm/v1/chat/completions", LLM_BODY, { Origin: ENV.CAREBASKET_ORIGIN });
    assert.equal(fail502.status, 502);
    assert.equal(fail502.headers.get("access-control-allow-origin"), ENV.CAREBASKET_ORIGIN);
    const throttled = await postJson("/api/llm/v1/chat/completions", LLM_BODY, { Origin: ENV.CAREBASKET_ORIGIN, Authorization: "Bearer flood" });
    assert.equal(throttled.status, 429);
    assert.match(throttled.headers.get("content-type") ?? "", /text\/plain/);
  } finally {
    await new Promise((r) => server.close(r));
    await client.close();
    await replSet.stop();
  }
});
