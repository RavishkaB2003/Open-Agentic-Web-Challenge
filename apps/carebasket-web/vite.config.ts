import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createAgenticViteConfig } from "../../scripts/vite-agentic-plugin.mjs";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig(createAgenticViteConfig({ rootDir, host: "localhost", port: 5173, reactPlugin: react() }));
