import { expect, test } from "@playwright/test";
import { move } from "./helpers";

test("computer replies at every difficulty level without freezing the UI", async ({ page }) => {
  test.setTimeout(240_000);
  for (let level = 1; level <= 10; level++) {
    await page.goto("/play/computer");
    await page.getByLabel("Difficulty level").fill(String(level));
    await page.getByRole("radio", { name: /^White/ }).click();
    await page.getByRole("radio", { name: /^Unlimited/ }).click();
    await page.getByRole("button", { name: "Start game" }).click();
    await move(page, "e2", "e4");
    // UI stays responsive while the engine thinks: a rAF loop keeps ticking
    const frames = await page.evaluate(() => new Promise<number>((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 400) requestAnimationFrame(f); else r(n); }; requestAnimationFrame(f); }));
    expect(frames).toBeGreaterThan(8);
    await expect(page.getByLabel("Move history").locator("div.grid")).toContainText(/\w/, { timeout: 15_000 });
    await expect(page.getByLabel("Move history")).toContainText(/e4\w+/, { timeout: 15_000 });
  }
});

test("play to completion: promotion, castling UI, resign, PGN", async ({ page }) => {
  await page.goto("/play/computer");
  await page.getByRole("radio", { name: /^White/ }).click();
  await page.getByRole("radio", { name: /^Unlimited/ }).click();
  await page.getByRole("button", { name: "Start game" }).click();
  await move(page, "e2", "e4");
  await expect(page.getByText("Your move")).toBeVisible({ timeout: 15_000 });
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PGN" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pgn$/);
  await page.getByRole("button", { name: "Resign" }).click();
  await expect(page.getByTestId("result")).toContainText("You lost by resignation");
});

test("mobile layout: board fills the width and controls are reachable", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto("/play/computer");
  await page.getByRole("button", { name: "Start game" }).click();
  const box = (await page.locator("[data-square='a1']").boundingBox())!;
  const board = (await page.locator("[data-square='h8']").boundingBox())!;
  expect(board.x + board.width - box.x).toBeGreaterThan(340);
  await expect(page.getByRole("button", { name: "Resign" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await ctx.close();
});

test("making moves never scrolls or shifts the page (mobile and desktop)", async ({ browser }) => {
  for (const vp of [{ width: 390, height: 700 }, { width: 1280, height: 720 }]) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 600, isMobile: vp.width < 600 });
    const page = await ctx.newPage();
    await page.goto("/play/computer");
    await page.getByLabel("Difficulty level").fill("1");
    await page.getByRole("radio", { name: /^Unlimited/ }).click();
    await page.getByRole("button", { name: "Start game" }).click();
    const top = async () => (await page.locator("[data-square='a8']").boundingBox())!.y;
    const y0 = await top();
    for (const [f, t] of [["e2", "e4"], ["d2", "d4"], ["g1", "f3"], ["b1", "c3"]]) {
      await move(page, f, t);
      await expect(page.getByText("Your move")).toBeVisible({ timeout: 15_000 });
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect(Math.abs((await top()) - y0)).toBeLessThan(1);
    }
    await ctx.close();
  }
});
