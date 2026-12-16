import { z } from "zod";
import { hasUniqueStrings, RxCuiSchema, SafeRecordSchema, SafeUnknownSchema } from "./common.ts";
import { FplBracketSchema, InsuranceTierSchema } from "./drugs.ts";

export const MCP_PROTOCOL_VERSION = "2025-03-26" as const;

export const MCP_TOOL_NAMES = [
  "civicrx_lookup_equivalence",
  "civicrx_nadac_quote",
  "civicrx_match_subsidies",
] as const;

export const McpToolNameSchema = z.enum(MCP_TOOL_NAMES);
export const JsonRpcIdSchema = z.union([z.string().min(1).max(128), z.number().int()]);

export const JsonRpcRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: JsonRpcIdSchema.optional(),
  method: z.enum(["initialize", "notifications/initialized", "ping", "tools/list", "tools/call"]),
  params: SafeRecordSchema.optional(),
}).strict();

export const JsonRpcErrorSchema = z.object({
  code: z.number().int(),
  message: z.string().min(1).max(500),
  data: SafeUnknownSchema.optional(),
}).strict();

export const JsonRpcResponseSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: JsonRpcIdSchema.nullable(),
  result: SafeUnknownSchema.optional(),
  error: JsonRpcErrorSchema.optional(),
}).strict().refine(
  (v) => (v.result !== undefined) !== (v.error !== undefined),
  "JSON-RPC response must contain exactly one of result or error"
);

export const CivicRxLookupEquivalenceInputSchema = z.object({
  rxcuis: z.array(RxCuiSchema).min(1).max(15).refine(hasUniqueStrings, "Duplicate rxcui values are forbidden"),
}).strict();

export const CivicRxNadacQuoteInputSchema = z.object({
  items: z.array(z.object({
    rxcui: RxCuiSchema,
    quantity: z.union([z.literal(30), z.literal(60), z.literal(90)]).default(30),
  }).strict()).min(1).max(15).refine((arr) => hasUniqueStrings(arr.map((i) => i.rxcui)), "Duplicate rxcui items"),
}).strict();

export const CivicRxMatchSubsidiesInputSchema = z.object({
  rxcuis: z.array(RxCuiSchema).min(1).max(15).refine(hasUniqueStrings, "Duplicate rxcui values are forbidden"),
  fplBracket: FplBracketSchema,
  insuranceTier: InsuranceTierSchema,
}).strict();

export const McpToolCallParamsSchema = z.object({
  name: McpToolNameSchema,
  arguments: SafeRecordSchema.default({}),
}).strict();

export type McpToolName = z.infer<typeof McpToolNameSchema>;
export type JsonRpcRequest = z.infer<typeof JsonRpcRequestSchema>;
export type JsonRpcResponse = z.infer<typeof JsonRpcResponseSchema>;
export type CivicRxLookupEquivalenceInput = z.infer<typeof CivicRxLookupEquivalenceInputSchema>;
export type CivicRxNadacQuoteInput = z.infer<typeof CivicRxNadacQuoteInputSchema>;
export type CivicRxMatchSubsidiesInput = z.infer<typeof CivicRxMatchSubsidiesInputSchema>;
