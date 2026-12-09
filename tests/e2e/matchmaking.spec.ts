import { expect, test } from "@playwright/test";
import { move, newPlayer } from "./helpers";

test("matchmaking pairs two real users, supports cancel, and ratings update once", async ({ browser }) => {
  const a = await newPlayer(browser, "mm_a");
  const b = await newPlayer(browser, "mm_b");

  // cancel works and leaves nobody in the queue
  await a.page.goto("/play/online");
  await a.page.getByRole("radio", { name: /^3 \| 2/ }).click();
  await a.page.getByRole("button", { name: "Find opponent" }).click();
  await expect(a.page.getByText("Searching for an opponent")).toBeVisible();
  await a.page.getByRole("button", { name: "Cancel" }).click();
  await expect(a.page.getByRole("button", { name: "Find opponent" })).toBeVisible();

  // b searches alone -> still waiting (never a bot)
  await b.page.goto("/play/online");
  await b.page.getByRole("radio", { name: /^3 \| 2/ }).click();
  await b.page.getByRole("button", { name: "Find opponent" }).click();
  await expect(b.page.getByText("Searching for an opponent")).toBeVisible();
  await b.page.waitForTimeout(1500);
  await expect(b.page.getByText("Searching for an opponent")).toBeVisible();

  // a joins the same control -> both land in the same game
  await a.page.getByRole("button", { name: "Find opponent" }).click();
  await expect(a.page).toHaveURL(/\/game\//);
  await expect(b.page).toHaveURL(/\/game\//);
  expect(a.page.url()).toBe(b.page.url());

  // whoever is white makes a move; the clock of the other side starts after it
  await expect.poll(async () => (await a.page.getByText("Your move").isVisible()) || (await b.page.getByText("Your move").isVisible())).toBe(true);
  const whitePage = (await a.page.getByText("Your move").isVisible()) ? a : b;
  const blackPage = whitePage === a ? b : a;
  await move(whitePage.page, "e2", "e4");
  await expect(blackPage.page.getByText("Your move")).toBeVisible();

  // clocks agree across the two browsers (within a second)
  const clock = async (p: typeof a, who: string) => (await p.page.locator("span.font-mono").allTextContents()).join(" ") + who;
  const ca = await a.page.locator("span.font-mono").allTextContents();
  const cb = await b.page.locator("span.font-mono").allTextContents();
  expect(ca.length).toBe(2);
  void clock;
  const toSec = (t: string) => { const [m, s] = t.split(":").map(Number); return s === undefined ? Number(t) : m! * 60 + s; };
  for (const i of [0, 1]) expect(Math.abs(toSec(ca[i]!) - toSec(cb[i]!))).toBeLessThanOrEqual(2);

  // black resigns -> white gains, black loses, exactly once
  await blackPage.page.getByRole("button", { name: "Resign" }).click();
  await blackPage.page.getByRole("dialog").getByRole("button", { name: "Resign" }).click();
  await expect(whitePage.page.getByTestId("result")).toContainText("You won by resignation");
  await expect(blackPage.page.getByTestId("result")).toContainText("You lost by resignation");
  await expect(whitePage.page.getByText("+16").first()).toBeVisible();
  await whitePage.page.goto(`/profile/${whitePage.username}`);
  await expect(whitePage.page.getByText("1216")).toBeVisible();
  await whitePage.page.reload(); // reload must not re-apply anything
  await expect(whitePage.page.getByText("1216")).toBeVisible();
  await blackPage.page.goto(`/profile/${blackPage.username}`);
  await expect(blackPage.page.getByText("1184")).toBeVisible();
  await blackPage.page.goto("/leaderboard");
  await expect(blackPage.page.getByText(whitePage.username)).toBeVisible();
  await a.context.close();
  await b.context.close();
});

test("draw offer, decline, accept; reconnection restores the game", async ({ browser }) => {
  const a = await newPlayer(browser, "dr_a");
  const b = await newPlayer(browser, "dr_b");
  await a.page.goto("/play/friend");
  await a.page.getByRole("radio", { name: /^White/ }).click();
  await a.page.getByRole("radio", { name: /^Unlimited/ }).click();
  await a.page.getByRole("button", { name: "Create room" }).click();
  await b.page.goto(`/join/${(await a.page.getByTestId("invite-code").textContent())!.trim()}`);
  await expect(a.page.getByText("Your move")).toBeVisible();
  await move(a.page, "e2", "e4");
  await move(b.page, "e7", "e5");

  // decline
  await a.page.getByRole("button", { name: "Offer draw" }).click();
  await expect(b.page.getByText("offers a draw")).toBeVisible();
  await b.page.getByRole("button", { name: "Decline" }).click();
  await expect(b.page.getByText("offers a draw")).toBeHidden();

  // b loses connection while a keeps playing, then reconnects and is resynced
  await b.context.setOffline(true);
  await expect(a.page.getByTitle("Disconnected")).toBeVisible({ timeout: 30_000 });
  await move(a.page, "g1", "f3");
  await b.context.setOffline(false);
  await expect(b.page.getByLabel("Move history")).toContainText("Nf3", { timeout: 30_000 });
  await expect(a.page.getByTitle("Disconnected")).toBeHidden({ timeout: 15_000 });
  await move(b.page, "b8", "c6");

  // page reload restores the same game
  await b.page.reload();
  await expect(b.page.getByLabel("Move history")).toContainText("Nc6");

  // accept
  await a.page.getByRole("button", { name: "Offer draw" }).click();
  await b.page.getByRole("button", { name: "Accept" }).click();
  await expect(a.page.getByTestId("result")).toContainText("Draw by agreement");
  await a.context.close();
  await b.context.close();
});
