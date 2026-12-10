import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against the real local mail API (blueprint_infra_cdk/lambda/mail-function,
 * in-memory store, reseeded on start) and this app's Vite dev server. Both start here and stop
 * when the run ends. Ports and the API checkout can be overridden:
 *   E2E_API_PORT (8795), E2E_WEB_PORT (5185), MAIL_FUNCTION_DIR (../blueprint_infra_cdk/lambda/mail-function).
 * Each run gets a fresh data directory under the OS temp folder; .local/dev is never touched.
 */
export const API_PORT = Number(process.env.E2E_API_PORT ?? 8795);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5185);
const mailFunction = path.resolve(import.meta.dirname, process.env.MAIL_FUNCTION_DIR ?? "../blueprint_infra_cdk/lambda/mail-function");
// Set once in the main process; workers inherit it, so they never make their own folder.
process.env.E2E_DATA_DIR ??= mkdtempSync(path.join(tmpdir(), "bp-mail-e2e-"));
process.env.E2E_API_URL = `http://127.0.0.1:${API_PORT}`;

export default defineConfig({
  testDir: "e2e",
  // The flows share one seeded API, so they run one at a time.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"]],
  timeout: 45_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: "npm run dev",
      cwd: mailFunction,
      url: `http://127.0.0.1:${API_PORT}/api/local-dev/users`,
      env: { PORT: String(API_PORT), MAIL_STORE: "memory", MAIL_DEV_DATA_DIR: process.env.E2E_DATA_DIR },
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "ignore",
      stderr: "pipe",
    },
    {
      // --bypass-lock: another copy of the dev server (on its own port) may already be running here.
      command: `npx vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      url: `http://127.0.0.1:${WEB_PORT}/`,
      env: { PORT: String(WEB_PORT), MAIL_API_PORT: String(API_PORT), VITE_LOCAL_DEV_USER: "alice" },
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "ignore",
      stderr: "pipe",
    },
  ],
});
