import { randomInt, randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { Chess } from "chess.js";
import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import type { Color, GameView, TimeControlId } from "../shared/game";
import { eloUpdate, getTimeControl } from "../shared/game";
import { db, type Tx } from "./db";
import { game, move, user } from "./db/schema";
import { env } from "./env";

type Ex = typeof db | Tx;
type GameRow = typeof game.$inferSelect;
export type Fail = { ok: false; error: string; message: string; gameId?: string };
export type Ok<T = GameView> = { ok: true } & T;
const fail = (error: string, message: string, gameId?: string): Fail => ({ ok: false, error, message, gameId });

/** Server-side events: the socket layer subscribes to push state to clients. */
export const bus = new EventEmitter();

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

// ---------- views ----------

async function loadView(ex: Ex, id: string): Promise<GameView | null> {
  const [g] = await ex.select().from(game).where(eq(game.id, id));
  return g ? buildView(ex, g) : null;
}

async function buildView(ex: Ex, g: GameRow): Promise<GameView> {
  const moves = await ex.select({ san: move.san }).from(move).where(eq(move.gameId, g.id)).orderBy(move.ply);
  const ids = [g.whiteId, g.blackId].filter((x): x is string => !!x);
  const users = ids.length
    ? await ex.select({ id: user.id, username: user.username, display: user.displayUsername, rating: user.rating }).from(user).where(inArray(user.id, ids))
    : [];
  const player = (id: string | null, snap: number | null) => {
    const u = users.find((x) => x.id === id);
    return u ? { id: u.id, username: u.display ?? u.username ?? "player", rating: snap ?? u.rating } : null;
  };
  return {
    id: g.id,
    status: g.status,
    result: g.result,
    reason: g.reason,
    rated: g.rated,
    timeControl: g.timeControl as TimeControlId,
    white: player(g.whiteId, g.whiteRating),
    black: player(g.blackId, g.blackRating),
    moves: moves.map((m) => m.san),
    whiteMs: g.whiteMs,
    blackMs: g.blackMs,
    lastMoveAt: g.lastMoveAt.getTime(),
    serverNow: Date.now(),
    drawOffer: g.drawOffer,
    ratingChange: g.whiteDelta != null && g.blackDelta != null ? { white: g.whiteDelta, black: g.blackDelta } : null,
    code: g.status === "waiting" ? g.code : null,
    expiresAt: g.expiresAt?.getTime() ?? null,
  };
}

export const getView = (id: string) => loadView(db, id);

/** Publish after a committed change: broadcast + (re)arm the flag timer. */
async function publish(id: string) {
  const v = await loadView(db, id);
  if (!v) return null;
  armFlagTimer(v);
  bus.emit("update", v);
  return v;
}

// ---------- helpers ----------

const colorOf = (g: GameRow, userId: string): Color | null =>
  g.whiteId === userId ? "white" : g.blackId === userId ? "black" : null;

async function lockGame(tx: Tx, id: string) {
  const [g] = await tx.select().from(game).where(eq(game.id, id)).for("update");
  return g;
}

async function movesOf(tx: Tx, id: string) {
  return (await tx.select({ san: move.san }).from(move).where(eq(move.gameId, id)).orderBy(move.ply)).map((m) => m.san);
}

function replay(sans: string[]) {
  const chess = new Chess();
  for (const s of sans) chess.move(s);
  return chess;
}

/** Players may only be in one active game; advisory locks make the check race-free. */
async function assertFree(tx: Tx, userIds: string[], exceptGameId?: string): Promise<Fail | null> {
  for (const id of [...userIds].sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${id}))`);
  const rows = await tx
    .select({ id: game.id })
    .from(game)
    .where(and(eq(game.status, "active"), or(inArray(game.whiteId, userIds), inArray(game.blackId, userIds))));
  const other = rows.find((r) => r.id !== exceptGameId);
  return other ? fail("in_game", "A player is already in an active game.", other.id) : null;
}

async function ratingsOf(tx: Tx, ids: string[]) {
  const rows = await tx.select({ id: user.id, rating: user.rating }).from(user).where(inArray(user.id, ids)).orderBy(user.id).for("update");
  return new Map(rows.map((r) => [r.id, r.rating]));
}

/** Ends a game inside the caller's transaction. Rating updates are guarded by the row lock + status check. */
async function finish(tx: Tx, g: GameRow, result: "1-0" | "0-1" | "1/2-1/2", reason: string) {
  let whiteDelta: number | null = null;
  let blackDelta: number | null = null;
  if (g.rated && g.whiteId && g.blackId && g.status === "active") {
    const r = await ratingsOf(tx, [g.whiteId, g.blackId]);
    const rw = r.get(g.whiteId)!;
    const rb = r.get(g.blackId)!;
    const score = result === "1-0" ? 1 : result === "0-1" ? 0 : 0.5;
    const nw = eloUpdate(rw, rb, score, env.ELO_K_FACTOR);
    const nb = eloUpdate(rb, rw, 1 - score, env.ELO_K_FACTOR);
    await tx.update(user).set({ rating: nw }).where(eq(user.id, g.whiteId));
    await tx.update(user).set({ rating: nb }).where(eq(user.id, g.blackId));
    whiteDelta = nw - rw;
    blackDelta = nb - rb;
  }
  await tx
    .update(game)
    .set({ status: "finished", result, reason, drawOffer: null, endedAt: new Date(), whiteDelta, blackDelta })
    .where(and(eq(game.id, g.id), eq(game.status, "active")));
}

/** True when the side to move has run out of time (and the game was ended). */
async function flagIfExpired(tx: Tx, g: GameRow, nMoves: number): Promise<boolean> {
  const tc = getTimeControl(g.timeControl);
  if (g.status !== "active" || tc.baseMs === 0) return false;
  const turn: Color = nMoves % 2 === 0 ? "white" : "black";
  const left = (turn === "white" ? g.whiteMs : g.blackMs) - (Date.now() - g.lastMoveAt.getTime());
  if (left > 0) return false;
  const winner: Color = turn === "white" ? "black" : "white";
  const chess = replay(await movesOf(tx, g.id));
  await finish(tx, g, hasMatingMaterial(chess, winner) ? (winner === "white" ? "1-0" : "0-1") : "1/2-1/2", "timeout");
  return true;
}

/** Timeout is a draw if the opponent cannot possibly deliver mate (bare king, or lone minor vs bare king). */
function hasMatingMaterial(chess: Chess, color: Color): boolean {
  const c = color === "white" ? "w" : "b";
  const mine = chess.board().flat().filter((p) => p && p.color === c && p.type !== "k");
  const theirs = chess.board().flat().filter((p) => p && p.color !== c && p.type !== "k");
  if (mine.length === 0) return false;
  if (mine.length === 1 && "bn".includes(mine[0]!.type) && theirs.length === 0) return false;
  return true;
}

// ---------- flag timers (no per-second DB writes) ----------

const timers = new Map<string, NodeJS.Timeout>();

function armFlagTimer(v: GameView) {
  const old = timers.get(v.id);
  if (old) clearTimeout(old);
  timers.delete(v.id);
  const tc = getTimeControl(v.timeControl);
  if (v.status !== "active" || tc.baseMs === 0) return;
  const turnMs = v.moves.length % 2 === 0 ? v.whiteMs : v.blackMs;
  const delay = Math.max(0, turnMs - (Date.now() - v.lastMoveAt)) + 50;
  timers.set(v.id, setTimeout(() => void checkFlag(v.id).catch((e) => console.error("flag check failed", e)), delay));
}

async function checkFlag(id: string) {
  timers.delete(id);
  await db.transaction(async (tx) => {
    const g = await lockGame(tx, id);
    if (g?.status === "active") await flagIfExpired(tx, g, (await movesOf(tx, id)).length);
  });
  await publish(id);
}

/** Boot: re-arm timers for games that were running when the process stopped. */
export async function resumeActiveGames() {
  const rows = await db.select({ id: game.id }).from(game).where(eq(game.status, "active"));
  for (const r of rows) await publish(r.id);
}

/** Periodic: cancel expired private rooms. */
export async function expireRooms() {
  const rows = await db
    .update(game)
    .set({ status: "cancelled", reason: "abandoned" })
    .where(and(eq(game.status, "waiting"), lt(game.expiresAt, new Date())))
    .returning({ id: game.id });
  for (const r of rows) await publish(r.id);
}

// ---------- commands ----------

export async function createRoom(userId: string, tc: TimeControlId, choice: Color | "random"): Promise<Ok | Fail> {
  const color: Color = choice === "random" ? (randomInt(2) ? "white" : "black") : choice;
  const base = getTimeControl(tc).baseMs;
  const id = randomUUID();
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await db.transaction(async (tx) => {
        // one open room per user
        await tx.update(game).set({ status: "cancelled" }).where(and(eq(game.status, "waiting"), eq(game.creatorId, userId)));
        await tx.insert(game).values({
          id,
          status: "waiting",
          creatorId: userId,
          whiteId: color === "white" ? userId : null,
          blackId: color === "black" ? userId : null,
          code: newCode(),
          expiresAt: new Date(Date.now() + env.INVITE_EXPIRATION_MINUTES * 60_000),
          rated: false,
          timeControl: tc,
          whiteMs: base,
          blackMs: base,
        });
      });
      const v = await publish(id);
      return { ok: true, ...v! };
    } catch (e) {
      if ((e as { code?: string }).code !== "23505") throw e; // code collision: retry
    }
  }
  return fail("server", "Could not create a room, please try again.");
}

export async function joinRoom(userId: string, rawCode: string): Promise<Ok | Fail> {
  const code = rawCode.trim().toUpperCase();
  const out = await db.transaction(async (tx): Promise<{ id: string } | Fail> => {
    const [found] = await tx.select().from(game).where(eq(game.code, code)).orderBy(sql`${game.createdAt} desc`).limit(1).for("update");
    if (!found) return fail("not_found", "No room with that code.");
    if (colorOf(found, userId)) return { id: found.id }; // already in it
    if (found.status === "cancelled") return fail("cancelled", "This room was cancelled.");
    if (found.status !== "waiting") return fail("occupied", "This room already has two players.");
    if (found.expiresAt && found.expiresAt.getTime() < Date.now()) {
      await tx.update(game).set({ status: "cancelled", reason: "abandoned" }).where(eq(game.id, found.id));
      return fail("expired", "This invitation has expired.", found.id);
    }
    const hostId = found.whiteId ?? found.blackId!;
    const busy = await assertFree(tx, [userId, hostId], found.id);
    if (busy) return busy;
    const r = await ratingsOf(tx, [userId, hostId]);
    const whiteId = found.whiteId ?? userId;
    const blackId = found.blackId ?? userId;
    await tx
      .update(game)
      .set({ status: "active", whiteId, blackId, whiteRating: r.get(whiteId), blackRating: r.get(blackId), lastMoveAt: new Date(), expiresAt: null })
      .where(eq(game.id, found.id));
    return { id: found.id };
  });
  if ("ok" in out) {
    if (out.error === "expired" && out.gameId) await publish(out.gameId);
    return out;
  }
  const v = await publish(out.id);
  return { ok: true, ...v! };
}

export async function cancelRoom(userId: string, gameId: string): Promise<Ok | Fail> {
  const done = await db.transaction(async (tx) => {
    const g = await lockGame(tx, gameId);
    if (!g || g.creatorId !== userId) return fail("forbidden", "Not your room.");
    if (g.status !== "waiting") return fail("bad_state", "The room can no longer be cancelled.");
    await tx.update(game).set({ status: "cancelled" }).where(eq(game.id, gameId));
    return null;
  });
  if (done) return done;
  return { ok: true, ...(await publish(gameId))! };
}

export function createMatch(a: string, b: string, tc: TimeControlId): Promise<Ok | Fail> {
  const [whiteId, blackId] = randomInt(2) ? [a, b] : [b, a];
  return createMatchAs(whiteId, blackId, tc, getTimeControl(tc).baseMs > 0); // unlimited games are casual
}

export interface MoveInput { from: string; to: string; promotion?: string; ply: number }

export async function makeMove(userId: string, gameId: string, m: MoveInput): Promise<Ok | Fail> {
  const out = await db.transaction(async (tx): Promise<Fail | null> => {
    const g = await lockGame(tx, gameId);
    if (!g) return fail("not_found", "Game not found.");
    const me = colorOf(g, userId);
    if (!me) return fail("forbidden", "You are not a player in this game.");
    if (g.status !== "active") return fail("bad_state", "This game is not in progress.");
    const sans = await movesOf(tx, gameId);
    if (m.ply !== sans.length) return fail("outdated", "Your board is out of date.");
    if (await flagIfExpired(tx, g, sans.length)) return fail("timeout", "Time is up.");
    const chess = replay(sans);
    if ((chess.turn() === "w" ? "white" : "black") !== me) return fail("not_your_turn", "It is not your turn.");
    let played;
    try {
      played = chess.move({ from: m.from, to: m.to, promotion: m.promotion });
    } catch {
      return fail("illegal", "Illegal move.");
    }
    const now = Date.now();
    const tc = getTimeControl(g.timeControl);
    const left = tc.baseMs === 0 ? 0 : (me === "white" ? g.whiteMs : g.blackMs) - (now - g.lastMoveAt.getTime()) + tc.incMs;
    await tx.insert(move).values({ gameId, ply: sans.length + 1, san: played.san });
    await tx
      .update(game)
      .set({ [me === "white" ? "whiteMs" : "blackMs"]: Math.max(0, left), lastMoveAt: new Date(now), drawOffer: null })
      .where(eq(game.id, gameId));
    const updated = { ...g, whiteMs: me === "white" ? left : g.whiteMs, blackMs: me === "black" ? left : g.blackMs };
    if (chess.isCheckmate()) await finish(tx, updated, me === "white" ? "1-0" : "0-1", "checkmate");
    else if (chess.isStalemate()) await finish(tx, updated, "1/2-1/2", "stalemate");
    else if (chess.isThreefoldRepetition()) await finish(tx, updated, "1/2-1/2", "repetition");
    else if (chess.isInsufficientMaterial()) await finish(tx, updated, "1/2-1/2", "insufficient-material");
    else if (chess.isDrawByFiftyMoves()) await finish(tx, updated, "1/2-1/2", "fifty-move");
    return null;
  });
  const v = await publish(gameId);
  return out ?? { ok: true, ...v! };
}

/** Shared skeleton for resign / draw actions on an active game by a participant. */
async function act(
  userId: string,
  gameId: string,
  fn: (tx: Tx, g: GameRow, me: Color) => Promise<Fail | null>,
): Promise<Ok | Fail> {
  const err = await db.transaction(async (tx) => {
    const g = await lockGame(tx, gameId);
    if (!g) return fail("not_found", "Game not found.");
    const me = colorOf(g, userId);
    if (!me) return fail("forbidden", "You are not a player in this game.");
    if (g.status !== "active") return fail("bad_state", "This game is not in progress.");
    if (await flagIfExpired(tx, g, (await movesOf(tx, gameId)).length)) return fail("timeout", "Time is up.");
    return fn(tx, g, me);
  });
  const v = await publish(gameId);
  return err ?? { ok: true, ...v! };
}

export const resign = (userId: string, gameId: string) =>
  act(userId, gameId, async (tx, g, me) => {
    await finish(tx, g, me === "white" ? "0-1" : "1-0", "resignation");
    return null;
  });

export const drawAction = (userId: string, gameId: string, action: "offer" | "accept" | "decline") =>
  act(userId, gameId, async (tx, g, me) => {
    const opp: Color = me === "white" ? "black" : "white";
    if (action === "accept" || (action === "offer" && g.drawOffer === opp)) {
      if (g.drawOffer !== opp) return fail("bad_state", "No draw offer to accept.");
      await finish(tx, g, "1/2-1/2", "agreement");
    } else if (action === "offer") {
      await tx.update(game).set({ drawOffer: me }).where(eq(game.id, g.id));
    } else {
      await tx.update(game).set({ drawOffer: null }).where(and(eq(game.id, g.id), eq(game.drawOffer, opp)));
    }
    return null;
  });

// Rematch requests live in memory only: losing one on restart is harmless.
const rematchRequests = new Map<string, Color>();

export async function rematch(userId: string, gameId: string): Promise<{ ok: true; newGameId?: string } | Fail> {
  const [g] = await db.select().from(game).where(eq(game.id, gameId));
  const me = g && colorOf(g, userId);
  if (!g || !me) return fail("forbidden", "You are not a player in this game.");
  if (g.status !== "finished") return fail("bad_state", "The game is not finished.");
  const pending = rematchRequests.get(gameId);
  if (!pending || pending === me) {
    rematchRequests.set(gameId, me);
    bus.emit("rematch-offer", gameId, me);
    return { ok: true };
  }
  rematchRequests.delete(gameId);
  // swap colors: the creator argument only decides who is listed first
  const res = await createMatchAs(g.blackId!, g.whiteId!, g.timeControl as TimeControlId, g.rated);
  if (!res.ok) return res;
  bus.emit("rematch-start", gameId, res.id);
  return { ok: true, newGameId: res.id };
}

async function createMatchAs(whiteId: string, blackId: string, tc: TimeControlId, rated: boolean): Promise<Ok | Fail> {
  const base = getTimeControl(tc).baseMs;
  const id = randomUUID();
  const busy = await db.transaction(async (tx) => {
    const busy = await assertFree(tx, [whiteId, blackId]);
    if (busy) return busy;
    const r = await ratingsOf(tx, [whiteId, blackId]);
    await tx.insert(game).values({
      id, status: "active", whiteId, blackId, creatorId: whiteId, rated, timeControl: tc,
      whiteMs: base, blackMs: base, whiteRating: r.get(whiteId), blackRating: r.get(blackId), lastMoveAt: new Date(),
    });
    return null;
  });
  if (busy) return busy;
  return { ok: true, ...(await publish(id))! };
}

export async function activeGameOf(userId: string): Promise<string | null> {
  const [g] = await db
    .select({ id: game.id })
    .from(game)
    .where(and(eq(game.status, "active"), or(eq(game.whiteId, userId), eq(game.blackId, userId))));
  return g?.id ?? null;
}

export const canView = (v: GameView, userId: string) =>
  v.status === "finished" || v.white?.id === userId || v.black?.id === userId;

