# Third-party notices

OpenKnight is licensed under **AGPL-3.0-only** (see `LICENSE`). It includes or depends on the following third-party work.

## Stockfish (chess engine) — GPL-3.0

`public/engine/stockfish-19-lite-single.js` and `.wasm` are the **Stockfish.js 19 "lite, single-threaded"** WebAssembly build.

- Stockfish.js: © 2026 Chess.com, LLC and contributors — <https://github.com/nmrugg/stockfish.js> — GPL-3.0 (full text in `public/engine/COPYING.txt`)
- Stockfish: © T. Romstad, M. Costalba, J. Kiiski, G. Linscott and the Stockfish developers — <https://github.com/official-stockfish/Stockfish> — GPL-3.0
- Neural network files by Chris Bao (sscg13) and the Stockfish team, embedded in the WASM binary.

**Provenance.** The two engine files are unmodified copies of `bin/stockfish-19-lite-single.js` and `bin/stockfish-19-lite-single.wasm` from the npm package `stockfish@19.0.1`
(sha256 `zLEw1/8pQIUxxH2Fmkn5HVnU9ILQWlPrGjIxpPYkyRo=` and `7k8RW9stMsrflsraEEoFtewlfXrW9XWCGQtJvHHwlt4=`, base64).
They were fetched from the npm registry's file CDN rather than installed because the full npm tarball is ~200 MB.

**Corresponding source and build instructions.** The complete source and the build scripts (`build.js`, emscripten) for exactly this version are at
<https://github.com/nmrugg/stockfish.js> (see the tag/release for 19.0.1 and its `README.md`); the upstream engine source is at <https://github.com/official-stockfish/Stockfish>.
OpenKnight does not modify the engine. It runs it unchanged in the visitor's browser (Web Worker) and talks to it over the UCI protocol.
The engine is combined with OpenKnight only by communicating through messages; both are distributed under GPL-compatible terms (GPLv3 / AGPLv3).

## Chess pieces — "cburnett" set — GPL-2.0-or-later

`public/pieces/*.svg` © [Colin M.L. Burnett](https://en.wikipedia.org/wiki/User:Cburnett), taken from the Lichess repository
(<https://github.com/lichess-org/lila/tree/master/public/piece/cburnett>), GPL-2.0-or-later.
The OpenKnight logo (`public/logo.svg`) is derived from the knight of this set and is therefore under the same license.

## Sounds

None. Game sounds are synthesized in the browser with the Web Audio API (`src/client/lib/sound.ts`).

## Fonts

None bundled; the UI uses the system font stack.

## Icons

[Lucide](https://lucide.dev) — ISC license.

## Software libraries (runtime)

| Library | License |
|---|---|
| [chess.js](https://github.com/jhlywa/chess.js) | BSD-2-Clause |
| [react-chessboard](https://github.com/Clariity/react-chessboard) | MIT |
| [Fastify](https://fastify.dev) and `@fastify/*` | MIT |
| [Socket.IO](https://socket.io) | MIT |
| [Better Auth](https://better-auth.com) | MIT |
| [Drizzle ORM](https://orm.drizzle.team) | Apache-2.0 |
| [node-postgres](https://node-postgres.com) | MIT |
| [React](https://react.dev), React Router | MIT |
| [Zod](https://zod.dev) | MIT |
| [Tailwind CSS](https://tailwindcss.com), [Vite](https://vite.dev) (build time) | MIT |

Exact versions are pinned in `pnpm-lock.yaml`. Each dependency's license text ships in its package under `node_modules`.

## Trademarks

OpenKnight is not affiliated with or endorsed by Chess.com or Lichess. No proprietary assets or source code from either service are used.
