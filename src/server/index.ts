import { existsSync } from "node:fs";
import { resolve } from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { auth } from "./auth";
import { pool, runMigrations } from "./db";
import { env } from "./env";
import { resumeActiveGames } from "./games";
import { registerApi } from "./routes";
import { attachSockets } from "./sockets";


const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'", // Stockfish WASM
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
].join("; ");

async function main() {
  await runMigrations();

  const app = Fastify({ trustProxy: (_addr: string, hop: number) => hop < env.trustProxy, logger: { level: env.isProd ? "warn" : "info", redact: ["req.headers.cookie", "req.headers.authorization"] } });

  app.addHook("onSend", async (_req, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "same-origin");
    reply.header("Content-Security-Policy", CSP);
  });

  app.get("/health", async (_req, reply) => {
    try {
      await pool.query("select 1");
      return { status: "ok" };
    } catch {
      return reply.status(503).send({ status: "db_unavailable" });
    }
  });

  // Better Auth handler (Fastify <-> Web Request bridge)
  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    async handler(req, reply) {
      const url = new URL(req.url, env.baseUrl);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v) headers.append(k, Array.isArray(v) ? v.join(", ") : v);
      headers.set("x-forwarded-for", req.ip); // resolved by Fastify's trustProxy; used by auth rate limiting
      const body = req.method === "GET" || req.body == null ? undefined : JSON.stringify(req.body);
      const res = await auth.handler(new Request(url, { method: req.method, headers, body }));
      reply.status(res.status);
      res.headers.forEach((v, k) => k !== "set-cookie" && reply.header(k, v));
      const cookies = res.headers.getSetCookie();
      if (cookies.length) reply.header("set-cookie", cookies);
      return reply.send(res.body ? await res.text() : null);
    },
  });

  registerApi(app);

  const clientDir = resolve("dist/client");
  if (existsSync(clientDir)) {
    await app.register(fastifyStatic, {
      root: clientDir,
      wildcard: false,
      setHeaders: (res, path) => {
        res.header(
          "Cache-Control",
          path.includes("/assets/") ? "public, max-age=31536000, immutable" : path.endsWith(".html") ? "no-cache" : "public, max-age=86400",
        );
      },
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.method !== "GET" || req.url.startsWith("/api/")) return reply.status(404).send({ error: "not_found" });
      return reply.header("Cache-Control", "no-cache").sendFile("index.html");
    });
  }

  await app.ready();
  const io = attachSockets(app.server);
  await resumeActiveGames();
  await app.listen({ host: "0.0.0.0", port: env.PORT });

  let closing = false;
  const shutdown = async (sig: string) => {
    if (closing) return;
    closing = true;
    app.log.warn(`${sig} received, shutting down`);
    setTimeout(() => process.exit(1), 10_000).unref();
    await io.close();
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
