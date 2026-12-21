import { MongoClient } from "mongodb";
import { parseEnvConfig } from "./config/env-config.ts";
import { ApiContainer } from "./container.ts";

export async function startServer(rawEnv: Record<string, string | undefined> = process.env): Promise<{ close: () => Promise<void> }> {
  const env = parseEnvConfig(rawEnv);
  const mongoClient = new MongoClient(env.MONGODB_URI, { maxPoolSize: 10 });
  await mongoClient.connect();
  const container = ApiContainer.create(env, mongoClient);
  await container.sweeper.start(60_000);

  const server = await new Promise<ReturnType<typeof container.app.listen>>((resolve) => {
    const s = container.app.listen(env.PORT, () => resolve(s));
  });
  process.stdout.write(`${JSON.stringify({ timestamp: new Date().toISOString(), level: "info", event: "api_started", port: env.PORT, env: env.NODE_ENV })}\n`);

  let shuttingDown = false;
  const close = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    const closed = new Promise<void>((resolve) => { server.close(() => resolve()); });
    await container.dispose();
    server.closeIdleConnections?.();
    await closed;
    await mongoClient.close();
  };

  process.once("SIGINT", () => { void close().finally(() => process.exit(0)); });
  process.once("SIGTERM", () => { void close().finally(() => process.exit(0)); });
  return { close };
}

const isDirectRun = typeof process !== "undefined" && process.argv[1]?.endsWith("main.ts");
if (isDirectRun) {
  startServer().catch((err: unknown) => {
    const message = err instanceof Error ? err.name : "StartupError";
    process.stderr.write(`${JSON.stringify({ timestamp: new Date().toISOString(), level: "error", event: "api_startup_failed", errorCode: message })}\n`);
    process.exit(1);
  });
}
