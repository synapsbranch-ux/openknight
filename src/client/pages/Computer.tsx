import { Chess } from "chess.js";
import { Download, Flag, RefreshCw, RotateCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Color, TimeControlId } from "../../shared/game";
import { getTimeControl } from "../../shared/game";
import { Board } from "../components/Board";
import { ColorPicker, TimeControlPicker, type ColorChoice } from "../components/pickers";
import { GameLayout, Modal, MoveList, PlayerBar } from "../components/ui";
import { useMe } from "../lib/auth";
import { downloadPgn, pgnOf, replay } from "../lib/chess";
import { Engine, LEVELS } from "../lib/engine";
import { resultText } from "../lib/result";
import { play } from "../lib/sound";

interface Setup { id: number; level: number; color: Color; tc: TimeControlId }
interface Ended { result: "1-0" | "0-1" | "1/2-1/2"; reason: string }

export function Computer() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [level, setLevel] = useState(3);
  const [color, setColor] = useState<ColorChoice>("white");
  const [tc, setTc] = useState<TimeControlId>("10+0");

  if (setup) return <ComputerGame key={setup.id} setup={setup} onExit={() => setSetup(null)} />;
  return (
    <div className="panel mx-auto mt-8 flex w-[min(94vw,36rem)] flex-col gap-4 p-5">
      <h1 className="text-xl font-bold">Play the computer</h1>
      <p className="muted -mt-2 text-sm">Stockfish runs in your browser. Computer games never change your rating and need no account.</p>
      <div>
        <h2 className="mb-2 text-sm font-semibold">Difficulty: {level} · {LEVELS[level - 1]!.name}</h2>
        <input type="range" min={1} max={10} value={level} onChange={(e) => setLevel(+e.target.value)} className="w-full accent-emerald-500" aria-label="Difficulty level" />
        <div className="muted flex justify-between text-xs"><span>Beginner</span><span>Maximum</span></div>
      </div>
      <div><h2 className="mb-2 text-sm font-semibold">Play as</h2><ColorPicker value={color} onChange={setColor} /></div>
      <div><h2 className="mb-2 text-sm font-semibold">Time control</h2><TimeControlPicker value={tc} onChange={setTc} /></div>
      <button className="btn btn-primary" onClick={() => setSetup({ id: Date.now(), level, tc, color: color === "random" ? (Math.random() < 0.5 ? "white" : "black") : color })}>Start game</button>
    </div>
  );
}

