# CONSOUL

CONSOUL is an open, AirConsole-style browser gaming platform. Your **TV/PC browser is the console** (the big screen), and each player's **phone browser is the controller**. No installs, no cables — open a game, share a code, and play together in real time.

This repo contains the full platform engine plus two bundled games:
- **Lane Dash** — a 1-player solo driving game for quick testing.
- **Ludo Royale** — a 2–4 player real-time multiplayer game that proves the full session flow.

## The console (what it is)

The **console** is the big-screen page at `/play/:code`. It is the shared display everyone in the room looks at — like a game console connected to a TV.

![CONSOUL console lobby](docs/screenshots/console-lobby.png)

What the console shows and means:

- **Session code** (e.g. `792 510`) — the room key. Phones join this exact room.
- **QR code + join URL** — scan or type the URL on a phone to open the controller page.
- **Players / room status** — who is connected, seat/color, and how many players are needed.
- **Host status** — the first phone to join becomes the **host**. The console is display-only; it never owns the room. The host phone starts/ends/closes the round.
- **Game stage** — the console moves through clear states: waiting for players → lobby ready → loading → playing → round over.

When a player joins, the console updates live:

![CONSOUL console ready](docs/screenshots/console-ready.png)

When the host starts the round, the console renders the game:

![CONSOUL console playing](docs/screenshots/console-playing.png)

## The controller (phone)

The **controller** is the phone page at `/controller` (or `/controller/:code`). It joins the room, picks a nickname, and becomes that player's input device.

| Lobby / host controls | In-game controls |
|---|---|
| ![Controller lobby](docs/screenshots/controller-lobby.png) | ![Controller playing](docs/screenshots/controller-playing.png) |

- The **first phone** to join is the **host** (controls the screen/room).
- The host can **Start game**, **End round**, **Play again**, and **Close room**.
- Other phones are players/controllers only.
- If the host disconnects, the room waits 20 seconds for reconnect, then promotes the longest-present connected phone.

## More screenshots

| Home | Game detail |
|---|---|
| ![Home](docs/screenshots/home.png) | ![Game detail](docs/screenshots/game-detail.png) |

## Features

- Real-time multiplayer over Socket.IO (no fake players).
- Room-isolated sessions with 6-digit join codes + QR/manual join.
- Console states: welcome, waiting, QR, player connected, multiplayer lobby, loading, running, disconnected, finished, closed.
- Host model: **first phone = host**; TV/PC is display-only.
- Sandboxed iframe game SDK (`window.Consoul`) with a narrow `postMessage` bridge.
- File-based game packages (`games/<id>/consoul.game.json`) + registry scan.
- Admin dashboard: login, stats, game/category CRUD, feature/availability toggles, active sessions.
- SQLite via Node built-in `node:sqlite` (zero native DB package) for local setup.
- Security: Zod validation, rate limiting, display-token/host authorization, sandboxed game iframes, admin auth.

## Bundled games

### Lane Dash (solo)
- Players: 1
- Controls: phone LEFT / RIGHT
- Use it to test the platform end-to-end in seconds.

### Ludo Royale (multiplayer)
- Players: 2–4
- Controls: custom phone controller (roll / move)
- Authoritative screen owns board/rules/turns; phones send intents.

## Tech stack

- **Client:** React 18, TypeScript, Vite, Tailwind CSS, socket.io-client
- **Server:** Node.js, Express, Socket.IO, Zod, cookie-parser, multer
- **DB:** SQLite (`node:sqlite`, `DatabaseSync`)
- **Tests:** Vitest + Playwright

## Project structure

```text
client/    web app (home, games, console, controller, admin, docs)
server/    API, sockets, DB, session engine, game registry
shared/    shared types/protocol/ids + game SDK
games/     file-based games (lane-dash, ludo)
tests/     unit + integration + e2e tests
docs/      screenshots and docs assets
```

## Quick start

### Requirements
- Node.js 22+ (Node 24+ recommended; uses built-in `node:sqlite`)

### Install
```bash
npm install
cp .env.example .env
```

### Run locally
```bash
npm run dev
```
- Web: http://localhost:5173
- API: http://localhost:4000

### Play the solo test
1. Open http://localhost:5173/games/lane-dash
2. Click **Start playing now** (opens the console).
3. Scan the QR or open the controller URL on a phone.
4. Enter a nickname and join — that phone becomes host.
5. Press **Start game** on the phone and steer with LEFT/RIGHT.

## Scripts

```bash
npm run dev        # server + client
npm run build      # client production build
npm run start      # server (serves API; serves client/dist when built)
npm test           # unit + integration tests
npm run test:e2e   # Playwright browser tests
```

## How a session works

1. Console creates a session (`POST /api/sessions`) and receives a 6-digit code + display-only `screenToken`.
2. Console joins the socket room as the display.
3. Phones join with code + name. The first phone becomes **host**.
4. Host starts the round when minimum players are connected.
5. Phones send input; server validates/rate-limits and relays to the console.
6. The game screen publishes per-player control state back to phones.
7. The screen may propose a result; the host phone confirms finish.
8. Host can replay or close the room.

## Deployment note

This app has a **stateful realtime backend** (Express + Socket.IO + in-memory live sessions + SQLite). 

- **Vercel** is good for the frontend build (`vercel.json` included).
- The **multiplayer server** should run on a persistent Node host (Render/Railway/Fly/VPS).
- For a full deployment, host `server` persistently and point the client/API/socket URL to it.

## Docs

- [RESEARCH_AND_REVERSE_ENGINEERING.md](./RESEARCH_AND_REVERSE_ENGINEERING.md)
- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [HOW_TO_ADD_GAMES.md](./HOW_TO_ADD_GAMES.md)

## License / note

Original project. No AirConsole proprietary source, APIs, or assets are used.
