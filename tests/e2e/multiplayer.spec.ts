import { expect, test } from "@playwright/test";
import { io } from "socket.io-client";
import { move, moveList, newPlayer, register } from "./helpers";

test("register, sign out, sign in", async ({ browser }) => {
  const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.9.9.9" } });
  const page = await ctx.newPage();
  const name = `reg_${Math.random().toString(36).slice(2, 8)}`;
  await register(page, name);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.goto("/login");
  await page.getByLabel("Username or email").fill(name);
  await page.getByLabel("Password", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("link", { name: name })).toBeVisible();
  await page.reload(); // persistent session
  await expect(page.getByRole("link", { name: name })).toBeVisible();
  await ctx.close();
});

test("password fields can be revealed to check for typos", async ({ page }) => {
  await page.goto("/login");
  const pw = page.getByLabel("Password", { exact: true });
  await pw.fill("hunter2-typed");
  await expect(pw).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(pw).toHaveAttribute("type", "text");
  await expect(pw).toHaveValue("hunter2-typed");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(pw).toHaveAttribute("type", "password");
});

test("sign-in attempts are rate limited", async ({ request }) => {
  const statuses: number[] = [];
  for (let i = 0; i < 13; i++) {
    const r = await request.post("/api/auth/sign-in/email", { headers: { origin: "http://localhost:3100", "x-forwarded-for": "10.7.7.7" }, data: { email: "nobody@example.com", password: "wrong-password" } });
    statuses.push(r.status());
  }
  expect(statuses.at(-1)).toBe(429);
});

test("private room: join by URL and by code, fool's mate, rematch, PGN", async ({ browser }) => {
  const a = await newPlayer(browser, "host");
  const b = await newPlayer(browser, "guest");
  const c = await newPlayer(browser, "late");

  await a.page.goto("/play/friend");
  await a.page.getByRole("radio", { name: /^White/ }).click();
  await a.page.getByRole("button", { name: "Create room" }).click();
  const code = (await a.page.getByTestId("invite-code").textContent())!.trim();
  const url = (await a.page.getByTestId("invite-url").textContent())!.trim();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  expect(url).toBe(`http://localhost:3100/join/${code}`);
  await a.page.getByRole("button", { name: "Copy link" }).click();
  expect(await a.page.evaluate(() => navigator.clipboard.readText())).toBe(url);

  await b.page.goto(url);
  await expect(b.page).toHaveURL(/\/game\//);
  await expect(a.page.getByText("Your move")).toBeVisible(); // host sees the game start

  // a third player cannot take the occupied room; invalid codes are handled
  await c.page.goto("/join");
  await c.page.getByLabel("Invitation code").fill(code);
  await c.page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(c.page.getByRole("alert")).toContainText("already has two players");
  await c.page.goto("/join/ZZZZZZ");
  await expect(c.page.getByRole("alert")).toContainText("No room");

  // fool's mate, verifying the server relays moves both ways
  await move(a.page, "f2", "f3");
  await expect(moveList(b.page)).toContainText("f3");
  await move(b.page, "e7", "e5");
  await move(a.page, "g2", "g4");
  await move(b.page, "d8", "h4");
  await expect(a.page.getByTestId("result")).toContainText("You lost by checkmate");
  await expect(b.page.getByTestId("result")).toContainText("You won by checkmate");

  // rematch with swapped colours
  await b.page.getByRole("dialog").getByRole("button", { name: "Rematch" }).click();
  await a.page.getByRole("dialog").getByRole("button", { name: "Accept rematch" }).click();
  await expect(a.page).toHaveURL(/\/game\//);
  await expect(b.page.getByText("Your move")).toBeVisible(); // b is white now

  // PGN download
  const [dl] = await Promise.all([b.page.waitForEvent("download"), b.page.getByRole("button", { name: "PGN" }).click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pgn$/);
  for (const p of [a, b, c]) await p.context.close();
});

test("illegal, out-of-turn and forged moves are rejected by the server", async ({ browser }) => {
  const a = await newPlayer(browser, "ill_a");
  const b = await newPlayer(browser, "ill_b");
  await a.page.goto("/play/friend");
  await a.page.getByRole("radio", { name: /^White/ }).click();
  await a.page.getByRole("button", { name: "Create room" }).click();
  await b.page.goto(`/join/${(await a.page.getByTestId("invite-code").textContent())!.trim()}`);
  await expect(a.page.getByText("Your move")).toBeVisible();
  const gameId = a.page.url().split("/").pop()!;

  // talk to the socket directly, bypassing the UI, with each player's real session cookie
  const connect = async (ctx: typeof a.context) => {
    const cookie = (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    const s = io("http://localhost:3100", { extraHeaders: { cookie }, transports: ["websocket"] });
    await new Promise<void>((r) => s.on("connect", () => r()));
    return s;
  };
  const ask = (s: ReturnType<typeof io>, ev: string, data: unknown) => new Promise<{ ok: boolean; error?: string }>((r) => s.emit(ev, data, r));
  const sa = await connect(a.context);
  const sb = await connect(b.context);
  expect((await ask(sa, "game:move", { gameId, from: "e2", to: "e5", ply: 0 })).error).toBe("illegal");
  expect((await ask(sb, "game:move", { gameId, from: "e7", to: "e5", ply: 0 })).error).toBe("not_your_turn");
  expect((await ask(sa, "game:move", { gameId, from: "e2", to: "e4", ply: 7 })).error).toBe("outdated");
  expect((await ask(sa, "game:move", { gameId, from: "z9", to: "e4", ply: 0 })).error).toBe("invalid");
  expect((await ask(sa, "game:move", { gameId, from: "e2", to: "e4", ply: 0 })).ok).toBe(true);
  expect((await ask(sa, "game:move", { gameId, from: "e2", to: "e4", ply: 0 })).ok).toBe(false); // duplicate
  // a stranger cannot even read the game
  const c = await newPlayer(browser, "ill_c");
  const sc = await connect(c.context);
  expect((await ask(sc, "game:join", { gameId })).error).toBe("not_found");
  expect((await ask(sc, "game:resign", { gameId })).error).toBe("forbidden");
  for (const s of [sa, sb, sc]) s.close();
  for (const p of [a, b, c]) await p.context.close();
});
