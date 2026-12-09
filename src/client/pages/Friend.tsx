import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ColorPicker, TimeControlPicker, type ColorChoice } from "../components/pickers";
import { call, useConnected } from "../lib/socket";
import type { GameView, TimeControlId } from "../../shared/game";

export function Friend() {
  const nav = useNavigate();
  const connected = useConnected(true);
  const [tc, setTc] = useState<TimeControlId>("10+0");
  const [color, setColor] = useState<ColorChoice>("random");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="panel mx-auto mt-8 flex w-[min(94vw,36rem)] flex-col gap-4 p-5">
      <h1 className="text-xl font-bold">Play a friend</h1>
      <p className="muted -mt-2 text-sm">Create a private room and share the link or code. Friend games are unranked.</p>
      <div><h2 className="mb-2 text-sm font-semibold">Time control</h2><TimeControlPicker value={tc} onChange={setTc} /></div>
      <div><h2 className="mb-2 text-sm font-semibold">Play as</h2><ColorPicker value={color} onChange={setColor} /></div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      <button
        className="btn btn-primary"
        disabled={busy || !connected}
        onClick={async () => {
          setBusy(true);
          const r = await call<GameView>("room:create", { timeControl: tc, color });
          setBusy(false);
          if (r.ok) nav(`/game/${r.id}`);
          else setErr(r.message);
        }}
      >
        {connected ? "Create room" : "Connecting…"}
      </button>
    </div>
  );
}
