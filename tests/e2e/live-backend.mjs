import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { parseEnvConfig } from "../../services/api/src/config/env-config.ts";
import { ApiContainer } from "../../services/api/src/container.ts";
import { runSeed } from "../../services/api/src/seeds/seed-runner.ts";
import { syncAllRuntimes } from "../../scripts/sync-runtime.mjs";

const PORT = Number(process.env.E2E_API_PORT ?? "4100");
const ENV = parseEnvConfig({
  NODE_ENV: "test",
  PORT: String(PORT),
  MONGODB_URI: "mongodb://127.0.0.1:27017",
  MONGODB_DB: "carebasket_e2e",
  IP_HASH_PEPPER: "e2e-pepper-1234567890-abcdef",
  EDGE_PROXY_SECRET: "e2e-edge-secret-1234567890",
  DEMO_PHARMACIST_TOKEN: "e2e-pharmacist-override-2026",
  CAREBASKET_ORIGIN: "http://localhost:5173",
  CIVICRX_ORIGIN: "http://127.0.0.1:5174",
  GREENLEAF_ORIGIN: "http://[::1]:5175",
  OTARI_API_KEY: "e2e-otari-key-12345",
  BACKUP_LLM_API_KEY: "e2e-backup-key-12345",
});

async function main() {
  syncAllRuntimes(process.cwd());
  const replSet = await MongoMemoryReplSet.create({
    binary: { version: "7.0.14" },
    replSet: { count: 1 },
  });
  const client = new MongoClient(replSet.getUri(), { maxPoolSize: 10 });
  await client.connect();
  await runSeed(client.db(ENV.MONGODB_DB));
  const container = ApiContainer.create(ENV, client, {
    pharmacyReadCap: 200,
    pharmacyWriteCap: 100,
    sseHeartbeatMs: 0,
  });
  const server = await new Promise((resolve) => {
    const s = container.app.listen(PORT, "127.0.0.1", () => resolve(s));
  });
  process.stdout.write(`E2E live API listening on http://127.0.0.1:${PORT}\n`);

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    await new Promise((resolve) => server.close(() => resolve()));
    await container.dispose();
    await client.close();
    await replSet.stop();
    process.exit(0);
  };
  process.once("SIGINT", () => { void shutdown(); });
  process.once("SIGTERM", () => { void shutdown(); });
}

main().catch((err) => {
  process.stderr.write(`E2E live API startup failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
