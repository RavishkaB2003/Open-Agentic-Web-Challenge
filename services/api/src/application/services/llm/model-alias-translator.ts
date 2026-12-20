import { CANONICAL_LLM_MODEL } from "@carebasket/contracts/llm";
import { ValidationError } from "../../../domain/errors/domain-error.ts";

export interface ModelAliasConfig {
  primaryUpstreamModel?: string;
  backupUpstreamModel?: string;
}

export class ModelAliasTranslator {
  private readonly primaryUpstreamModel: string;
  private readonly backupUpstreamModel: string;

  constructor(config: ModelAliasConfig = {}) {
    this.primaryUpstreamModel = config.primaryUpstreamModel?.trim() || "qwen/qwen3.8-flash";
    this.backupUpstreamModel = config.backupUpstreamModel?.trim() || "google/gemini-2.5-flash";
  }

  translate(canonicalModel: string, target: "primary" | "backup" = "primary"): string {
    if (canonicalModel !== CANONICAL_LLM_MODEL) {
      throw new ValidationError(`Unsupported model "${canonicalModel}"; expected "${CANONICAL_LLM_MODEL}"`);
    }
    return target === "primary" ? this.primaryUpstreamModel : this.backupUpstreamModel;
  }
}
