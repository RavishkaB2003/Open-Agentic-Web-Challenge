import { CANONICAL_LLM_MODEL } from "@carebasket/contracts/llm";
import { ValidationError } from "../../../domain/errors/domain-error.ts";

export interface ModelAliasConfig {
  primaryUpstreamModel?: string;
  backupUpstreamModel?: string;
  backupBaseUrl?: string;
}

function defaultBackupModelForUrl(backupBaseUrl?: string): string {
  if (backupBaseUrl) {
    try {
      if (new URL(backupBaseUrl).hostname.includes("generativelanguage.googleapis.com")) {
        return "gemini-2.5-flash";
      }
    } catch { /* fall through to OpenRouter default */ }
  }
  return "qwen/qwen3.8-flash";
}

export class ModelAliasTranslator {
  private readonly primaryUpstreamModel: string;
  private readonly backupUpstreamModel: string;

  constructor(config: ModelAliasConfig = {}) {
    this.primaryUpstreamModel = config.primaryUpstreamModel?.trim() || CANONICAL_LLM_MODEL;
    this.backupUpstreamModel = config.backupUpstreamModel?.trim() || defaultBackupModelForUrl(config.backupBaseUrl);
  }

  translate(canonicalModel: string, target: "primary" | "backup" = "primary"): string {
    if (canonicalModel !== CANONICAL_LLM_MODEL) {
      throw new ValidationError(`Unsupported model "${canonicalModel}"; expected "${CANONICAL_LLM_MODEL}"`);
    }
    return target === "primary" ? this.primaryUpstreamModel : this.backupUpstreamModel;
  }
}
