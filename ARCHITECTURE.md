# consoul Architecture

## Overview

consoul is a real-time browser gaming platform with three runtime roles:

1. **Display (TV/PC browser)** — creates/loads a session at `/play/:code`, shows QR + lobby + game screen.
2. **Controller (phone browser)** — joins at `/controller?code=...`, becomes a player, sends input.
3. **Server (Node/Express + Socket.IO)** — owns session lifecycle, room membership, validation, and relay.

The **first phone to join** a session becomes the **host**. The display never owns the room.

## Monorepo layout

```
client/                 React + Vite + Tailwind web app (console, controller, admin)
server/                 Express API + Socket.IO + SQLite + game registry
shared/                 Shared TypeScript types/protocol/IDs
  game-sdk/consoul.js   Tiny SDK injected into game iframes
games/                  File-based game packages (one folder per game)
  ludo/                 Bundled validation game
tests/                  Vitest unit/integration tests
```

## Backend

- **Express** serves `/api/*`, static game bundles (`/games/*`), SDK (`/sdk/consoul.js`), uploads (`/uploads/*`), and the built client SPA.
- **Socket.IO** handles realtime room traffic. Every session maps to a room named by session code.
- **SQLite** via Node's built-in `node:sqlite` (`DatabaseSync`) stores users, categories, games, sessions, session players, session history, and per-game stats. No native npm dependency is required.
- **Registry** (`server/src/games/registry.ts`) scans `games/*/consoul.game.json` manifests, validates them, and upserts installed games into the DB.

## Session model

`LiveSession` (in memory) is the realtime source of truth:

- `session`: id/code/game/status/min/max/createdAt/startedAt
- `screenToken`: random display-only token; authorizes screen join/render only
- `screenSocketId`: current display socket
- `hostPlayerId`: player who controls room actions
- `players`: Map of connected/reconnecting players
- `controlByPlayer`: latest per-player controller state published by the game

DB rows persist session history/stats and player rows for admin/reporting.

## Host / authority rules

| Action | Allowed |
|---|---|
| Create session | Display (REST) |
| Join as display | Socket with valid `screenToken` |
| Join as player | Phone with code + name |
| Start game | **Host phone only** |
| Finish game | **Host phone only** (screen may only propose result) |
| Close room | **Host phone only** |
| Send input | Joined player socket |
| Publish per-player control state | Display screen socket |
| Publish game result proposal | Display screen socket |

Host promotion:
- First player to join gets `isHost=true` and `hostPlayerId`.
- On host disconnect, host keeps seat for 20s (`PLAYER_RECONNECT_GRACE_MS`).
- If grace expires or host leaves, longest-present connected remaining player is promoted.
- A returning host token reclaims host if no host currently exists.

## Socket events

### Client -> server
- `screen:join` `{ code, screenToken }`
- `screen:leave` `{}`
- `player:join` `{ code, name, token? }`
- `player:leave` `{}`
- `player:ready` `{ ready }`
- `player:input` `{ input }`
- `game:start` `{ code }` (host)
- `game:finish` `{ code?, result? }` (host)
- `game:state` `{ shared?, perPlayer? }` (screen)
- `game:result` `{ result }` (screen proposal)
- `session:close` `{}` (host)
- `ping` `{ at }`

### Server -> clients
- `session:state` full snapshot
- `you:joined` join ack + player token + isHost
- `player:joined` / `player:left` / `player:updated`
- `session:started` / `session:finished` / `session:closed`
- `player:input` (to screen only)
- `control:state` (to specific phone)
- `game:over` (result proposal broadcast)
- `error` `{ code, message }`

## Game integration (iframe + postMessage)

Games are static bundles under `games/<id>/` and are rendered inside sandboxed iframes:

```html
<iframe sandbox="allow-scripts allow-pointer-lock" src="..."></iframe>
```

The SDK (`shared/game-sdk/consoul.js`) exposes `window.Consoul`:

### Screen side
```js
Consoul.screen({
  onInit({ session, players, game, resumeState }) {},
  onPlayerJoin(player) {},
  onPlayerLeave({ playerId }) {},
  onPlayerInput({ playerId, player, input }) {},
});
Consoul.sendState({ shared, perPlayer: { [playerId]: { ... } } });
Consoul.gameOver({ summary, winnerPlayerId, winnerName, scores });
Consoul.saveState(state);
Consoul.loadState();
```

### Controller side
```js
Consoul.controller({
  onInit({ session, player, control }) {},
  onControl(control) {},
  onSessionState(snapshot) {},
});
Consoul.sendInput({ type:'button', button:'roll' });
```

### Bridge messages

Parent -> game:
- `screen:init`, `screen:state`, `screen:player-joined`, `screen:player-left`, `screen:input`
- `controller:init`, `controller:state`, `controller:session`

Game -> parent:
- `screen:ready`, `screen:set-state`, `screen:save-state`, `screen:load-state`, `screen:game-over`, `screen:notice`
- `controller:ready`, `controller:input`

The parent validates origin/source and only accepts messages from the active iframe.

## Security

- Zod validation for REST payloads and socket payloads.
- Rate limits: global `/api`, session creation, admin login, per-socket input.
- Screen token is display-only; host actions require host player socket.
- Admin routes behind password + signed HttpOnly cookie (`consoul_admin`).
- Uploads: image-only MIME allowlist (SVG rejected), extension derived from MIME, `nosniff`, restrictive CSP.
- Game iframes sandboxed without `allow-same-origin`; bridge is explicit postMessage channel.
- No auth tokens passed to game iframes.
- Session state is room-isolated by code.

## Frontend routes

- `/` home / marketing / featured games
- `/games` catalog with filters/search
- `/games/:slug` game detail + play on screen / use as controller
- `/play/:code` console (display)
- `/controller` and `/controller/:code` phone controller
- `/admin` admin dashboard
- `/docs` platform docs

## Bundled games

### Lane Dash (solo validation)

`games/lane-dash` is a lightweight 1-player driving/dodging game: the big screen owns the road/rules, one phone is host and sends left/right steering, and crash results flow back through the normal finish/replay/close lifecycle. Use it for the fastest end-to-end platform test.

### Ludo (multiplayer validation)

`games/ludo` proves the engine end-to-end:
- manifest + cover/hero assets
- custom controller (`controller.html`) with roll/move actions
- authoritative screen game (`screen.html`) owns board/rules/turns
- supports 2-4 players, reconnect grace, host-controlled start/finish/close
- reports result proposal to server through bridge

## Tests

- `tests/unit/*`: ids/protocol/registry/session store.
- `tests/integration/lifecycle.test.ts`: real server process + Socket.IO clients covering create/join/start/input/state/finish/replay/close and auth/validation.
- Playwright suite can be added for the six browser journeys (see README).
