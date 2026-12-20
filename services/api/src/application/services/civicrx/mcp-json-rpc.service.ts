import {
  CivicRxLookupEquivalenceInputSchema, CivicRxMatchSubsidiesInputSchema, CivicRxNadacQuoteInputSchema,
  JsonRpcIdSchema, JsonRpcRequestSchema, MCP_PROTOCOL_VERSION, McpToolCallParamsSchema, type JsonRpcResponse,
} from "@carebasket/contracts/mcp";
import { DomainError } from "../../../domain/errors/domain-error.ts";
import type { DrugCatalogService } from "./drug-catalog.service.ts";
import type { SubsidyMatcherService } from "./subsidy-matcher.service.ts";

export interface McpDispatchResult { httpStatus: 200 | 202; body: JsonRpcResponse | null; }

const TOOL_CATALOG = [
  {
    name: "civicrx_lookup_equivalence",
    description: "Look up Orange Book therapeutic equivalence and NADAC pricing for RxCUI list.",
    inputSchema: { type: "object", additionalProperties: false, required: ["rxcuis"], properties: { rxcuis: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 15 } } },
  },
  {
    name: "civicrx_nadac_quote",
    description: "Compute federal NADAC vs typical retail price quote for 30/60/90-day fills.",
    inputSchema: { type: "object", additionalProperties: false, required: ["items"], properties: { items: { type: "array", minItems: 1, maxItems: 15, items: { type: "object", required: ["rxcui"], properties: { rxcui: { type: "string" }, quantity: { type: "integer", enum: [30, 60, 90] } } } } } },
  },
  {
    name: "civicrx_match_subsidies",
    description: "Match Medicare LIS, State SPAP, and manufacturer PAP rules using coarse FPL bracket and insurance tier.",
    inputSchema: { type: "object", additionalProperties: false, required: ["rxcuis", "fplBracket", "insuranceTier"], properties: { rxcuis: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 15 }, fplBracket: { type: "string" }, insuranceTier: { type: "string" } } },
  },
] as const;

const KNOWN_METHODS = new Set(["initialize", "notifications/initialized", "ping", "tools/list", "tools/call"]);
const rpcError = (id: string | number | null, code: number, message: string): McpDispatchResult =>
  ({ httpStatus: 200, body: { jsonrpc: "2.0", id, error: { code, message } } });
const rpcToolOk = (id: string | number | null, structuredContent: Record<string, unknown>): McpDispatchResult =>
  ({ httpStatus: 200, body: { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent } } });

export class McpJsonRpcService {
  private readonly drugCatalogService: DrugCatalogService;
  private readonly subsidyMatcherService: SubsidyMatcherService;

  constructor(deps: { drugCatalogService: DrugCatalogService; subsidyMatcherService: SubsidyMatcherService }) {
    this.drugCatalogService = deps.drugCatalogService;
    this.subsidyMatcherService = deps.subsidyMatcherService;
  }

  async handleMessage(rawPayload: unknown): Promise<McpDispatchResult> {
    const rawObj = rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload) ? (rawPayload as Record<string, unknown>) : null;
    const idRes = rawObj ? JsonRpcIdSchema.safeParse(rawObj.id) : null;
    const id: string | number | null = idRes?.success ? idRes.data : null;
    if (rawObj && rawObj.jsonrpc === "2.0" && typeof rawObj.method === "string" && !KNOWN_METHODS.has(rawObj.method)) {
      return rpcError(id, -32601, "Method not found");
    }
    const parsed = JsonRpcRequestSchema.safeParse(rawPayload);
    if (!parsed.success) return rpcError(id, -32600, "Invalid JSON-RPC 2.0 request");
    const req = parsed.data;
    if (req.method === "notifications/initialized") return { httpStatus: 202, body: null };
    if (req.id === undefined) return rpcError(null, -32600, "Request id is required");
    if (req.method === "initialize") {
      return {
        httpStatus: 200,
        body: { jsonrpc: "2.0", id: req.id, result: { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "civicrx-commons-mcp", version: "0.1.0" } } },
      };
    }
    if (req.method === "ping") return { httpStatus: 200, body: { jsonrpc: "2.0", id: req.id, result: {} } };
    if (req.method === "tools/list") return { httpStatus: 200, body: { jsonrpc: "2.0", id: req.id, result: { tools: TOOL_CATALOG } } };
    const callParsed = McpToolCallParamsSchema.safeParse(req.params ?? {});
    if (!callParsed.success) return rpcError(req.id, -32602, "Invalid tools/call parameters");
    return this.executeTool(req.id, callParsed.data.name, callParsed.data.arguments);
  }

  private async executeTool(id: string | number, name: string, args: Record<string, unknown>): Promise<McpDispatchResult> {
    try {
      if (name === "civicrx_lookup_equivalence") {
        const p = CivicRxLookupEquivalenceInputSchema.safeParse(args);
        if (!p.success) return rpcError(id, -32602, "Invalid arguments for civicrx_lookup_equivalence");
        const results = await Promise.all(p.data.rxcuis.map((r) => this.drugCatalogService.lookupEquivalence(r)));
        return rpcToolOk(id, { results });
      }
      if (name === "civicrx_nadac_quote") {
        const p = CivicRxNadacQuoteInputSchema.safeParse(args);
        if (!p.success) return rpcError(id, -32602, "Invalid arguments for civicrx_nadac_quote");
        return rpcToolOk(id, await this.drugCatalogService.computeNadacQuote(p.data.items));
      }
      const p = CivicRxMatchSubsidiesInputSchema.safeParse(args);
      if (!p.success) return rpcError(id, -32602, "Invalid arguments for civicrx_match_subsidies");
      return rpcToolOk(id, (await this.subsidyMatcherService.evaluate(p.data)) as unknown as Record<string, unknown>);
    } catch (err) {
      if (err instanceof DomainError) {
        return { httpStatus: 200, body: { jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: `${err.code}: ${err.message}` }] } } };
      }
      return rpcError(id, -32603, "Internal MCP tool execution error");
    }
  }
}
