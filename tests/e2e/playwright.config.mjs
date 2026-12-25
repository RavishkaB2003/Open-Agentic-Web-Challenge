import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const API_PORT = process.env.E2E_API_PORT ?? "4100";
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const CAREBASKET_URL = "http://localhost:5173";
const CIVICRX_URL = "http://127.0.0.1:5174";
const GREENLEAF_URL = "http://[::1]:5175";
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";

function resolveLocalChromium() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const localApp = process.env.LOCALAPPDATA;
  if (!localApp) return undefined;
  const base = path.join(localApp, "ms-playwright");
  if (!fs.existsSync(base)) return undefined;
  const dirs = fs.readdirSync(base).filter((d) => d.startsWith("chromium-")).sort().reverse();
  for (const d of dirs) {
    const exe = path.join(base, d, "chrome-win64", "chrome.exe");
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

const executablePath = resolveLocalChromium();
const webEnv = { ...process.env, VITE_API_BASE_URL: API_BASE, VITE_GREENLEAF_URL: GREENLEAF_URL };

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.mjs",
  workers: 1,
  retries: 0,
  fullyParallel: false,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "../../playwright-report" }]],
  use: {
    headless: true,
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    launchOptions: executablePath ? { executablePath } : undefined,
  },
  projects: [
    { name: "chromium-desktop", use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    {
      command: "node --experimental-strip-types tests/e2e/live-backend.mjs",
      cwd: path.resolve(import.meta.dirname, "../.."),
      url: `${API_BASE}/api/health/ready`,
      reuseExistingServer: !process.env.CI,
      timeout: 90_000,
      env: { ...process.env, E2E_API_PORT: API_PORT },
    },
    {
      command: `${npmCmd} run dev:carebasket`,
      cwd: path.resolve(import.meta.dirname, "../.."),
      url: CAREBASKET_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 45_000,
      env: webEnv,
    },
    {
      command: `${npmCmd} run dev:civicrx`,
      cwd: path.resolve(import.meta.dirname, "../.."),
      url: CIVICRX_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 45_000,
      env: webEnv,
    },
    {
      command: `${npmCmd} run dev:greenleaf`,
      cwd: path.resolve(import.meta.dirname, "../.."),
      url: GREENLEAF_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 45_000,
      env: webEnv,
    },
  ],
});
