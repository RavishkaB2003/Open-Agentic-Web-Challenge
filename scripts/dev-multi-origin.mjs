import { spawn } from "node:child_process";
import { syncAllRuntimes } from "./sync-runtime.mjs";

syncAllRuntimes(process.cwd());
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const apps = ["dev:carebasket", "dev:civicrx", "dev:greenleaf"];
const children = apps.map((script) => spawn(npmCmd, ["run", script], { stdio: "inherit" }));

const shutdown = () => {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
