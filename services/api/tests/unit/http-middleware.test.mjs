import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { correlationIdMiddleware } from "../../src/http/middleware/correlation-id.middleware.ts";
import { createHelmetSecurityMiddleware } from "../../src/http/middleware/helmet-security.middleware.ts";
import { GlobalCorsMiddleware } from "../../src/http/middleware/global-cors.middleware.ts";
import { noSqlGuardMiddleware } from "../../src/http/middleware/nosql-guard.middleware.ts";
import { EdgeProxyIpResolver } from "../../src/http/middleware/edge-proxy-ip-resolver.ts";
import { AuthHeaderGate } from "../../src/http/middleware/auth-header-gate.ts";
import { RateLimitGuard } from "../../src/http/middleware/rate-limit.guard.ts";
import { ErrorBoundaryMiddleware } from "../../src/http/middleware/error-boundary.middleware.ts";

test("SLICE-M5-05 RateLimitGuard precedes AuthHeaderGate, CORS on 400/413/429, /mcp secret IP isolation, and NoSQL guard", async () => {
  const clock = { now: () => new Date("2026-12-20T12:00:00.000Z"), nowMs: () => Date.parse("2026-12-20T12:00:00.000Z") };
  const logs = [];
  const memBuckets = new Map();
  const rlRepo = {
    async getDailyUsage(k) { return memBuckets.get(k) ?? null; },
    async incrementDailyQuota(k) { const cur = memBuckets.get(k) ?? { bucketKey: k, requestCount: 0, tokenCount: 0, windowResetAt: clock.now() }; cur.requestCount += 1; memBuckets.set(k, cur); return cur; },
    async incrementLlmDailyTokens(k, d) { const cur = memBuckets.get(k) ?? { bucketKey: k, requestCount: 0, tokenCount: 0, windowResetAt: clock.now() }; cur.tokenCount += d; memBuckets.set(k, cur); return cur; },
  };
  const cors = new GlobalCorsMiddleware({ carebasketOrigin: "http://localhost:5173", civicrxOrigin: "http://127.0.0.1:5174", greenleafOrigin: "http://127.0.0.1:5175" });
  const ipResolver = new EdgeProxyIpResolver({ edgeProxySecret: "edge-secret-1234567890", ipHashPepper: "pepper-1234567890", clock });
  const authGate = new AuthHeaderGate("pharm-token-1234567890");
  const rlGuard = new RateLimitGuard({ rateLimitRepo: rlRepo, clock, llmPerMinuteCap: 2 });
  const errBoundary = new ErrorBoundaryMiddleware((rec) => logs.push(rec));

  const app = express();
  app.use(correlationIdMiddleware, createHelmetSecurityMiddleware());
  app.use("/api/llm/v1", cors.forPolicy("OWNED_ORIGINS"));
  app.use("/mcp", cors.forPolicy("WILDCARD"));
  app.use(express.json({ limit: "64kb" }), noSqlGuardMiddleware);
  app.post("/api/llm/v1/chat/completions", ipResolver.resolve("llm"), rlGuard.limitLlmGateway(), authGate.rejectUnexpectedAuthOnLlm(), (_req, res) => res.json({ ok: true }));
  app.post("/mcp", ipResolver.resolve("mcp"), (req, res) => res.json({ ipHmac: req.ctx?.callerIpHmac }));
  app.use(errBoundary.handle);

  const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // 1. OPTIONS allows Authorization from owned origin; evil origin gets 403
    const optOk = await fetch(`${base}/api/llm/v1/chat/completions`, { method: "OPTIONS", headers: { Origin: "http://localhost:5173" } });
    assert.equal(optOk.status, 204);
    assert.match(optOk.headers.get("access-control-allow-headers") ?? "", /Authorization/);
    assert.match(optOk.headers.get("access-control-allow-methods") ?? "", /GET/);
    assert.equal((await fetch(`${base}/api/llm/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 403);
    const mcpOpt = await fetch(`${base}/mcp`, { method: "OPTIONS" });
    assert.match(mcpOpt.headers.get("access-control-allow-headers") ?? "", /Mcp-Session-Id/);
    const evilRes = await fetch(`${base}/api/llm/v1/chat/completions`, { method: "POST", headers: { Origin: "https://evil.example", "content-type": "application/json" }, body: "{}" });
    assert.equal(evilRes.status, 403);

    // 2. Authorization flood hits 400 x2 then 429 text/plain (RateLimitGuard runs BEFORE AuthHeaderGate!) with CORS intact
    for (let i = 0; i < 2; i += 1) {
      const r = await fetch(`${base}/api/llm/v1/chat/completions`, { method: "POST", headers: { Origin: "http://localhost:5173", Authorization: "Bearer leak", "content-type": "application/json" }, body: "{}" });
      assert.equal(r.status, 400);
      assert.equal((await r.json()).error.code, "UNEXPECTED_CLIENT_AUTH_HEADER");
    }
    const r429 = await fetch(`${base}/api/llm/v1/chat/completions`, { method: "POST", headers: { Origin: "http://localhost:5173", Authorization: "Bearer leak", "content-type": "application/json" }, body: "{}" });
    assert.equal(r429.status, 429);
    assert.match(r429.headers.get("content-type") ?? "", /text\/plain/);
    assert.equal(r429.headers.get("access-control-allow-origin"), "http://localhost:5173");

    // 3. ISO-13 spoofed X-Forwarded-Client-Ip ignored without secret, honored with valid secret
    const mcpSpoof = await (await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-client-ip": "203.0.113.99" }, body: "{}" })).json();
    const mcpTrusted = await (await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json", "x-edge-proxy-secret": "edge-secret-1234567890", "x-forwarded-client-ip": "203.0.113.99" }, body: "{}" })).json();
    assert.equal(mcpSpoof.ipHmac, ipResolver.hashIpForDay("127.0.0.1"));
    assert.equal(mcpTrusted.ipHmac, ipResolver.hashIpForDay("203.0.113.99"));

    // 4. NoSQL guard (400), malformed JSON (400), and >64KB body (413) preserve CORS & safe logs
    const rNoSql = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"$ne":1}' });
    assert.equal(rNoSql.status, 400);
    const rBadJson = await fetch(`${base}/api/llm/v1/chat/completions`, { method: "POST", headers: { Origin: "http://localhost:5173", "content-type": "application/json" }, body: "{bad" });
    assert.equal(rBadJson.status, 400);
    assert.equal(rBadJson.headers.get("access-control-allow-origin"), "http://localhost:5173");
    const r413 = await fetch(`${base}/api/llm/v1/chat/completions`, { method: "POST", headers: { Origin: "http://localhost:5173", "content-type": "application/json" }, body: JSON.stringify({ pad: "x".repeat(70_000) }) });
    assert.equal(r413.status, 413);
    assert.equal(r413.headers.get("access-control-allow-origin"), "http://localhost:5173");
    assert.ok(logs.every((l) => !JSON.stringify(l).includes("Bearer")));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
