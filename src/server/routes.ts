import type { FastifyInstance } from "fastify";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth";
import { pool } from "./db";
import { activeGameOf } from "./games";
import { env } from "./env";

export function registerApi(app: FastifyInstance) {
  // lets the home page offer a way back into a game after closing the tab
  app.get("/api/active-game", async (req) => {
    const s = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    return { id: s ? await activeGameOf(s.user.id) : null };
  });

  app.get("/api/config", async () => ({
    appName: env.APP_NAME,
    tagline: env.APP_TAGLINE,
    allowRegistration: env.ALLOW_REGISTRATION,
    sourceUrl: env.SOURCE_URL,
  }));

  app.get<{ Params: { username: string } }>("/api/profile/:username", async (req, reply) => {
    const { rows: u } = await pool.query(
      `select id, coalesce(display_username, username) as username, rating, created_at from "user" where username = $1`,
      [req.params.username.toLowerCase()],
    );
    if (!u[0]) return reply.status(404).send({ error: "not_found" });
    const id = u[0].id;
    const { rows: s } = await pool.query(
      `select count(*)::int as total,
              count(*) filter (where (white_id = $1 and result = '1-0') or (black_id = $1 and result = '0-1'))::int as wins,
              count(*) filter (where result = '1/2-1/2')::int as draws
         from game where status = 'finished' and (white_id = $1 or black_id = $1)`,
      [id],
    );
    const { total, wins, draws } = s[0];
    const { rows: recent } = await pool.query(
      `select g.id, g.result, g.reason, g.rated, g.time_control, g.ended_at, g.white_id = $1 as is_white,
              case when g.white_id = $1 then g.white_delta else g.black_delta end as delta,
              coalesce(o.display_username, o.username) as opponent,
              case when g.white_id = $1 then g.black_rating else g.white_rating end as opponent_rating
         from game g join "user" o on o.id = case when g.white_id = $1 then g.black_id else g.white_id end
        where g.status = 'finished' and (g.white_id = $1 or g.black_id = $1)
        order by g.ended_at desc limit 10`,
      [id],
    );
    return {
      username: u[0].username,
      rating: u[0].rating,
      joined: u[0].created_at,
      stats: { total, wins, losses: total - wins - draws, draws, winRate: total ? Math.round((wins / total) * 100) : 0 },
      recent: recent.map((g) => ({
        id: g.id,
        outcome: g.result === "1/2-1/2" ? "draw" : (g.result === "1-0") === g.is_white ? "win" : "loss",
        reason: g.reason,
        rated: g.rated,
        timeControl: g.time_control,
        endedAt: g.ended_at,
        delta: g.delta,
        opponent: g.opponent,
        opponentRating: g.opponent_rating,
      })),
    };
  });

  app.get("/api/leaderboard", async () => {
    const { rows } = await pool.query(
      `select coalesce(u.display_username, u.username) as username, u.rating, count(g.id)::int as games
         from "user" u join game g on g.rated and g.status = 'finished' and (g.white_id = u.id or g.black_id = u.id)
        group by u.id order by u.rating desc, games desc limit 50`,
    );
    return rows;
  });
}
