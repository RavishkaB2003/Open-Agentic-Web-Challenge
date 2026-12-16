import test from "node:test";
import assert from "node:assert/strict";
import {
  CANONICAL_LLM_MODEL,
  CivicRxLookupEquivalenceInputSchema,
  ERROR_CODES,
  ErrorEnvelopeSchema,
  JsonRpcRequestSchema,
  JsonRpcResponseSchema,
  LlmChatCompletionRequestSchema,
  LlmSseDeltaChunkSchema,
  LlmStreamInterruptedEventSchema,
  MCP_PROTOCOL_VERSION,
  PharmacySseEventSchema,
  SanitizedCrusePresentationSchema,
  SignedPrivacyReceiptSchema,
  WebsiteActionResultSchema,
} from "../src/index.ts";

const UUID = "22222222-2222-4222-8222-222222222222";
const ISO = "2026-12-16T04:00:00Z";

test("compat: ErrorEnvelope supports all 18 canonical ErrorCodes and 409 currentResource", () => {
  assert.equal(ERROR_CODES.length, 18);
  for (const code of ERROR_CODES) {
    assert.equal(ErrorEnvelopeSchema.safeParse({ error: { code, message: "Test error", correlationId: UUID } }).success, true);
  }
  assert.equal(ErrorEnvelopeSchema.safeParse({
    error: {
      code: "OCC_VERSION_CONFLICT", message: "Version mismatch", correlationId: UUID,
      currentResource: { rxcui: "617310", version: 2, availableUnits: 240 },
    },
  }).success, true);
});

test("compat: MCP 2025-03-26 JSON-RPC (incl. ping) and CivicRx tool schemas validate cleanly", () => {
  assert.equal(MCP_PROTOCOL_VERSION, "2025-03-26");
  assert.equal(JsonRpcRequestSchema.safeParse({ jsonrpc: "2.0", id: 0, method: "ping" }).success, true);
  assert.equal(JsonRpcRequestSchema.safeParse({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "civicrx_lookup_equivalence" } }).success, true);
  assert.equal(JsonRpcResponseSchema.safeParse({ jsonrpc: "2.0", id: 1, result: { ok: true } }).success, true);
  assert.equal(JsonRpcResponseSchema.safeParse({ jsonrpc: "2.0", id: 1, result: {}, error: { code: -32600, message: "both" } }).success, false);
  assert.equal(CivicRxLookupEquivalenceInputSchema.safeParse({ rxcuis: ["617318"] }).success, true);
});

test("compat: OpenAI SSE delta, chat request caps, and stream-interrupted contracts", () => {
  assert.equal(CANONICAL_LLM_MODEL, "alibaba/qwen3.8-flash");
  assert.equal(LlmChatCompletionRequestSchema.safeParse({
    model: CANONICAL_LLM_MODEL, messages: [{ role: "user", content: "Compare Lipitor 20mg" }], max_tokens: 1200, stream: true,
  }).success, true);
  assert.equal(LlmChatCompletionRequestSchema.safeParse({
    model: CANONICAL_LLM_MODEL, messages: [{ role: "user", content: "x" }], max_tokens: 1201,
  }).success, false);
  assert.equal(LlmSseDeltaChunkSchema.safeParse({
    id: "chatcmpl-1", object: "chat.completion.chunk", created: 1765857600, model: CANONICAL_LLM_MODEL,
    choices: [{ index: 0, delta: { content: "Hi" }, finish_reason: null }],
  }).success, true);
  assert.equal(LlmStreamInterruptedEventSchema.safeParse({
    error: { code: "LLM_STREAM_INTERRUPTED", message: "Upstream ended early", correlationId: UUID },
  }).success, true);
});

test("compat: SSE streamEpoch-seq, CRUSE presentation, non-throwing actions, and RFC 8785 receipt", () => {
  assert.equal(PharmacySseEventSchema.safeParse({
    type: "inventory.updated", id: "ep01-42", rxcui: "617310", availableUnits: 330,
    inventoryVersion: 2, dispensingFeeCents: 400, ts: ISO,
  }).success, true);
  assert.equal(SanitizedCrusePresentationSchema.safeParse({
    nodes: [{ kind: "report", id: "r1", title: "Savings Summary", summary: "Save $206.40/mo", highlights: [{ label: "Monthly", value: "$7.60" }] }],
    strippedFieldCount: 0, blockedReasons: [],
  }).success, true);
  assert.equal(WebsiteActionResultSchema.safeParse({
    ok: false, errorCode: "SPECIALIST_WRITE_FORBIDDEN", message: "Read-only specialist cannot mutate basket",
  }).success, true);
  assert.equal(SignedPrivacyReceiptSchema.safeParse({
    schemaVersion: 1, generatedAtIso: ISO, zeroPiiConfirmed: true,
    ledgerEntries: [{
      seq: 1, timestampIso: ISO, destinationOrigin: "https://civicrx.carebasket.org",
      actionOrPeerName: "civicrx_lookup_equivalence", outboundPayload: "Check Lipitor 20mg",
      withheldSlyDataFields: ["householdIncomeUsd"], consentDecision: "ALLOW_ONCE",
    }],
    canonicalPreimageJson: '{"zeroPiiConfirmed":true}',
    sha256Digest: "a".repeat(64),
  }).success, true);
});
