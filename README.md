# consoul

consoul is an original browser gaming platform inspired by the TV + phone party-console experience. A big screen opens a game room, phones join with a code/QR, and the **first phone to join becomes the host** that controls the room.

This repo includes the platform engine plus two bundled games: **Lane Dash** (solo driving test) and **Ludo Royale** (real multiplayer validation).

## What works

- Game library with categories, search, and game detail pages
- Console flow (`/play/:code`): create session, QR/manual code join, lobby, in-game, disconnected, finished states
- Phone controller flow (`/controller`): join by code/name, reconnect token, lobby, game controls
- Real-time multiplayer via Socket.IO (no fake players)
- Host model: first phone to join is host; host phone starts/finishes/closes; TV is display-only
- Sandboxed iframe game SDK (`window.Consoul`) with postMessage bridge
- Lane Dash (solo, 1 player): quick driving/dodging test with big-screen road, phone steering, crash/result/replay flow
- Ludo (2–4 players): roll/move/capture/home-lane rules, turn handling, reconnect grace, result flow
- Admin dashboard: login, stats, session list, game CRUD/feature/availability, category CRUD, image upload, registry refresh
- SQLite persistence (`node:sqlite`, zero native DB package)

## Stack

- Client: React 18, TypeScript, Vite, Tailwind CSS, socket.io-client
- Server: Node.js, Express, Socket.IO, Zod, cookie-parser, multer
- DB: SQLite via built-in `node:sqlite`
- Tests: Vitest + integration lifecycle test (Playwright installed for browser e2e)

## Project layout

```text
client/    web app (home, games, console, controller, admin, docs)
server/    API, sockets, DB, session engine, game registry
shared/    shared types/protocol/ids + game SDK
games/     file-based games (ludo)
tests/     unit + integration tests
```

## Quick start

### Requirements
- Node.js 22+ (Node 24+ recommended; uses built-in `node:sqlite`)

### Install
```bash
npm install
```

### Configure
```bash
cp .env.example .env
```
Default admin password is `consoul-admin` (change it before exposing the app).

### Run dev (client + server)
```bash
npm run dev
```
- Web: http://localhost:5173
- API: http://localhost:4000

For the fastest solo test, open **Games → Lane Dash → Start playing now**, join with one phone, and press **Start game** on that phone. The first phone is host even with only one player.

## Scripts

```bash
npm run dev          # server + client
npm run build        # client production build
npm run start        # server (serves API; serves client/dist when built)
npm test             # vitest unit + integration
```

## How play works

1. Display creates a session (`POST /api/sessions`) and gets a 6-digit code + display-only `screenToken`.
2. Display joins socket room as screen.
3. Phones join with `player:join` (code + name). First phone becomes **host**.
4. Host starts the round when minimum players are connected.
5. Phones send `player:input`; server validates/rate-limits and relays to screen.
6. Screen publishes per-player control state (`game:state` -> `control:state`).
7. Screen may propose result (`game:result`); host confirms with `game:finish`.
8. Host can replay or close the room.

If the host phone disconnects, the room waits 20 seconds for reconnect; after that the longest-present connected phone is promoted.

## Adding games

See [`HOW_TO_ADD_GAMES.md`](./HOW_TO_ADD_GAMES.md). The short version:

1. Create `games/<id>/consoul.game.json`
2. Add `screen.html` (+ optional `controller.html`)
3. Use `/sdk/consoul.js` (`Consoul.screen(...)` / `Consoul.controller(...)`)
4. Restart server or use Admin -> Refresh registry

## Docs

- [`RESEARCH_AND_REVERSE_ENGINEERING.md`](./RESEARCH_AND_REVERSE_ENGINEERING.md) — AirConsole behavioral reference notes
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — system design, events, security, game bridge
- [`HOW_TO_ADD_GAMES.md`](./HOW_TO_ADD_GAMES.md) — game package/SDK guide

## Security notes

- Socket payloads validated with Zod; API/session/admin rate limits enabled.
- Display token cannot control room actions.
- Admin cookie is HttpOnly/signed; admin password/config via env.
- Uploaded images are MIME-checked (SVG rejected) and served with `nosniff` + restrictive CSP.
- Game iframes are sandboxed and communicate only via the narrow postMessage bridge.

## Notes

- Sessions are in-memory for realtime play; DB stores metadata/history/stats. A server restart drops active live rooms.
- SQLite is the default local DB for zero setup. The schema is simple and can be ported to Postgres later.
