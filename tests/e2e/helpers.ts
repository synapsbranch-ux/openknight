import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";

export const uid = () => Math.random().toString(36).slice(2, 8);

export async function newPlayer(browser: Browser, prefix: string, viewport?: { width: number; height: number }) {
  // each player gets their own client IP so auth rate limits (per IP) do not couple tests together
  const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const context: BrowserContext = await browser.newContext({ viewport, permissions: ["clipboard-read", "clipboard-write"], extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await context.newPage();
  const username = `${prefix}_${uid()}`;
  await register(page, username);
  return { context, page, username };
}

export async function register(page: Page, username: string, password = "password123") {
  await page.goto("/register");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Email").fill(`${username}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("link", { name: username })).toBeVisible();
}

export async function move(page: Page, from: string, to: string) {
  await expect(page.getByText("Your move")).toBeVisible(); // wait until the opponent's move has arrived (matters over real networks)
  await page.locator(`[data-square="${from}"]`).click();
  await page.locator(`[data-square="${to}"]`).click();
}

export const moveList = (page: Page) => page.getByLabel("Move history");
