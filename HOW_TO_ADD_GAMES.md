# How to Add a Game to consoul

Games are file-based packages. Drop a folder in `games/`, add a manifest, and the server registry will install it automatically on startup (and admins can refresh from the dashboard/API).

This guide uses the bundled `games/ludo` game as the reference.

## 1. Create a game folder

```
games/
  my-game/
    consoul.game.json
    screen.html
    controller.html      # optional if using generic controller
    cover.svg|png|jpg|webp
    hero.svg|png|jpg|webp # optional
    assets/...
```

The folder name should match the manifest `id`.

## 2. Add `consoul.game.json`

```json
{
  "id": "my-game",
  "title": "My Game",
  "tagline": "Short one-line hook.",
  "description": "Longer description shown on the game detail page.",
  "category": "party",
  "categoryName": "Party",
  "players": { "min": 2, "max": 8 },
  "orientation": "landscape",
  "controllerType": "buttons",
  "screenEntry": "screen.html",
  "controllerEntry": "controller.html",
  "cover": "/games/my-game/cover.svg",
  "hero": "/games/my-game/hero.svg",
  "accent": "#5EF2A8",
  "version": "1.0.0",
  "featured": false
}
```

### Fields

| Field | Required | Notes |
|---|---|---|
| `id` | yes | lowercase slug (`a-z0-9-`), must match folder name |
| `title` | yes | display name |
| `tagline` | no | short card/detail text |
| `description` | no | supports newlines |
| `category` | no | slug used for filtering; default `arcade` |
| `categoryName` | no | human label; default derived from slug |
| `players.min/max` | no | defaults `1..8`; server enforces |
| `orientation` | no | `landscape` or `portrait` (default landscape) |
| `controllerType` | no | `generic`, `buttons`, `joystick`, `pointer`, `tilt`, `custom` |
| `screenEntry` | no | default `screen.html` |
| `controllerEntry` | no | default `controller.html`; used when custom controller is needed |
| `cover` | yes | image path/URL shown in catalog |
| `hero` | no | detail page hero; falls back to cover |
| `accent` | no | hex color (`#RRGGBB`) |
| `version` | no | string |
| `featured` | no | home-page priority |

## 3. Build the screen (authoritative game)

The screen runs on the TV/PC and owns the real game state.

```html
<script src="/sdk/consoul.js"></script>
<script>
  let session = null;
  let players = [];

  Consoul.screen({
    onInit({ session: s, players: p, resumeState }) {
      session = s;
      players = p;
      // restore resumeState if you use Consoul.saveState()
      render();
      publishControls();
    },
    onPlayerJoin(player) {
      players.push(player);
      render();
      publishControls();
    },
    onPlayerLeave({ playerId }) {
      players = players.filter(p => p.id !== playerId);
      render();
      publishControls();
    },
    onPlayerInput({ playerId, player, input }) {
      // validate input against current game rules
      // update authoritative state
      // then publish per-player control state
      render();
      publishControls();
    },
  });

  function publishControls() {
    Consoul.sendState({
      shared: { phase: 'playing' },
      perPlayer: Object.fromEntries(players.map(p => [
        p.id,
        { message: p.id === currentTurnId ? 'Your turn' : 'Wait...' }
      ])),
    });
  }

  function finish() {
    Consoul.gameOver({
      summary: 'Player 1 wins!',
      winnerPlayerId: players[0].id,
      winnerName: players[0].name,
      scores: players.map((p, i) => ({ playerId: p.id, name: p.name, score: 0 })),
    });
  }
</script>
```

### Screen SDK

- `Consoul.screen({ onInit, onPlayerJoin, onPlayerLeave, onPlayerInput })`
- `Consoul.sendState({ shared, perPlayer })` — sends per-player control state to phones.
- `Consoul.gameOver(result)` — proposes a result (host phone confirms finish).
- `Consoul.saveState(state)` / `Consoul.loadState()` — local resume aid.
- `Consoul.notice(message)` — log/notice to parent.

## 4. Build the controller

Use `controllerType: "custom"` when the game needs its own phone UI. Otherwise the platform can show a generic controller.

```html
<script src="/sdk/consoul.js"></script>
<script>
  Consoul.controller({
    onInit({ player, session, control }) {
      // render initial UI
      apply(control);
    },
    onControl(control) {
      // update buttons/enabled state for this player only
      apply(control);
    },
    onSessionState(snapshot) {
      // optional: react to lobby/finished changes
    },
  });

  function pressRoll() {
    Consoul.sendInput({ type: 'button', button: 'roll' });
  }
</script>
```

### Controller SDK

- `Consoul.controller({ onInit, onControl, onSessionState })`
- `Consoul.sendInput(input)` — sends an input object to the server/screen.
- `Consoul.haptic(ms)` — small vibration where supported.
- `Consoul.player`, `Consoul.session`, `Consoul.control` — latest local copies.

## 5. Input/state rules

- Treat the **screen** as authoritative for game rules.
- Phones send **intent** (`roll`, `move`, `left`, `jump`), not authoritative positions.
- Use `perPlayer` control state to enable only valid actions for the current player.
- Handle reconnects: `onInit` receives current players/session; `resumeState` may contain saved state.
- Keep payloads small and JSON-safe.
- Do not trust client input; ignore invalid actions.

## 6. Register/install

On server startup the registry scans `games/*/consoul.game.json` and upserts valid games.

During development you can also refresh:

- Admin dashboard: Games -> Refresh registry
- API: `POST /api/admin/games/refresh` (admin session required)

## 7. Test checklist

- Game appears in `/games` and detail page.
- Starting from detail page creates a session and opens `/play/:code`.
- QR/manual code join works from `/controller`.
- First joining phone is host; second is guest.
- Host can start when min players are connected.
- Inputs from each phone affect only the intended player.
- Reconnect within grace period restores the player.
- Host disconnect promotes another phone after grace period.
- Host can finish/replay/close.
- No console errors, no stuck UI, no cross-session leakage.

## 8. Security notes

Game bundles run in a sandboxed iframe (`allow-scripts allow-pointer-lock`, no same-origin). Do not rely on access to parent DOM, cookies, or server secrets. Communicate only through the Consoul bridge.
