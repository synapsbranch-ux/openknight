import { Bot, Hash, Swords, Users } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useConfig } from "../App";
import { Modal } from "../components/ui";
import { useMe } from "../lib/auth";
import { useJson } from "../lib/api";
import { RecentGames, type ProfileData } from "./Profile";

function Action({ to, onClick, icon, title, sub }: { to?: string; onClick?: () => void; icon: React.ReactNode; title: string; sub: string }) {
  const cls = "panel flex items-center gap-4 p-5 text-left transition hover:border-emerald-600 hover:bg-[var(--panel2)]";
  const body = (
    <>
      <span className="rounded-lg bg-emerald-500/15 p-3 text-emerald-400">{icon}</span>
      <span>
        <span className="block text-lg font-bold">{title}</span>
        <span className="muted text-sm">{sub}</span>
      </span>
    </>
  );
  return to ? <Link to={to} className={cls}>{body}</Link> : <button onClick={onClick} className={cls}>{body}</button>;
}

export function Home() {
  const cfg = useConfig();
  const { me, name } = useMe();
  const nav = useNavigate();
  const [codeOpen, setCodeOpen] = useState(false);
  const [code, setCode] = useState("");
  const active = useJson<{ id: string | null }>(me ? "/api/active-game" : null);
  const profile = useJson<ProfileData>(me ? `/api/profile/${me.username ?? name}` : null);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{cfg.tagline}</h1>
        <p className="muted mt-2">Free, self-hosted chess. Play a friend, find an opponent, or take on the computer.</p>
      </div>
      {active.data?.id && (
        <Link to={`/game/${active.data.id}`} className="panel mb-4 flex items-center justify-between border-emerald-600 p-4 font-semibold hover:bg-[var(--panel2)]">
          <span>You have a game in progress</span>
          <span className="text-emerald-400">Resume →</span>
        </Link>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Action to="/play/online" icon={<Swords />} title="Play Online" sub="Find an opponent in seconds" />
        <Action to="/play/friend" icon={<Users />} title="Play a Friend" sub="Create a private room" />
        <Action to="/play/computer" icon={<Bot />} title="Play Computer" sub="10 levels, no account needed" />
        <Action onClick={() => setCodeOpen(true)} icon={<Hash />} title="Join with a Code" sub="Enter a 6-character code" />
      </div>

      {me && profile.data && (
        <section className="panel mt-8 p-4">
          <div className="mb-3 grid grid-cols-4 gap-2 text-center">
            {[["Rating", profile.data.rating], ["Games", profile.data.stats.total], ["Wins", profile.data.stats.wins], ["Win rate", `${profile.data.stats.winRate}%`]].map(([k, v]) => (
              <div key={k}>
                <div className="text-2xl font-bold text-emerald-400">{v}</div>
                <div className="muted text-xs">{k}</div>
              </div>
            ))}
          </div>
          <h2 className="mb-1 text-sm font-semibold">Recent games</h2>
          <RecentGames games={profile.data.recent.slice(0, 5)} />
        </section>
      )}

      <Modal open={codeOpen} onClose={() => setCodeOpen(false)}>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) nav(`/join/${code.trim().toUpperCase()}`);
          }}
        >
          <h2 className="text-lg font-bold">Join with a code</h2>
          <input autoFocus className="input text-center font-mono text-2xl uppercase tracking-[0.3em]" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="K7M9X2" aria-label="Invitation code" />
          <div className="flex gap-2">
            <button type="button" className="btn flex-1" onClick={() => setCodeOpen(false)}>Cancel</button>
            <button className="btn btn-primary flex-1" disabled={code.trim().length < 6}>Join</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
