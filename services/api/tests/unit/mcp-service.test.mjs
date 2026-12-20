import assert from "node:assert/strict";
import test from "node:test";
import { JsonRpcResponseSchema, MCP_PROTOCOL_VERSION } from "@carebasket/contracts/mcp";
import { DrugCatalogService } from "../../src/application/services/civicrx/drug-catalog.service.ts";
import { McpJsonRpcService } from "../../src/application/services/civicrx/mcp-json-rpc.service.ts";
import { SubsidyMatcherService } from "../../src/application/services/civicrx/subsidy-matcher.service.ts";
import { createInMemoryCivicRxRepos } from "../doubles/in-memory-civicrx-repos.mjs";

function makeMcpService(enrichment = null) {
  const repos = createInMemoryCivicRxRepos();
  const clock = { now: () => new Date("2026-05-01T00:00:00Z"), nowMs: () => Date.parse("2026-05-01T00:00:00Z") };
  const drugCatalogService = new DrugCatalogService({
    drugRepo: repos.drugRepo,
    rxCacheRepo: repos.rxCacheRepo,
    rxNormClient: { lookupRelatedConcepts: async () => enrichment, lookupByDrugName: async () => null },
    openFdaClient: { lookupLabelByRxcui: async () => null },
    clock,
  });
  const subsidyMatcherService = new SubsidyMatcherService({ drugRepo: repos.drugRepo, assistanceRepo: repos.assistanceRepo });
  return { mcp: new McpJsonRpcService({ drugCatalogService, subsidyMatcherService }), drugCatalogService };
}

test("McpJsonRpcService supports initialize, notifications/initialized, ping, and tools/list", async () => {
  const { mcp } = makeMcpService();
  const init = await mcp.handleMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
  assert.equal(init.httpStatus, 200);
  JsonRpcResponseSchema.parse(init.body);
  assert.equal(init.body.result.protocolVersion, MCP_PROTOCOL_VERSION);

  const notif = await mcp.handleMessage({ jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(notif.httpStatus, 202);
  assert.equal(notif.body, null);

  const ping = await mcp.handleMessage({ jsonrpc: "2.0", id: "p-1", method: "ping" });
  assert.equal(ping.httpStatus, 200);
  assert.deepEqual(ping.body.result, {});

  const list = await mcp.handleMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(list.body.result.tools.map((t) => t.name), [
    "civicrx_lookup_equivalence",
    "civicrx_nadac_quote",
    "civicrx_match_subsidies",
  ]);
});

test("McpJsonRpcService executes all 3 tools and handles errors safely", async () => {
  const { mcp, drugCatalogService } = makeMcpService({ conceptGroup: [] });

  const eq1 = await mcp.handleMessage({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "civicrx_lookup_equivalence", arguments: { rxcuis: ["861007"] } } });
  assert.equal(eq1.body.result.structuredContent.results[0].sourceMode, "LIVE_ENRICHED");

  const eq2 = await mcp.handleMessage({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "civicrx_lookup_equivalence", arguments: { rxcuis: ["861007"] } } });
  assert.equal(eq2.body.result.structuredContent.results[0].sourceMode, "CACHE_HIT");
  assert.equal(drugCatalogService.rxCacheHitCount, 1);

  const quote = await mcp.handleMessage({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "civicrx_nadac_quote", arguments: { items: [{ rxcui: "861007", quantity: 30 }] } } });
  assert.ok(quote.body.result.structuredContent.totalNadacCents > 0);

  const sub = await mcp.handleMessage({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "civicrx_match_subsidies", arguments: { rxcuis: ["861007"], fplBracket: "FPL_UNDER_135", insuranceTier: "MEDICARE_PART_D" } } });
  assert.ok(sub.body.result.structuredContent.matches.length >= 1);

  const badIncome = await mcp.handleMessage({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "civicrx_match_subsidies", arguments: { rxcuis: ["861007"], fplBracket: "FPL_UNDER_135", insuranceTier: "MEDICARE_PART_D", household_income: 12000 } } });
  assert.equal(badIncome.body.error.code, -32602);

  const missing = await mcp.handleMessage({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "civicrx_lookup_equivalence", arguments: { rxcuis: ["99999999"] } } });
  assert.equal(missing.body.result.isError, true);

  const unknown = await mcp.handleMessage({ jsonrpc: "2.0", id: 9, method: "tools/unknown" });
  assert.equal(unknown.body.error.code, -32601);
});
