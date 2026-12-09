// Stockfish (WASM, single-threaded) in a Web Worker, loaded only when a computer game starts.
export const LEVELS = [
  { level: 1, name: "Beginner", skill: 0, depth: 1, randomMove: 0.35 },
  { level: 2, name: "Novice", skill: 1, depth: 1, randomMove: 0.15 },
  { level: 3, name: "Easy", skill: 3, depth: 2, randomMove: 0.05 },
  { level: 4, name: "Casual", skill: 5, depth: 3, randomMove: 0 },
  { level: 5, name: "Intermediate", skill: 8, depth: 5, randomMove: 0 },
  { level: 6, name: "Experienced", skill: 11, depth: 8, randomMove: 0 },
  { level: 7, name: "Advanced", skill: 14, depth: 11, randomMove: 0 },
  { level: 8, name: "Expert", skill: 16, movetime: 700, randomMove: 0 },
  { level: 9, name: "Master", skill: 19, movetime: 1200, randomMove: 0 },
  { level: 10, name: "Maximum strength", skill: 20, movetime: 3000, randomMove: 0 },
] as const;

export const ENGINE_URL = "/engine/stockfish-19-lite-single.js";

export class Engine {
  private worker: Worker | null = null;
  private listeners = new Set<(line: string) => void>();
  private token = 0;
  private ready: Promise<void> | null = null;
  private inFlight: Promise<unknown> = Promise.resolve(); // a stopped search still emits its own "bestmove"

  private start() {
    this.ready ??= new Promise<void>((resolve, reject) => {
      const w = new Worker(ENGINE_URL);
      this.worker = w;
      w.onmessage = (e) => this.listeners.forEach((l) => l(String(e.data)));
      w.onerror = () => reject(new Error("Could not load the chess engine."));
      const wait = (msg: string, then: () => void) => {
        const l = (line: string) => {
          if (line === msg) {
            this.listeners.delete(l);
            then();
          }
        };
        this.listeners.add(l);
      };
      wait("uciok", () => {
        w.postMessage("isready");
        wait("readyok", resolve);
      });
      w.postMessage("uci");
    });
    return this.ready;
  }

  /** Resolves with a UCI move (e.g. "e2e4"), or null if cancelled/disposed meanwhile. */
  async bestMove(fen: string, level: number, legalUci: string[], maxMs: number): Promise<string | null> {
    const my = ++this.token;
    await this.start();
    await this.inFlight;
    if (my !== this.token || !this.worker) return null;
    const cfg = LEVELS[level - 1]!;
    if (cfg.randomMove && Math.random() < cfg.randomMove) {
      await new Promise((r) => setTimeout(r, 400 + Math.random() * 600));
      return my === this.token ? legalUci[Math.floor(Math.random() * legalUci.length)]! : null;
    }
    const w = this.worker;
    w.postMessage("ucinewgame");
    w.postMessage(`setoption name Skill Level value ${cfg.skill}`);
    w.postMessage(`position fen ${fen}`);
    const go = "depth" in cfg ? `go depth ${cfg.depth} movetime ${Math.max(100, Math.min(maxMs, 2000))}` : `go movetime ${Math.max(100, Math.min(cfg.movetime, maxMs))}`;
    const search = new Promise<string | null>((resolve) => {
      const l = (line: string) => {
        if (!line.startsWith("bestmove")) return;
        this.listeners.delete(l);
        resolve(line.split(" ")[1] ?? null);
      };
      this.listeners.add(l);
      w.postMessage(go);
    });
    this.inFlight = search;
    const mv = await search;
    return my === this.token ? mv : null;
  }

  /** Cancel any search in flight; its promise resolves to null. */
  cancel() {
    this.token++;
    this.worker?.postMessage("stop");
  }

  dispose() {
    this.token++;
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.inFlight = Promise.resolve();
    this.listeners.clear();
  }
}
