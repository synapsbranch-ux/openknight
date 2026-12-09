// Dev tool: plays computer levels against each other in Node to sanity-check the difficulty ladder.
//   npx tsx scripts/calibrate.ts 1:2 3:5 ...      (level:level pairs; 0 = uniformly random mover)
// Games are capped at 100 plies and adjudicated on material, so results are indicative only (no Elo claims).
import { spawn } from "node:child_process";
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Chess } from "chess.js";
import { LEVELS } from "../src/client/lib/engine";

const dir = mkdtempSync(join(tmpdir(), "sf-"));
for (const ext of ["js", "wasm"]) copyFileSync(`public/engine/stockfish-19-lite-single.${ext}`, join(dir, `stockfish-19-lite-single.${ext === "js" ? "cjs" : "wasm"}`));
copyFileSync("public/engine/stockfish-19-lite-single.wasm", join(dir, "stockfish-19-lite-single.wasm"));

class Uci {
  p = spawn("node", [join(dir, "stockfish-19-lite-single.cjs")]);
  buf = "";
  waiters: ((l: string) => void)[] = [];
  constructor() {
    this.p.stdout.on("data", (d) => {
      this.buf += d;
      const lines = this.buf.split("\n");
      this.buf = lines.pop()!;
      for (const l of lines) this.waiters.forEach((w) => w(l.trim()));
    });
  }
  send(s: string) { this.p.stdin.write(s + "\n"); }
  until(prefix: string) {
    return new Promise<string>((res) => {
      const w = (l: string) => { if (l.startsWith(prefix)) { this.waiters = this.waiters.filter((x) => x !== w); res(l); } };
      this.waiters.push(w);
    });
  }
  async init() { this.send("uci"); await this.until("uciok"); this.send("isready"); await this.until("readyok"); }
}

async function pick(e: Uci | null, level: number, c: Chess): Promise<string> {
  const legal = c.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ""));
  if (level === 0 || !e) return legal[Math.floor(Math.random() * legal.length)]!;
  const cfg = LEVELS[level - 1]!;
  if (cfg.randomMove && Math.random() < cfg.randomMove) return legal[Math.floor(Math.random() * legal.length)]!;
  e.send(`setoption name Skill Level value ${cfg.skill}`);
  e.send(`position fen ${c.fen()}`);
  const wait = e.until("bestmove");
  e.send("depth" in cfg ? `go depth ${cfg.depth}` : `go movetime ${Math.min(cfg.movetime, 500)}`); // movetime capped for speed
  return (await wait).split(" ")[1]!;
}

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
async function game(white: number, black: number): Promise<number> {
  const ew = white ? new Uci() : null, eb = black ? new Uci() : null;
  await Promise.all([ew?.init(), eb?.init()]);
  const c = new Chess();
  while (!c.isGameOver() && c.history().length < 100) {
    const uci = await pick(c.turn() === "w" ? ew : eb, c.turn() === "w" ? white : black, c);
    c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  }
  ew?.p.kill(); eb?.p.kill();
  if (c.isCheckmate()) return c.turn() === "w" ? 0 : 1;
  let diff = 0;
  for (const p of c.board().flat()) if (p && p.type !== "k") diff += (p.color === "w" ? 1 : -1) * VAL[p.type]!;
  return diff >= 3 ? 1 : diff <= -3 ? 0 : 0.5;
}

for (const pair of process.argv.slice(2)) {
  const [a, b] = pair.split(":").map(Number) as [number, number];
  const n = 6;
  const res = await Promise.all(Array.from({ length: n }, (_, i) => (i % 2 ? game(b, a).then((r) => 1 - r) : game(a, b))));
  const score = res.reduce((s, r) => s + r, 0);
  console.log(`level ${a} vs level ${b}: ${score}/${n} for level ${a}`);
}
process.exit(0);
