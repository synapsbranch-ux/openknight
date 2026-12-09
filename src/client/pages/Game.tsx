import { Chess } from "chess.js";
import { Copy, Download, Flag, Handshake, RefreshCw, RotateCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { Color, GameView } from "../../shared/game";
import { getTimeControl } from "../../shared/game";
import { Board } from "../components/Board";
import { GameLayout, Modal, MoveList, PlayerBar, useTick } from "../components/ui";
import { useMe } from "../lib/auth";
import { downloadPgn, pgnOf, replay } from "../lib/chess";
import { resultText } from "../lib/result";
import { call, socket, useConnected } from "../lib/socket";
import { play } from "../lib/sound";

export function Game() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { me } = useMe();
  const connected = useConnected(true);
  const [game, setGame] = useState<GameView | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [online, setOnline] = useState<string[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [toast, setToast] = useState("");
  const [rematchFrom, setRematchFrom] = useState<Color | null>(null);
  const [resultOpen, setResultOpen] = useState(true);
  const [confirmResign, setConfirmResign] = useState(false);
  const skew = useRef(0); // server time minus local time
  const prevCount = useRef(-1);

  const apply = useCallback((v: GameView) => {
    skew.current = v.serverNow - Date.now();
    setGame((old) => {
      // sounds for moves that arrived from the server (own optimistic moves already played)
      if (prevCount.current >= 0 && v.moves.length > prevCount.current && v.moves.length > (old?.moves.length ?? 0)) {
        const san = v.moves[v.moves.length - 1]!;
        play(san.includes("+") || san.includes("#") ? "check" : san.includes("x") ? "capture" : "move");
      }
      if (old && old.status === "active" && v.status === "finished") play("end");
      prevCount.current = v.moves.length;
      return v;
    });
  }, []);

  // (re)join the game room on mount and after every reconnect: this resyncs board, clocks and history
  useEffect(() => {
    if (!connected) return;
    let live = true;
    void call<{ game: GameView }>("game:join", { gameId: id }).then((r) => {
      if (!live) return;
      if (r.ok) apply(r.game);
      else setNotFound(true);
    });
    return () => { live = false; };
  }, [connected, id, apply]);

  useEffect(() => {
    const onState = (v: GameView) => v.id === id && apply(v);
    const onPresence = (p: { gameId: string; online: string[] }) => p.gameId === id && setOnline(p.online);
    const onOffer = (p: { gameId: string; by: Color }) => p.gameId === id && setRematchFrom(p.by);
    const onStart = (p: { gameId: string; newGameId: string }) => p.gameId === id && nav(`/game/${p.newGameId}`);
    socket.on("game:state", onState);
    socket.on("presence", onPresence);
    socket.on("game:rematch-offer", onOffer);
    socket.on("game:rematch-start", onStart);
    return () => {
      socket.off("game:state", onState);
      socket.off("presence", onPresence);
      socket.off("game:rematch-offer", onOffer);
      socket.off("game:rematch-start", onStart);
    };
  }, [id, apply, nav]);

  useEffect(() => { setResultOpen(true); setRematchFrom(null); prevCount.current = -1; }, [id]);
  useTick(game?.status === "active");

  const { chess, last } = useMemo(() => replay(game?.moves ?? []), [game?.moves]);
  const myColor: Color | null = !game || !me ? null : game.white?.id === me.id ? "white" : game.black?.id === me.id ? "black" : null;
  const orientation: Color = (myColor ?? "white") === "white" ? (flipped ? "black" : "white") : flipped ? "white" : "black";
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3500); };

  if (notFound) return <p className="muted p-8 text-center">Game not found. <Link className="text-emerald-400" to="/">Go home</Link></p>;
  if (!game) return <p className="muted p-8 text-center">{connected ? "Loading game…" : "Connecting…"}</p>;

  // ---- waiting room ----
  if (game.status === "waiting" || (game.status === "cancelled" && game.moves.length === 0)) {
    const url = `${location.origin}/join/${game.code}`;
    const cancelled = game.status === "cancelled";
    return (
      <div className="panel mx-auto mt-8 flex w-[min(94vw,30rem)] flex-col items-center gap-4 p-6 text-center">
        <h1 className="text-xl font-bold">{cancelled ? "Room closed" : "Waiting for your friend…"}</h1>
        {cancelled ? (
          <p className="muted">This room was cancelled or expired.</p>
        ) : (
          <>
            <p className="muted text-sm">Share this link or code. {getTimeControl(game.timeControl).label} · you play {game.white ? "white" : "black"} · unranked</p>
            <div className="font-mono text-4xl font-bold tracking-[0.3em] text-emerald-400" data-testid="invite-code">{game.code}</div>
            <div className="input select-all truncate text-sm" data-testid="invite-url">{url}</div>
            <div className="flex w-full gap-2">
              <button className="btn flex-1" onClick={() => { void navigator.clipboard.writeText(url); say("Link copied"); }}><Copy size={16} /> Copy link</button>
              <button className="btn flex-1" onClick={() => { void navigator.clipboard.writeText(game.code ?? ""); say("Code copied"); }}><Copy size={16} /> Copy code</button>
            </div>
            <button className="btn btn-danger" onClick={async () => { await call("room:cancel", { gameId: id }); nav("/"); }}>Cancel room</button>
            {toast && <p role="status" className="text-sm text-emerald-400">{toast}</p>}
          </>
        )}
        {cancelled && <Link to="/play/friend" className="btn btn-primary">Create a new room</Link>}
      </div>
    );
  }

  const tc = getTimeControl(game.timeControl);
  const timed = tc.baseMs > 0;
  const turn: Color = chess.turn() === "w" ? "white" : "black";
  const active = game.status === "active";
  const clockOf = (c: Color) => {
    if (!timed) return null;
    const base = c === "white" ? game.whiteMs : game.blackMs;
    const running = active && turn === c;
    return running ? Math.max(0, base - (Date.now() + skew.current - game.lastMoveAt)) : base;
  };
  const player = (c: Color) => {
    const p = c === "white" ? game.white : game.black;
    return (
      <PlayerBar
        name={p?.username ?? "…"}
        rating={p?.rating}
        color={c}
        fen={chess.fen()}
        clockMs={clockOf(c)}
        running={active && turn === c}
        online={p ? online.includes(p.id) : undefined}
        delta={game.ratingChange?.[c]}
      />
    );
  };
  const top = orientation === "white" ? "black" : "white";
  const opp = myColor === "white" ? "black" : "white";

  function onMove(from: string, to: string, promotion?: "q" | "r" | "b" | "n") {
    if (!game) return;
    const probe = new Chess(chess.fen());
    const m = probe.move({ from, to, promotion });
    play(m.san.includes("+") ? "check" : m.captured ? "capture" : "move");
    prevCount.current = game.moves.length + 1;
    setGame({ ...game, moves: [...game.moves, m.san] }); // optimistic; the server broadcast replaces it
    void call("game:move", { gameId: id, from, to, promotion, ply: game.moves.length }).then((r) => {
      if (!r.ok) {
        say(r.message);
        void call<{ game: GameView }>("game:join", { gameId: id }).then((j) => j.ok && apply(j.game));
      }
    });
  }

  const movable = active && myColor ? myColor : null;
  const canAct = active && myColor !== null;
  const offeredToMe = game.drawOffer && game.drawOffer === opp;
  const pgn = () => pgnOf(game.moves, { white: game.white?.username ?? "?", black: game.black?.username ?? "?", result: game.result ?? "*", event: game.rated ? "OpenKnight rated game" : "OpenKnight game" });

  return (
    <>
      <GameLayout
        top={player(top)}
        bottom={player(top === "white" ? "black" : "white")}
        board={<Board fen={chess.fen()} orientation={orientation} movable={movable} lastMove={last} onMove={onMove} />}
        panel={
          <>
            <div className="border-b border-[var(--line)] p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{tc.label} · {tc.kind}</span>
                <span className="muted">{game.rated ? "Rated" : "Casual"}</span>
              </div>
              {!connected && <p className="mt-1 text-amber-400">Connection lost — reconnecting…</p>}
              {game.status === "finished" && <p className="mt-1 font-semibold text-emerald-400">{resultText(game.result, game.reason, myColor)}</p>}
              {active && <p className="muted mt-1">{turn === myColor ? "Your move" : myColor ? "Opponent's move" : `${turn} to move`}</p>}
              {toast && <p role="status" className="mt-1 text-amber-400">{toast}</p>}
            </div>
            <MoveList moves={game.moves} />
            {offeredToMe && canAct && (
              <div className="border-t border-[var(--line)] p-2 text-sm">
                <p className="mb-1">Your opponent offers a draw.</p>
                <div className="flex gap-2">
                  <button className="btn btn-primary flex-1" onClick={() => void call("game:draw", { gameId: id, action: "accept" })}>Accept</button>
                  <button className="btn flex-1" onClick={() => void call("game:draw", { gameId: id, action: "decline" })}>Decline</button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] p-2">
              {canAct && (
                <>
                  <button className="btn btn-danger" onClick={() => setConfirmResign(true)}><Flag size={16} /> Resign</button>
                  <button className="btn" disabled={game.drawOffer === myColor} onClick={async () => { const r = await call("game:draw", { gameId: id, action: "offer" }); say(r.ok ? "Draw offered" : r.message); }}>
                    <Handshake size={16} /> {game.drawOffer === myColor ? "Offered" : "Offer draw"}
                  </button>
                </>
              )}
              {game.status === "finished" && myColor && (
                <button className="btn btn-primary" onClick={async () => { const r = await call("game:rematch", { gameId: id }); if (!r.ok) say(r.message); else say("Rematch requested"); }}>
                  <RefreshCw size={16} /> {rematchFrom && rematchFrom !== myColor ? "Accept rematch" : "Rematch"}
                </button>
              )}
              <button className="btn" onClick={() => setFlipped((f) => !f)} aria-label="Flip board"><RotateCw size={16} /> Flip</button>
              <button className="btn" onClick={() => downloadPgn(pgn(), `openknight-${id.slice(0, 8)}`)}><Download size={16} /> PGN</button>
            </div>
          </>
        }
      />

      <Modal open={confirmResign} onClose={() => setConfirmResign(false)}>
        <h2 className="mb-3 text-lg font-bold">Resign this game?</h2>
        <div className="flex gap-2">
          <button className="btn flex-1" onClick={() => setConfirmResign(false)}>Keep playing</button>
          <button className="btn btn-danger flex-1" onClick={() => { setConfirmResign(false); void call("game:resign", { gameId: id }); }}>Resign</button>
        </div>
      </Modal>

      <Modal open={game.status === "finished" && resultOpen} onClose={() => setResultOpen(false)}>
        <h2 className="text-xl font-bold" data-testid="result">{resultText(game.result, game.reason, myColor)}</h2>
        <p className="muted mb-4 text-sm">
          {game.result} {game.ratingChange && myColor && <>· rating {game.ratingChange[myColor] >= 0 ? "+" : ""}{game.ratingChange[myColor]}</>}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {myColor && (
            <button className="btn btn-primary" onClick={async () => { const r = await call("game:rematch", { gameId: id }); if (r.ok) { setResultOpen(false); say("Rematch requested"); } }}>
              <RefreshCw size={16} /> {rematchFrom && rematchFrom !== myColor ? "Accept rematch" : "Rematch"}
            </button>
          )}
          <button className="btn" onClick={() => downloadPgn(pgn(), `openknight-${id.slice(0, 8)}`)}><Download size={16} /> PGN</button>
          <button className="btn" onClick={() => setResultOpen(false)}>Review board</button>
          <Link className="btn" to="/">Home</Link>
        </div>
      </Modal>
    </>
  );
}
