// @ui-harness
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  return {
    plugins: [react()],
    optimizeDeps: {
      exclude: ["@carebasket/ui-kit", "@carebasket/carebasket-web", "@carebasket/civicrx-web", "@carebasket/greenleaf-web"],
    },
    define: { __UI_HARNESS_API_BASE_URL__: JSON.stringify(env.UI_HARNESS_API_BASE_URL || "") },
    build: { outDir: "../output/ui-harness-dist", emptyOutDir: true },
    server: { host: "127.0.0.1", port: 4173, strictPort: true },
  };
});
