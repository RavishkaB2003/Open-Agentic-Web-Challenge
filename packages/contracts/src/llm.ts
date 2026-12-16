import { z } from "zod";
import { SafeRecordSchema, UuidV4Schema } from "./common.ts";

export const CANONICAL_LLM_MODEL = "alibaba/qwen3.8-flash" as const;
export const MAX_LLM_MESSAGES = 32 as const;
export const MAX_LLM_TOKENS = 1200 as const;

export const LlmRoleSchema = z.enum(["system", "user", "assistant", "tool"]);

export const LlmToolCallSchema = z.object({
  id: z.string().min(1).max(128),
  type: z.literal("function"),
  function: z.object({
    name: z.string().min(1).max(128),
    arguments: z.string().max(16_384),
  }).strict(),
}).strict();

export const LlmMessageSchema = z.object({
  role: LlmRoleSchema,
  content: z.string().max(16_384).nullable().optional(),
  name: z.string().min(1).max(128).optional(),
  tool_call_id: z.string().min(1).max(128).optional(),
  tool_calls: z.array(LlmToolCallSchema).max(16).optional(),
}).strict();

export const LlmChatCompletionRequestSchema = z.object({
  model: z.literal(CANONICAL_LLM_MODEL),
  messages: z.array(LlmMessageSchema).min(1).max(MAX_LLM_MESSAGES),
  stream: z.boolean().optional(),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().min(1).max(MAX_LLM_TOKENS).optional(),
  tools: z.array(SafeRecordSchema).max(32).optional(),
  tool_choice: z.union([z.string().max(64), SafeRecordSchema]).optional(),
}).strict();

export const ModelAliasMapSchema = z.object({
  canonicalModel: z.literal(CANONICAL_LLM_MODEL),
  primaryUpstreamModel: z.string().min(2).max(120),
  backupUpstreamModel: z.string().min(2).max(120),
}).strict();

export const LlmSseDeltaChunkSchema = z.object({
  id: z.string().min(1).max(128),
  object: z.literal("chat.completion.chunk"),
  created: z.number().int().min(0),
  model: z.string().min(1).max(120),
  choices: z.array(z.object({
    index: z.number().int().min(0),
    delta: z.object({
      role: LlmRoleSchema.optional(),
      content: z.string().nullable().optional(),
      tool_calls: z.array(SafeRecordSchema).optional(),
    }).strict(),
    finish_reason: z.enum(["stop", "length", "tool_calls", "content_filter"]).nullable().optional(),
  }).strict()).min(1),
}).strict();

export const LlmStreamInterruptedEventSchema = z.object({
  error: z.object({
    code: z.literal("LLM_STREAM_INTERRUPTED"),
    message: z.string().min(1).max(300),
    correlationId: UuidV4Schema,
  }).strict(),
}).strict();

export type LlmChatCompletionRequest = z.infer<typeof LlmChatCompletionRequestSchema>;
export type ModelAliasMap = z.infer<typeof ModelAliasMapSchema>;
export type LlmSseDeltaChunk = z.infer<typeof LlmSseDeltaChunkSchema>;
export type LlmStreamInterruptedEvent = z.infer<typeof LlmStreamInterruptedEventSchema>;
