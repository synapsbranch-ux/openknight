import { expect, test } from "@playwright/test";
import { move, moveList, newPlayer } from "./helpers";

// Every move below is played through the real UI (click-to-move) by two browsers talking to the server.
const SEQUENCE: [string, string, string?][] = [
  ["e2", "e4"], ["a7", "a6"], ["e4", "e5"], ["d7", "d5"],
  ["e5", "d6"], // en passant (also: a capture clicked on an occupied-by-nothing square)
  ["g8", "f6"], ["g1", "f3"], ["b7", "b5"], ["f1", "e2"], ["b5", "b4"],
  ["e1", "g1"], // castling
  ["b4", "b3"], ["d6", "c7"], ["b3", "a2"],
  ["c7", "b8", "q"], // capture + promotion through the dialog
];

for (const [label, viewport] of [["desktop", { width: 1280, height: 800 }], ["mobile", { width: 390, height: 844 }]] as const) {
  test(`special moves via UI: en passant, castling, capture, promotion (${label})`, async ({ browser }) => {
    const a = await newPlayer(browser, `rl_a`, viewport);
    const b = await newPlayer(browser, `rl_b`, viewport);
    await a.page.goto("/play/friend");
    await a.page.getByRole("radio", { name: /^White/ }).click();
    await a.page.getByRole("radio", { name: /^Unlimited/ }).click();
    await a.page.getByRole("button", { name: "Create room" }).click();
    await b.page.goto(`/join/${(await a.page.getByTestId("invite-code").textContent())!.trim()}`);
    await expect(a.page.getByText("Your move")).toBeVisible();

    for (const [i, [from, to, promo]] of SEQUENCE.entries()) {
      const mover = i % 2 === 0 ? a : b;
      const other = i % 2 === 0 ? b : a;
      await expect(mover.page.getByText("Your move")).toBeVisible(); // opponent's move has arrived
      await mover.page.locator(`[data-square="${from}"]`).click();
      await mover.page.locator(`[data-square="${to}"]`).click();
      if (promo) {
        await expect(mover.page.getByRole("dialog", { name: "Choose promotion piece" })).toBeVisible();
        await mover.page.getByRole("button", { name: `Promote to ${promo}` }).click();
      }
      // exactly one move recorded on both sides: no double-fired click handlers
      await expect(async () => {
        expect((await moveList(other.page).locator("div.grid").count())).toBe(Math.ceil((i + 1) / 2));
      }).toPass({ timeout: 10_000 });
      await mover.page.waitForTimeout(300);
      await expect(mover.page.getByText("out of date")).toHaveCount(0); // a duplicated send would be rejected as outdated
    }
    await expect(moveList(b.page)).toContainText("cxb8=Q");
    await expect(moveList(b.page)).toContainText("O-O");
    await expect(moveList(b.page)).toContainText("exd6");
    await a.context.close();
    await b.context.close();
  });
}

test("computer: play as black, timed clock runs", async ({ page }) => {
  await page.goto("/play/computer");
  await page.getByRole("radio", { name: /^Black/ }).click();
  await page.getByRole("radio", { name: /^1 min/ }).click();
  await page.getByRole("button", { name: "Start game" }).click();
  await expect(page.getByText("Your move")).toBeVisible({ timeout: 15_000 }); // computer opened
  await expect(moveList(page).locator("div.grid")).toHaveCount(1);
  await move(page, "a7", "a6");
  await expect(moveList(page)).toContainText(/a6/);
  await page.waitForTimeout(1500);
  const clocks = await page.locator("span.font-mono").allTextContents();
  expect(clocks.some((c) => c.startsWith("0:5") || c.startsWith("0:4"))).toBe(true);
});
