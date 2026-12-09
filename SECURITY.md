# Security

## Reporting a vulnerability

Please report security issues privately through GitHub's **"Report a vulnerability"** button on the
[Security tab](https://github.com/synapsbranch-ux/openknight/security/advisories/new) instead of opening a public issue.
We will acknowledge reports as soon as we can and credit reporters who want it.

## What OpenKnight does

- Passwords are hashed and sessions managed by [Better Auth](https://better-auth.com); session cookies are `HttpOnly`, `SameSite=Lax` and `Secure` on HTTPS deployments.
- Sign-in / sign-up / change-password endpoints are rate limited per client IP. Invitation-code attempts are limited to 10 per minute per user. WebSocket events are token-bucket limited per connection.
- Invitation codes are 6 characters from a 32-symbol alphabet drawn with `crypto.randomInt`, and expire after `INVITE_EXPIRATION_MINUTES` (default 30).
- The server is authoritative for every multiplayer game: it re-derives the position from stored moves, checks identity, color, turn, legality, clock and move sequence, and never trusts client-provided clocks, results or ratings.
- All socket payloads are validated with Zod; all database access goes through parameterized queries (Drizzle / `pg`).
- WebSocket and auth requests are origin-checked against `BETTER_AUTH_URL`. A restrictive Content-Security-Policy is sent with every response.
- Configuration is validated at startup; no secrets are committed, and cookies / auth headers are redacted from logs.

## Known limits

- **Engine assistance is not detected.** There is no anti-cheat. Players can use external chess engines in rated games.
- Matchmaking, rate-limit counters and rematch requests live in process memory, so run **one replica**.
- Behind a proxy, set `TRUST_PROXY` to the number of proxy hops (Railway: `1`, set automatically). If it is wrong, per-IP rate limiting can be bypassed or can collapse into one shared bucket.
- Email verification and password reset by email are intentionally not included (no mail service is required).
