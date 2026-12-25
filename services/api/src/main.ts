import { MongoClient } from "mongodb";
import { parseEnvConfig } from "./config/env-config.ts";
import { ApiContainer } from "./container.ts";
import { CANONICAL_MONGO_CLIENT_OPTIONS } from "./persistence/mongo-schema-bootstrap.ts";
import { DRUGS_NADAC_COLLECTION } from "./persistence/validators/index.ts";

export async function startServer(rawEnv: Record<string, string | undefined> = process.env): Promise<{ close: () => Promise<void> }> {
  const env = parseEnvConfig(rawEnv);
  const mongoClient = new MongoClient(env.MONGODB_URI, CANONICAL_MONGO_CLIENT_OPTIONS);
  await mongoClient.connect();
  let container: ReturnType<typeof ApiContainer.create>;
  try {
    const hello = await mongoClient.db(env.MONGODB_DB).admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== "isdbgrid") {
      throw new Error("MongoDB replica set required (use MongoDB Atlas M0 or local mongod --replSet rs0 for transactions)");
    }
    const seededDrugs = await mongoClient.db(env.MONGODB_DB).collection(DRUGS_NADAC_COLLECTION).countDocuments();
    if (seededDrugs < 44) {
      process.stderr.write(`${JSON.stringify({ timestamp: new Date().toISOString(), level: "warn", event: "catalog_unseeded", seededDrugs, hint: "Run npm run db:seed before testing" })}\n`);
    }
    container = ApiContainer.create(env, mongoClient);
    await container.sweeper.start(60_000);
  } catch (err) {
    await mongoClient.close().catch(() => undefined);
    throw err;
  }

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
    const errorCode = err instanceof Error && err.message.includes("replica set")
      ? "REPLICA_SET_REQUIRED"
      : (err instanceof Error ? err.name : "StartupError");
    process.stderr.write(`${JSON.stringify({ timestamp: new Date().toISOString(), level: "error", event: "api_startup_failed", errorCode })}\n`);
    process.exit(1);
  });
}
