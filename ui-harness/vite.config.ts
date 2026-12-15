// @ui-harness
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  define: {
    __UI_HARNESS_API_BASE_URL__: JSON.stringify(process.env.UI_HARNESS_API_BASE_URL || ""),
  },
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
});
