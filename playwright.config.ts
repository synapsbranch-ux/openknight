import { defineConfig } from "@playwright/test";

// E2E runs against the production build: `pnpm build` first, with DATABASE_URL pointing to a disposable PostgreSQL.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://localhost:3100", channel: "chrome", headless: true },
  webServer: {
    command: "node dist/server/index.js",
    url: "http://localhost:3100/health",
    reuseExistingServer: true,
    env: {
      NODE_ENV: "production",
      PORT: "3100",
      TRUST_PROXY: "1",
      BETTER_AUTH_URL: "http://localhost:3100",
      BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0123456789",
      DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://postgres:pg@localhost:54329/openknight_e2e",
    },
  },
});
