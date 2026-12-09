import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { GameView } from "../../shared/game";
import { call, useConnected } from "../lib/socket";

export function Join() {
  const { code } = useParams();
  const nav = useNavigate();
  const connected = useConnected(true);
  const [input, setInput] = useState("");
  const [err, setErr] = useState<{ message: string; gameId?: string } | null>(null);
  const tried = useRef("");

  async function join(c: string) {
    setErr(null);
    const r = await call<GameView>("room:join", { code: c });
    if (r.ok) nav(`/game/${r.id}`, { replace: true });
    else setErr({ message: r.message, gameId: r.gameId });
  }

  useEffect(() => {
    if (code && connected && tried.current !== code) {
      tried.current = code;
      void join(code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, connected]);

  return (
    <div className="panel mx-auto mt-8 flex w-[min(94vw,26rem)] flex-col gap-3 p-5">
      <h1 className="text-xl font-bold">Join a game</h1>
      {code && !err && <p className="muted">Joining room <span className="font-mono text-emerald-400">{code}</span>…</p>}
      {err && (
        <p role="alert" className="text-red-400">
          {err.message} {err.gameId && <Link className="underline" to={`/game/${err.gameId}`}>Go to your game</Link>}
        </p>
      )}
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); nav(`/join/${input.trim().toUpperCase()}`); tried.current = ""; }}>
        <input className="input text-center font-mono text-2xl uppercase tracking-[0.3em]" maxLength={6} value={input} onChange={(e) => setInput(e.target.value)} placeholder="K7M9X2" aria-label="Invitation code" />
        <button className="btn btn-primary" disabled={input.trim().length < 6}>Join</button>
      </form>
    </div>
  );
}
