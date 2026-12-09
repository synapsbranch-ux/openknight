import { Link } from "react-router-dom";
import { Avatar } from "../components/ui";
import { useJson } from "../lib/api";

export function Leaderboard() {
  const { data, loading } = useJson<{ username: string; rating: number; games: number }[]>("/api/leaderboard");
  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="mb-4 text-2xl font-bold">Leaderboard</h1>
      <div className="panel divide-y divide-[var(--line)]">
        {loading && <p className="muted p-4">Loading…</p>}
        {data?.length === 0 && <p className="muted p-4">No ranked games have been played yet.</p>}
        {data?.map((p, i) => (
          <Link key={p.username} to={`/profile/${p.username}`} className="flex items-center gap-3 p-3 hover:bg-[var(--panel2)]">
            <span className="muted w-6 text-right">{i + 1}</span>
            <Avatar name={p.username} />
            <span className="flex-1 font-semibold">{p.username}</span>
            <span className="muted text-sm">{p.games} games</span>
            <span className="w-14 text-right font-bold text-emerald-400">{p.rating}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
