import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { TimeControlId } from "../../shared/game";
import { TimeControlPicker } from "../components/pickers";
import { call, socket, useConnected } from "../lib/socket";

export function Online() {
  const nav = useNavigate();
  const connected = useConnected(true);
  const [tc, setTc] = useState<TimeControlId>("5+0");
  const [searching, setSearching] = useState(false);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState<{ message: string; gameId?: string } | null>(null);
  const tcRef = useRef(tc);
  tcRef.current = tc;

  async function join() {
    setErr(null);
    const r = await call<{ matched: boolean; gameId?: string }>("queue:join", { timeControl: tcRef.current });
    if (!r.ok) {
      setSearching(false);
      return setErr({ message: r.message, gameId: r.gameId });
    }
    if (r.matched && r.gameId) nav(`/game/${r.gameId}`);
    else setSearching(true);
  }

  useEffect(() => {
    const found = ({ gameId }: { gameId: string }) => nav(`/game/${gameId}`);
    const timeout = () => { setSearching(false); setErr({ message: "No opponent found. Try again or pick another time control." }); };
    socket.on("match:found", found);
    socket.on("queue:timeout", timeout);
    return () => {
      socket.off("match:found", found);
      socket.off("queue:timeout", timeout);
      void call("queue:leave");
    };
  }, [nav]);

  // after a reconnect the server forgot us: queue again
  useEffect(() => {
    if (searching && connected) void join();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  useEffect(() => {
    if (!searching) return setSecs(0);
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [searching]);

  return (
    <div className="panel mx-auto mt-8 flex w-[min(94vw,36rem)] flex-col gap-4 p-5">
      <h1 className="text-xl font-bold">Play online</h1>
      {!searching ? (
        <>
          <p className="muted -mt-2 text-sm">You will be paired with a real player who picked the same time control. Ranked except for unlimited games.</p>
          <TimeControlPicker value={tc} onChange={setTc} />
          {err && (
            <p role="alert" className="text-sm text-red-400">
              {err.message} {err.gameId && <Link className="underline" to={`/game/${err.gameId}`}>Return to your game</Link>}
            </p>
          )}
          <button className="btn btn-primary" disabled={!connected} onClick={join}>{connected ? "Find opponent" : "Connecting…"}</button>
        </>
      ) : (
        <div className="flex flex-col items-center gap-3 py-6">
          <Loader2 className="animate-spin text-emerald-400" size={36} />
          <p className="font-semibold">Searching for an opponent…</p>
          <p className="muted text-sm">{secs}s · waiting for another player to pick the same time control. Keep this page open.</p>
          <button className="btn" onClick={async () => { await call("queue:leave"); setSearching(false); }}>Cancel</button>
        </div>
      )}
    </div>
  );
}
