import { Chess, type Move } from "chess.js";

export const START_FEN = new Chess().fen();

export function replay(moves: string[]) {
  const chess = new Chess();
  let last: Move | null = null;
  for (const san of moves) last = chess.move(san);
  return { chess, last };
}

const START_COUNT: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** Pieces each side has captured (as piece types of the captured colour) and the material balance. */
export function captured(fen: string) {
  const counts: Record<"w" | "b", Record<string, number>> = { w: {}, b: {} };
  for (const ch of fen.split(" ")[0]!) {
    const lower = ch.toLowerCase();
    if (!(lower in START_COUNT)) continue;
    const side = ch === lower ? "b" : "w";
    counts[side][lower] = (counts[side][lower] ?? 0) + 1;
  }
  const lost = (side: "w" | "b") =>
    Object.entries(START_COUNT).flatMap(([t, n]) => Array<string>(Math.max(0, n - (counts[side][t] ?? 0))).fill(t));
  const material = (side: "w" | "b") => Object.entries(counts[side]).reduce((s, [t, n]) => s + VALUE[t]! * n, 0);
  return {
    byWhite: lost("b"), // black pieces white has taken
    byBlack: lost("w"),
    diff: material("w") - material("b"), // >0 white ahead
  };
}

export function pgnOf(moves: string[], h: { white: string; black: string; result: string; date?: Date; event?: string }) {
  const c = new Chess();
  for (const m of moves) c.move(m);
  const d = (h.date ?? new Date()).toISOString().slice(0, 10).replaceAll("-", ".");
  c.setHeader("Event", h.event ?? "OpenKnight game");
  c.setHeader("Site", location.origin);
  c.setHeader("Date", d);
  c.setHeader("White", h.white);
  c.setHeader("Black", h.black);
  c.setHeader("Result", h.result);
  return c.pgn();
}

export function downloadPgn(pgn: string, name = "openknight-game") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([pgn], { type: "application/x-chess-pgn" }));
  a.download = `${name}.pgn`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export const fmtClock = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  if (s < 10) return s.toFixed(1);
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};
