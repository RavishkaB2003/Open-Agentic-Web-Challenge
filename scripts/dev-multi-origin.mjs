import { spawn } from "node:child_process";
import { findMissingFullStackKeys, loadLocalEnv } from "./load-local-env.mjs";
import { syncAllRuntimes } from "./sync-runtime.mjs";

const withApi = process.argv.includes("--with-api");
const env = loadLocalEnv(process.cwd(), process.env);

if (withApi) {
  const missing = findMissingFullStackKeys(env);
  if (missing.length > 0) {
    process.stderr.write(`Missing required .env variables for dev:full: ${missing.join(", ")}\nCopy .env.example to .env and populate your MongoDB replica set URI and LLM keys.\n`);
    process.exit(1);
  }
}

syncAllRuntimes(process.cwd());
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const scripts = withApi
  ? ["dev:api", "dev:carebasket", "dev:civicrx", "dev:greenleaf"]
  : ["dev:carebasket", "dev:civicrx", "dev:greenleaf"];
const children = scripts.map((script) => spawn(npmCmd, ["run", script], { stdio: "inherit", env }));

const shutdown = () => {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
