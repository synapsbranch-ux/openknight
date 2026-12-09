import { describe, expect, it } from "vitest";
import { eloUpdate } from "../src/shared/game";
import { captured, pgnOf, replay } from "../src/client/lib/chess";

describe("elo", () => {
  it("is symmetric and zero-sum for equal ratings", () => {
    expect(eloUpdate(1200, 1200, 1, 32)).toBe(1216);
    expect(eloUpdate(1200, 1200, 0, 32)).toBe(1184);
    expect(eloUpdate(1200, 1200, 0.5, 32)).toBe(1200);
  });
  it("rewards upsets more", () => {
    expect(eloUpdate(1000, 1400, 1, 32) - 1000).toBeGreaterThan(eloUpdate(1400, 1000, 1, 32) - 1400);
  });
});

describe("chess helpers", () => {
  it("tracks captured material", () => {
    const { chess } = replay(["e4", "d5", "exd5"]);
    const c = captured(chess.fen());
    expect(c.byWhite).toEqual(["p"]);
    expect(c.diff).toBe(1);
  });
  it("exports PGN with headers", () => {
    (globalThis as { location?: unknown }).location = { origin: "http://x" };
    const pgn = pgnOf(["f3", "e5", "g4", "Qh4#"], { white: "a", black: "b", result: "0-1" });
    expect(pgn).toContain('[White "a"]');
    expect(pgn).toContain("Qh4#");
  });
});
