import type { Server as HttpServer } from "node:http";
import { fromNodeHeaders } from "better-auth/node";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import { TIME_CONTROL_IDS } from "../shared/game";
import { auth } from "./auth";
import * as games from "./games";
import { joinQueue, leaveQueue, leaveQueueBySocket, setMatchListener, sweepQueue } from "./matchmaking";
import { env } from "./env";

const gameId = z.object({ gameId: z.string().min(1).max(64) });
const tcSchema = z.enum(TIME_CONTROL_IDS);
const inviteAttempts = new Map<string, number[]>(); // userId -> timestamps

/** Max 10 invitation-code attempts per minute per user (brute-force protection). */
function inviteAllowed(userId: string) {
  const now = Date.now();
  const recent = (inviteAttempts.get(userId) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  inviteAttempts.set(userId, recent);
  return recent.length <= 10;
}

export function attachSockets(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 10_000,
    pingInterval: 8000, // detect dead connections within ~16s (default is 45s)
    pingTimeout: 8000,
    allowRequest: (req, cb) => {
      const origin = req.headers.origin;
      cb(null, !origin || origin === env.baseUrl || (!env.isProd && origin === "http://localhost:5173"));
    },
  });

  io.use(async (socket, next) => {
    try {
      const s = await auth.api.getSession({ headers: fromNodeHeaders(socket.request.headers) });
      if (!s) return next(new Error("unauthorized"));
      socket.data.userId = s.user.id;
      socket.data.rating = (s.user as { rating?: number }).rating ?? env.DEFAULT_ELO;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  // Token bucket per socket: bursts of 30 events, 10/s sustained. Persistent abusers are dropped.
  io.use((socket, next) => {
    let tokens = 30;
    let last = Date.now();
    let strikes = 0;
    socket.use((_ev, nxt) => {
      const now = Date.now();
      tokens = Math.min(30, tokens + ((now - last) / 1000) * 10);
      last = now;
      if (tokens < 1) {
        if (++strikes > 50) socket.disconnect(true);
        return nxt(new Error("rate_limited"));
      }
      tokens -= 1;
      nxt();
    });
    next();
  });

  async function presence(id: string) {
    const socks = await io.in(`game:${id}`).fetchSockets();
    io.to(`game:${id}`).emit("presence", { gameId: id, online: [...new Set(socks.map((s) => s.data.userId as string))] });
  }

  function on<S extends z.ZodTypeAny>(
    socket: Socket,
    event: string,
    schema: S,
    handler: (data: z.infer<S>, userId: string) => Promise<unknown>,
  ) {
    socket.on(event, async (raw: unknown, ack?: (r: unknown) => void) => {
      const reply = typeof ack === "function" ? ack : () => {};
      const parsed = schema.safeParse(raw ?? {});
      if (!parsed.success) return reply({ ok: false, error: "invalid", message: "Invalid request." });
      try {
        reply(await handler(parsed.data, socket.data.userId));
      } catch (e) {
        console.error(`socket ${event} failed`, e instanceof Error ? e.message : e);
        reply({ ok: false, error: "server", message: "Something went wrong." });
      }
    });
  }

  io.on("connection", (socket) => {
    const userId: string = socket.data.userId;
    void socket.join(`user:${userId}`);

    on(socket, "game:join", gameId, async ({ gameId: id }) => {
      const v = await games.getView(id);
      if (!v || !games.canView(v, userId)) return { ok: false, error: "not_found", message: "Game not found." };
      await socket.join(`game:${id}`);
      void presence(id);
      return { ok: true, game: v };
    });

    on(socket, "room:create", z.object({ timeControl: tcSchema, color: z.enum(["white", "black", "random"]) }), (d) =>
      games.createRoom(userId, d.timeControl, d.color),
    );
    on(socket, "room:join", z.object({ code: z.string().min(1).max(12) }), async (d) =>
      inviteAllowed(userId)
        ? games.joinRoom(userId, d.code)
        : { ok: false, error: "rate_limited", message: "Too many attempts. Wait a minute." },
    );
    on(socket, "room:cancel", gameId, (d) => games.cancelRoom(userId, d.gameId));

    on(
      socket,
      "game:move",
      z.object({
        gameId: z.string().max(64),
        from: z.string().regex(/^[a-h][1-8]$/),
        to: z.string().regex(/^[a-h][1-8]$/),
        promotion: z.enum(["q", "r", "b", "n"]).optional(),
        ply: z.number().int().min(0).max(1000),
      }),
      (d) => games.makeMove(userId, d.gameId, d),
    );
    on(socket, "game:resign", gameId, (d) => games.resign(userId, d.gameId));
    on(socket, "game:draw", z.object({ gameId: z.string().max(64), action: z.enum(["offer", "accept", "decline"]) }), (d) =>
      games.drawAction(userId, d.gameId, d.action),
    );
    on(socket, "game:rematch", gameId, (d) => games.rematch(userId, d.gameId));

    on(socket, "queue:join", z.object({ timeControl: tcSchema }), async (d) => {
      // rating is read fresh from the DB-backed view of the user via the session at connect; good enough for pairing
      return joinQueue({ userId, socketId: socket.id, tc: d.timeControl, rating: socket.data.rating });
    });
    on(socket, "queue:leave", z.object({}), async () => ({ ok: leaveQueue(userId) || true }));

    socket.on("disconnecting", () => {
      leaveQueueBySocket(socket.id);
      for (const r of socket.rooms) if (r.startsWith("game:")) setTimeout(() => void presence(r.slice(5)), 0);
    });
  });

  games.bus.on("update", (v) => io.to(`game:${v.id}`).emit("game:state", v));
  games.bus.on("rematch-offer", (id, by) => io.to(`game:${id}`).emit("game:rematch-offer", { gameId: id, by }));
  games.bus.on("rematch-start", (id, newGameId) => io.to(`game:${id}`).emit("game:rematch-start", { gameId: id, newGameId }));
  setMatchListener((ids, id) => ids.forEach((u) => io.to(`user:${u}`).emit("match:found", { gameId: id })));

  const sweeper = setInterval(() => {
    for (const u of sweepQueue()) io.to(`user:${u}`).emit("queue:timeout");
    void games.expireRooms().catch((e) => console.error("expireRooms failed", e));
  }, 30_000);
  sweeper.unref();

  return io;
}