function ComputerGame({ setup, onExit }: { setup: Setup; onExit: () => void }) {
  const { name } = useMe();
  const tcInfo = getTimeControl(setup.tc);
  const timed = tcInfo.baseMs > 0;
  const [moves, setMoves] = useState<string[]>([]);
  const [clocks, setClocks] = useState({ white: tcInfo.baseMs, black: tcInfo.baseMs });
  const [ended, setEnded] = useState<Ended | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [resultOpen, setResultOpen] = useState(true);
  const [error, setError] = useState("");
  const engine = useRef<Engine | null>(null);
  const lastTick = useRef(Date.now());
  const clocksRef = useRef(clocks);
  clocksRef.current = clocks;

  const { chess, last } = useMemo(() => replay(moves), [moves]);
  const turn: Color = chess.turn() === "w" ? "white" : "black";
  const mine = setup.color;
  const computer: Color = mine === "white" ? "black" : "white";

  // engine lifecycle: created lazily by the first search, always disposed on leave
  useEffect(() => {
    window.scrollTo(0, 0); // setup screen's scroll position must not carry into the game
    engine.current = new Engine();
    return () => engine.current?.dispose();
  }, []);

  const finishIfOver = useCallback((c: Chess): boolean => {
    let e: Ended | null = null;
    if (c.isCheckmate()) e = { result: c.turn() === "w" ? "0-1" : "1-0", reason: "checkmate" };
    else if (c.isStalemate()) e = { result: "1/2-1/2", reason: "stalemate" };
    else if (c.isThreefoldRepetition()) e = { result: "1/2-1/2", reason: "repetition" };
    else if (c.isInsufficientMaterial()) e = { result: "1/2-1/2", reason: "insufficient-material" };
    else if (c.isDrawByFiftyMoves()) e = { result: "1/2-1/2", reason: "fifty-move" };
    if (e) { setEnded(e); play("end"); }
    return !!e;
  }, []);

  const commit = useCallback((from: string, to: string, promotion?: string) => {
    const probe = new Chess(chess.fen());
    let m;
    try { m = probe.move({ from, to, promotion }); } catch { return; }
    play(m.san.includes("+") ? "check" : m.captured ? "capture" : "move");
    // increment goes to the side that just moved
    if (timed) setClocks((c) => ({ ...c, [turn]: c[turn] + tcInfo.incMs }));
    setMoves((ms) => [...ms, m.san]);
    finishIfOver(probe);
  }, [chess, finishIfOver, moves.length, tcInfo.incMs, timed, turn]);

  // computer's turn
  useEffect(() => {
    if (ended || turn !== computer) return;
    let live = true;
    const legal = chess.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ""));
    const budget = timed ? clocksRef.current[computer] / 25 : 5000;
    engine.current!.bestMove(chess.fen(), setup.level, legal, budget).then((uci) => {
      if (!live || !uci) return;
      commit(uci.slice(0, 2), uci.slice(2, 4), uci[4]);
    }).catch(() => live && setError("The chess engine could not be loaded."));
    return () => { live = false; engine.current?.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves.length, ended]);

  // local clock (display + flag); no server involved for computer games
  useEffect(() => {
    if (!timed || ended) return;
    lastTick.current = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      const dt = now - lastTick.current;
      lastTick.current = now;
      setClocks((c) => {
        const left = Math.max(0, c[turn] - dt);
        if (left === 0) {
          const winner: Color = turn === "white" ? "black" : "white";
          engine.current?.cancel();
          setEnded({ result: winner === "white" ? "1-0" : "0-1", reason: "timeout" });
          play("end");
        }
        return { ...c, [turn]: left };
      });
    }, 100);
    return () => clearInterval(t);
  }, [timed, ended, turn]);

  const resign = () => { engine.current?.cancel(); setEnded({ result: mine === "white" ? "0-1" : "1-0", reason: "resignation" }); play("end"); };
  const pgn = () => pgnOf(moves, {
    white: mine === "white" ? name || "Player" : `Stockfish (level ${setup.level})`,
    black: mine === "black" ? name || "Player" : `Stockfish (level ${setup.level})`,
    result: ended?.result ?? "*", event: "OpenKnight vs computer",
  });
  const orientation: Color = flipped ? computer : mine;
  const bar = (c: Color) => (
    <PlayerBar
      name={c === mine ? name || "You" : `Stockfish · ${LEVELS[setup.level - 1]!.name}`}
      color={c}
      fen={chess.fen()}
      clockMs={timed ? clocks[c] : null}
      running={!ended && turn === c}
      tag={c === computer ? `level ${setup.level}` : undefined}
    />
  );

  return (
    <>
      <GameLayout
        top={bar(orientation === "white" ? "black" : "white")}
        bottom={bar(orientation)}
        board={<Board fen={chess.fen()} orientation={orientation} movable={ended ? null : mine} lastMove={last} onMove={commit} />}
        panel={
          <>
            <div className="border-b border-[var(--line)] p-3 text-sm">
              <div className="flex justify-between"><span className="font-semibold">vs Computer · {tcInfo.label}</span><span className="muted">Unrated</span></div>
              {error && <p role="alert" className="mt-1 text-red-400">{error}</p>}
              {ended ? <p className="mt-1 font-semibold text-emerald-400">{resultText(ended.result, ended.reason, mine)}</p>
                : <p className="muted mt-1">{turn === mine ? "Your move" : "Computer is thinking…"}</p>}
            </div>
            <MoveList moves={moves} />
            <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] p-2">
              {!ended && <button className="btn btn-danger" onClick={resign}><Flag size={16} /> Resign</button>}
              <button className="btn" onClick={() => setFlipped((f) => !f)} aria-label="Flip board"><RotateCw size={16} /> Flip</button>
              <button className="btn" onClick={() => downloadPgn(pgn(), "openknight-vs-computer")}><Download size={16} /> PGN</button>
              <button className="btn" onClick={onExit}><RefreshCw size={16} /> New game</button>
            </div>
          </>
        }
      />
      <Modal open={!!ended && resultOpen} onClose={() => setResultOpen(false)}>
        <h2 className="mb-4 text-xl font-bold" data-testid="result">{ended && resultText(ended.result, ended.reason, mine)}</h2>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn btn-primary" onClick={onExit}>New game</button>
          <button className="btn" onClick={() => downloadPgn(pgn(), "openknight-vs-computer")}><Download size={16} /> PGN</button>
          <button className="btn col-span-2" onClick={() => setResultOpen(false)}>Review board</button>
        </div>
      </Modal>
    </>
  );
}
