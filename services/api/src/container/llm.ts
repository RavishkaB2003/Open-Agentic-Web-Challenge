import type { ILlmProviderClient } from "../application/ports/external-clients.ts";
import { LlmGatewayService } from "../application/services/llm/llm-gateway.service.ts";
import { ModelAliasTranslator } from "../application/services/llm/model-alias-translator.ts";
import { SseLineFramer } from "../application/services/llm/sse-line-framer.ts";
import type { EnvConfig } from "../config/env-config.ts";
import { LlmGatewayController } from "../http/controllers/llm-gateway.controller.ts";
import { FailoverSseAdapter } from "../infrastructure/external/failover-sse.adapter.ts";
import { OtariSseAdapter } from "../infrastructure/external/otari-sse.adapter.ts";
import type { CoreContainer } from "./core.ts";

export interface LlmContainerOptions {
  core: CoreContainer;
  env: EnvConfig;
  primaryClient?: ILlmProviderClient;
  backupClient?: ILlmProviderClient;
  preDeltaTimeoutMs?: number;
  totalStreamTimeoutMs?: number;
}

export function mountLlmContainer(opts: LlmContainerOptions) {
  const primaryClient = opts.primaryClient ?? new OtariSseAdapter({ baseUrl: opts.env.OTARI_BASE_URL, apiKey: opts.env.OTARI_API_KEY });
  const backupClient = opts.backupClient ?? new FailoverSseAdapter({ baseUrl: opts.env.BACKUP_LLM_BASE_URL, apiKey: opts.env.BACKUP_LLM_API_KEY });
  const aliasTranslator = new ModelAliasTranslator({
    backupBaseUrl: opts.env.BACKUP_LLM_BASE_URL,
    backupUpstreamModel: opts.env.BACKUP_LLM_MODEL_OVERRIDE,
  });
  const lineFramer = new SseLineFramer();
  const llmGatewayService = new LlmGatewayService({
    primaryClient,
    backupClient,
    aliasTranslator,
    lineFramer,
    rateLimitRepo: opts.core.rateLimitRepo,
    clock: opts.core.clock,
    preDeltaTimeoutMs: opts.preDeltaTimeoutMs,
    totalStreamTimeoutMs: opts.totalStreamTimeoutMs,
  });
  const llmController = new LlmGatewayController(llmGatewayService);
  const { app, ipResolver, rateLimitGuard, authHeaderGate } = opts.core;
  app.get(
    "/api/llm/v1/models",
    ipResolver.resolve("llm"),
    rateLimitGuard.limitRoute("llm_models", 60, 60_000),
    authHeaderGate.rejectUnexpectedAuthOnLlm(),
    llmController.listModels
  );
  app.post(
    "/api/llm/v1/chat/completions",
    ipResolver.resolve("llm"),
    rateLimitGuard.limitLlmGateway(),
    authHeaderGate.rejectUnexpectedAuthOnLlm(),
    llmController.chatCompletions
  );
  return { primaryClient, backupClient, llmGatewayService };
}
