import { spawn, type ChildProcess } from "node:child_process";
import { expect, test } from "@playwright/test";
import { move, register, uid } from "./helpers";

const PORT = 3101;
const env = {
  ...process.env,
  NODE_ENV: "production",
  PORT: String(PORT),
  TRUST_PROXY: "1",
  BETTER_AUTH_URL: `http://localhost:${PORT}`,
  BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0123456789",
  DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://postgres:pg@localhost:54329/openknight_e2e",
};

async function start(): Promise<ChildProcess> {
  const p = spawn("node", ["dist/server/index.js"], { env, stdio: "ignore" });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) return p; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not start");
}
const stop = (p: ChildProcess) => new Promise<void>((r) => { p.once("exit", () => r()); p.kill("SIGTERM"); });

test("an active timed game survives an application restart", async ({ browser }) => {
  let server = await start();
  try {
    const ctx = () => browser.newContext({ baseURL: `http://localhost:${PORT}`, extraHTTPHeaders: { "x-forwarded-for": `10.${Math.floor(Math.random() * 250)}.1.1` } });
    const [ca, cb] = [await ctx(), await ctx()];
    const [a, b] = [await ca.newPage(), await cb.newPage()];
    await register(a, `rs_a_${uid()}`);
    await register(b, `rs_b_${uid()}`);
    await a.goto("/play/friend");
    await a.getByRole("radio", { name: /^White/ }).click();
    await a.getByRole("radio", { name: /^5 min/ }).click();
    await a.getByRole("button", { name: "Create room" }).click();
    await b.goto(`/join/${(await a.getByTestId("invite-code").textContent())!.trim()}`);
    await expect(a.getByText("Your move")).toBeVisible();
    await move(a, "e2", "e4");
    await move(b, "e7", "e5");

    await stop(server);
    server = await start();

    // both clients reconnect on their own and the position is intact
    await expect(a.getByLabel("Move history")).toContainText("e5", { timeout: 30_000 });
    await move(a, "g1", "f3");
    await expect(b.getByLabel("Move history")).toContainText("Nf3", { timeout: 15_000 });
    // clocks still run from persisted timestamps (white has spent time, so < 5:00)
    await expect(a.locator("span.font-mono").last()).not.toHaveText("5:00");
    await ca.close();
    await cb.close();
  } finally {
    await stop(server);
  }
});
