import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createAgenticViteConfig } from "../../scripts/vite-agentic-plugin.mjs";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig(createAgenticViteConfig({
  rootDir,
  host: "::1",
  port: 5175,
  reactPlugin: react(),
  extraEntries: {
    "bridge/bridge-actions": "src/bridge/bridge-actions.ts",
    "bridge/write-window": "src/bridge/write-window.ts",
  },
}));
