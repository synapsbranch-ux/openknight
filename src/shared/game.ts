// Types and pure helpers shared by client and server.

export type Color = "white" | "black";

export const TIME_CONTROLS = [
  { id: "1+0", label: "1 min", kind: "Bullet", baseMs: 60_000, incMs: 0 },
  { id: "3+0", label: "3 min", kind: "Blitz", baseMs: 180_000, incMs: 0 },
  { id: "5+0", label: "5 min", kind: "Blitz", baseMs: 300_000, incMs: 0 },
  { id: "3+2", label: "3 | 2", kind: "Blitz", baseMs: 180_000, incMs: 2000 },
  { id: "10+0", label: "10 min", kind: "Rapid", baseMs: 600_000, incMs: 0 },
  { id: "15+10", label: "15 | 10", kind: "Rapid", baseMs: 900_000, incMs: 10_000 },
  { id: "unlimited", label: "Unlimited", kind: "Casual", baseMs: 0, incMs: 0 },
] as const;

export type TimeControlId = (typeof TIME_CONTROLS)[number]["id"];
export const TIME_CONTROL_IDS = TIME_CONTROLS.map((t) => t.id) as [TimeControlId, ...TimeControlId[]];
export const getTimeControl = (id: string) => TIME_CONTROLS.find((t) => t.id === id) ?? TIME_CONTROLS[1];

export interface PlayerView {
  id: string;
  username: string;
  rating: number;
}

export interface GameView {
  id: string;
  status: "waiting" | "active" | "finished" | "cancelled";
  result: "1-0" | "0-1" | "1/2-1/2" | null;
  reason: string | null;
  rated: boolean;
  timeControl: TimeControlId;
  white: PlayerView | null;
  black: PlayerView | null;
  moves: string[]; // SAN, the single source of truth for the position
  whiteMs: number; // remaining at lastMoveAt
  blackMs: number;
  lastMoveAt: number; // server epoch ms
  serverNow: number;
  drawOffer: Color | null;
  ratingChange: { white: number; black: number } | null;
  code: string | null;
  expiresAt: number | null;
}

export const STANDARD_ELO_K = 32;

/** Standard Elo; returns the new rating for player A. */
export function eloUpdate(ra: number, rb: number, scoreA: number, k: number): number {
  const expected = 1 / (1 + 10 ** ((rb - ra) / 400));
  return Math.round(ra + k * (scoreA - expected));
}

export const RESULT_REASONS: Record<string, string> = {
  checkmate: "by checkmate",
  resignation: "by resignation",
  timeout: "on time",
  stalemate: "by stalemate",
  repetition: "by threefold repetition",
  "fifty-move": "by the fifty-move rule",
  "insufficient-material": "by insufficient material",
  agreement: "by agreement",
  abandoned: "— room expired",
};
