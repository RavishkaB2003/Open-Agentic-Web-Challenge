import { z } from "zod";

const HttpUrlSchema = z.string().url().refine((u) => {
  const p = new URL(u);
  return (p.protocol === "http:" || p.protocol === "https:") && !p.username && !p.password;
}, "Expected clean http(s) URL without credentials");

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  MONGODB_URI: z.string().min(10),
  MONGODB_DB: z.string().min(2).max(64).default("carebasket"),
  IP_HASH_PEPPER: z.string().min(16),
  EDGE_PROXY_SECRET: z.string().min(16),
  DEMO_PHARMACIST_TOKEN: z.string().min(16),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(3).default(1),
  CAREBASKET_ORIGIN: HttpUrlSchema.default("http://localhost:5173"),
  CIVICRX_ORIGIN: HttpUrlSchema.default("http://127.0.0.1:5174"),
  GREENLEAF_ORIGIN: HttpUrlSchema.default("http://127.0.0.1:5175"),
  OTARI_BASE_URL: HttpUrlSchema.default("https://api.otari.mozilla.org/v1"),
  OTARI_API_KEY: z.string().min(8),
  BACKUP_LLM_BASE_URL: HttpUrlSchema.default("https://openrouter.ai/api/v1"),
  BACKUP_LLM_API_KEY: z.string().min(8),
  BACKUP_LLM_MODEL_OVERRIDE: z.string().min(2).max(120).optional(),
  DAILY_LLM_BUDGET_USD_CENTS: z.coerce.number().int().min(10).max(100_000).default(500),
});

export type EnvConfig = z.infer<typeof EnvSchema> & {
  readonly ownedOrigins: ReadonlyArray<string>;
};

export function parseEnvConfig(raw: Record<string, string | undefined>): EnvConfig {
  const parsed = EnvSchema.parse(raw);
  const ownedOrigins = [
    new URL(parsed.CAREBASKET_ORIGIN).origin,
    new URL(parsed.CIVICRX_ORIGIN).origin,
    new URL(parsed.GREENLEAF_ORIGIN).origin,
  ];
  return { ...parsed, ownedOrigins };
}
