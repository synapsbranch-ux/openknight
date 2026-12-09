// Integration tests against a real PostgreSQL (set TEST_DATABASE_URL). Skipped otherwise.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("game service", () => {
  let g: typeof import("../src/server/games");
  let dbm: typeof import("../src/server/db");
  let schema: typeof import("../src/server/db/schema");
  let eq: typeof import("drizzle-orm").eq;

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, BETTER_AUTH_SECRET: "x".repeat(40), NODE_ENV: "test" });
    dbm = await import("../src/server/db");
    await dbm.runMigrations();
    g = await import("../src/server/games");
    schema = await import("../src/server/db/schema");
    eq = (await import("drizzle-orm")).eq;
  });
  afterAll(async () => dbm?.pool.end());

  async function newUser(rating = 1200) {
    const id = randomUUID();
    await dbm.db.insert(schema.user).values({ id, name: id, email: `${id}@t.io`, username: id.slice(0, 12), displayUsername: id.slice(0, 12), rating });
    return id;
  }
  const rating = async (id: string) => (await dbm.db.select().from(schema.user).where(eq(schema.user.id, id)))[0]!.rating;
  async function match(tc: "3+0" | "unlimited" = "3+0") {
    const a = await newUser();
    const b = await newUser();
    const res = await g.createMatch(a, b, tc);
    if (!res.ok) throw new Error(res.message);
    const white = res.white!.id;
    return { id: res.id, white, black: white === a ? b : a };
  }
  const mv = (u: string, id: string, from: string, to: string, ply: number) => g.makeMove(u, id, { from, to, ply });

  it("plays fool's mate, rates both players exactly once", async () => {
    const { id, white, black } = await match();
    expect((await mv(white, id, "f2", "f3", 0)).ok).toBe(true);
    expect((await mv(black, id, "e7", "e5", 1)).ok).toBe(true);
    expect((await mv(white, id, "g2", "g4", 2)).ok).toBe(true);
    const end = await mv(black, id, "d8", "h4", 3);
    expect(end.ok && end.status === "finished" && end.result === "0-1" && end.reason === "checkmate").toBe(true);
    expect(await rating(black)).toBe(1216);
    expect(await rating(white)).toBe(1184);
    // nothing can change the outcome afterwards
    expect((await g.resign(white, id)).ok).toBe(false);
    expect((await g.drawAction(black, id, "offer")).ok).toBe(false);
    expect(await rating(black)).toBe(1216);
  });

  it("rejects illegal, out-of-turn, outdated and foreign moves", async () => {
    const { id, white, black } = await match();
    const stranger = await newUser();
    const bad = async (r: ReturnType<typeof mv>) => { const x = await r; return x.ok ? "ok" : x.error; };
    expect(await bad(mv(white, id, "e2", "e5", 0))).toBe("illegal");
    expect(await bad(mv(black, id, "e7", "e5", 0))).toBe("not_your_turn");
    expect(await bad(mv(stranger, id, "e2", "e4", 0))).toBe("forbidden");
    expect(await bad(mv(white, id, "e2", "e4", 5))).toBe("outdated");
    expect(await bad(mv(white, id, "e2", "e4", 0))).toBe("ok");
    expect(await bad(mv(white, id, "e2", "e4", 0))).toBe("outdated"); // duplicate
  });

  it("handles castling, en passant and promotion", async () => {
    const { id, white, black } = await match("unlimited");
    const seq: [string, string, string, string?][] = [
      ["w", "e2", "e4"], ["b", "a7", "a6"], ["w", "e4", "e5"], ["b", "d7", "d5"], ["w", "e5", "d6"], // en passant
      ["b", "g8", "f6"], ["w", "g1", "f3"], ["b", "b7", "b5"], ["w", "f1", "e2"], ["b", "b5", "b4"],
      ["w", "e1", "g1"], // castling
      ["b", "b4", "b3"], ["w", "d6", "c7"], ["b", "b3", "a2"], ["w", "c7", "b8", "q"], // promotion
    ];
    for (const [i, [side, from, to, promotion]] of seq.entries()) {
      const r = await g.makeMove(side === "w" ? white : black, id, { from, to, promotion, ply: i });
      expect(r.ok, `${from}${to}: ${r.ok ? "" : r.message}`).toBe(true);
    }
    const v = await g.getView(id);
    expect(v!.moves.at(-1)).toBe("cxb8=Q");
    expect(v!.moves).toContain("O-O");
    expect(v!.moves).toContain("exd6"); // en passant capture notation
  });

  it("resign, draw agreement, and timeout", async () => {
    const r = await match();
    await mv(r.white, r.id, "e2", "e4", 0);
    expect((await g.drawAction(r.white, r.id, "offer")).ok).toBe(true);
    expect((await g.drawAction(r.black, r.id, "accept")).ok).toBe(true);
    expect((await g.getView(r.id))!.result).toBe("1/2-1/2");
    expect(await rating(r.white)).toBe(1200);

    const t = await match();
    await dbm.db.update(schema.game).set({ lastMoveAt: new Date(Date.now() - 200_000) }).where(eq(schema.game.id, t.id));
    const late = await mv(t.white, t.id, "e2", "e4", 0);
    expect(!late.ok && late.error).toBe("timeout");
    const v = (await g.getView(t.id))!;
    expect(v.status === "finished" && v.result === "0-1" && v.reason === "timeout").toBe(true);

    const s = await match();
    await g.resign(s.black, s.id);
    expect((await g.getView(s.id))!.result).toBe("1-0");
  });

  it("only one active game per player", async () => {
    const a = await newUser();
    const b = await newUser();
    const c = await newUser();
    expect((await g.createMatch(a, b, "3+0")).ok).toBe(true);
    const second = await g.createMatch(a, c, "3+0");
    expect(!second.ok && second.error).toBe("in_game");
  });

  it("private rooms: join by code, occupied, cancelled, expired, unranked", async () => {
    const host = await newUser();
    const guest = await newUser();
    const late = await newUser();
    const room = await g.createRoom(host, "5+0", "white");
    expect(room.ok && room.code?.length).toBe(6);
    if (!room.ok) return;
    expect((await g.joinRoom(late, "ZZZZZZ")).ok).toBe(false);
    const joined = await g.joinRoom(guest, room.code!.toLowerCase());
    expect(joined.ok && joined.status === "active" && joined.rated === false && joined.black?.id === guest).toBe(true);
    const occupied = await g.joinRoom(late, room.code!);
    expect(!occupied.ok && occupied.error).toBe("occupied");

    const h2 = await newUser();
    const r2 = await g.createRoom(h2, "5+0", "random");
    if (!r2.ok) return;
    await g.cancelRoom(h2, r2.id);
    const cancelled = await g.joinRoom(late, r2.code ?? "");
    expect(cancelled.ok).toBe(false);

    const h3 = await newUser();
    const r3 = await g.createRoom(h3, "5+0", "black");
    if (!r3.ok) return;
    await dbm.db.update(schema.game).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.game.id, r3.id));
    const expired = await g.joinRoom(late, r3.code!);
    expect(!expired.ok && expired.error).toBe("expired");
  });
});
