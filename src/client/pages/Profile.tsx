import { Link, useParams } from "react-router-dom";
import { Avatar } from "../components/ui";
import { useJson } from "../lib/api";

export interface ProfileData {
  username: string;
  rating: number;
  joined: string;
  stats: { total: number; wins: number; losses: number; draws: number; winRate: number };
  recent: { id: string; outcome: "win" | "loss" | "draw"; reason: string; rated: boolean; timeControl: string; endedAt: string; delta: number | null; opponent: string; opponentRating: number | null }[];
}

const COLORS = { win: "text-emerald-400", loss: "text-red-400", draw: "muted" };

export function RecentGames({ games }: { games: ProfileData["recent"] }) {
  if (!games.length) return <p className="muted py-3 text-center text-sm">No games yet.</p>;
  return (
    <ul className="divide-y divide-[var(--line)]">
      {games.map((g) => (
        <li key={g.id}>
          <Link to={`/game/${g.id}`} className="flex items-center gap-3 px-1 py-2 text-sm hover:bg-[var(--panel2)]">
            <span className={`w-10 font-bold uppercase ${COLORS[g.outcome]}`}>{g.outcome}</span>
            <span className="flex-1 truncate">vs {g.opponent} {g.opponentRating ? <span className="muted">({g.opponentRating})</span> : null}</span>
            <span className="muted hidden sm:inline">{g.timeControl} · {g.rated ? "rated" : "casual"}</span>
            {g.delta != null && <span className={g.delta >= 0 ? "text-emerald-400" : "text-red-400"}>{g.delta >= 0 ? "+" : ""}{g.delta}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Profile() {
  const { username } = useParams();
  const { data, loading, error } = useJson<ProfileData>(`/api/profile/${username}`);
  if (loading) return <p className="muted p-8 text-center">Loading…</p>;
  if (error || !data) return <p className="muted p-8 text-center">Player not found.</p>;
  const s = data.stats;
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="mb-4 flex items-center gap-4">
        <Avatar name={data.username} size={64} />
        <div>
          <h1 className="text-2xl font-bold">{data.username}</h1>
          <p className="muted text-sm">Joined {new Date(data.joined).toLocaleDateString()}</p>
        </div>
        <div className="ml-auto text-right">
          <div className="text-3xl font-extrabold text-emerald-400">{data.rating}</div>
          <div className="muted text-xs">Rating</div>
        </div>
      </div>
      <div className="panel mb-4 grid grid-cols-5 gap-2 p-4 text-center">
        {[["Games", s.total], ["Wins", s.wins], ["Losses", s.losses], ["Draws", s.draws], ["Win rate", `${s.winRate}%`]].map(([k, v]) => (
          <div key={k}><div className="text-xl font-bold">{v}</div><div className="muted text-xs">{k}</div></div>
        ))}
      </div>
      <div className="panel p-4">
        <h2 className="mb-1 font-semibold">Recent games</h2>
        <RecentGames games={data.recent} />
      </div>
    </div>
  );
}
