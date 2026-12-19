import { Link } from 'react-router-dom';

export function DocsPage() {
  return (
    <div className="shell max-w-4xl py-14">
      <p className="eyebrow">Platform docs</p>
      <h1 className="h1 mt-3 text-4xl sm:text-5xl">How consoul works</h1>
      <p className="mt-4 text-[15px] leading-relaxed text-muted">
        consoul is a local-multiplayer console for the browser. A screen hosts a session, phones
        join it, and games render on the screen while the phones send inputs. The platform owns the
        session — games never talk to each other directly.
      </p>

      <nav className="mt-8 flex flex-wrap gap-2">
        {[
          ['architecture', 'Architecture'],
          ['flow', 'Session flow'],
          ['games', 'Adding games'],
          ['sdk', 'Game SDK'],
          ['security', 'Security'],
          ['api', 'API'],
        ].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="chip">
            {label}
          </a>
        ))}
      </nav>

      <Section id="architecture" title="Architecture">
        <p>
          Three pieces: a React client (library, console, controller, admin), an Express +
          Socket.IO server, and a filesystem game registry. The server is the source of truth for
          sessions and players; the game runtime is just an iframe.
        </p>
        <Code>{`client/   React app — library, /play console, /controller, /admin
server/   Express API + Socket.IO session engine + SQLite store
shared/   Types, protocol schemas, SDK
games/    One folder per game (drop-in, no rebuild)
docs/     Long-form documentation`}</Code>
        <p>
          Sessions live in memory for speed and are mirrored into SQLite for admin visibility and
          history. Every session is a Socket.IO room; inputs are only relayed to that session&apos;s
          screen.
        </p>
      </Section>

      <Section id="flow" title="Session flow">
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            The display calls <code>POST /api/sessions</code> with a game slug and receives a 6-digit
            code plus a display-only <code>screenToken</code>. The token can reattach the TV; it
            cannot control the room.
          </li>
          <li>
            The console joins the socket with <code>screen:join</code>. Players join with{' '}
            <code>player:join</code> (code + nickname), and receive a reconnect token. The first
            player to join becomes the host; every later phone is a guest.
          </li>
          <li>
            The <em>host phone</em> starts the round with <code>game:start</code>. The server
            validates the minimum connected player count and flips the session to{' '}
            <code>playing</code>.
          </li>
          <li>
            Phones emit <code>player:input</code>. The server rate-limits and relays them to the
            screen only.
          </li>
          <li>
            The screen publishes per-player controller state with <code>game:state</code>; the
            server fans it out to each phone as <code>control:state</code>.
          </li>
          <li>
            The game screen may propose an outcome with <code>game:result</code>. Only the host
            phone confirms it with <code>game:finish</code>; <code>session:close</code> then
            archives the session and removes the live rows.
          </li>
        </ol>
        <Code>{`CREATE_SESSION        REST  POST /api/sessions
JOIN_SESSION          WS    player:join
LEAVE_SESSION         WS    player:leave
PLAYER_CONNECTED      WS    player:joined / you:joined
PLAYER_DISCONNECTED   WS    player:left / session:state
PLAYER_INPUT          WS    player:input
GAME_START            WS    game:start / session:started   (host only)
GAME_STATE_UPDATE     WS    game:state → control:state      (screen → phones)
GAME_RESULT_PROPOSAL  WS    game:result → game:over         (screen → room)
GAME_FINISHED         WS    game:finish / session:finished  (host only)
SESSION_CLOSED        WS    session:close / session:closed  (host only)`}</Code>
        <p>
          If the host drops, the server holds their seat for 20 seconds. After that grace period —
          or if they leave deliberately — the longest-present connected phone is promoted to host.
          The TV is never a host and losing the display never ends the room.
        </p>
      </Section>

      <Section id="games" title="Adding games">
        <p>
          Create a folder under <code>/games</code> with a manifest, a screen and an optional
          controller. Restart the server and it appears in the library — no client rebuild.
        </p>
        <Code>{`games/my-game/
  consoul.game.json     manifest (id, title, players, category…)
  screen.html           the big-screen game
  controller.html       the phone UI (optional)
  cover.svg             card art (optional)
  hero.svg              detail art (optional)`}</Code>
        <p>Manifest example:</p>
        <Code>{`{
  "id": "my-game",
  "title": "My Game",
  "tagline": "One line about it",
  "description": "Longer copy for the game page.",
  "category": "party",
  "categoryName": "Party",
  "players": { "min": 2, "max": 8 },
  "orientation": "landscape",
  "controllerType": "custom",
  "cover": "/games/my-game/cover.svg",
  "accent": "#08F78F",
  "featured": false
}`}</Code>
        <p>
          See <code>games/ludo</code> for a complete, playable reference implementation using the
          SDK.
        </p>
      </Section>

      <Section id="sdk" title="Game SDK">
        <p>
          Games include <code>/sdk/consoul.js</code> and talk to the platform over a{' '}
          <code>postMessage</code> bridge. The iframe is sandboxed with <code>allow-scripts</code>{' '}
          only, so it cannot read the parent page, storage or tokens.
        </p>
        <Code>{`<script src="/sdk/consoul.js"></script>
<script>
  Consoul.screen({
    onInit({ players, game, status }) {
      // draw the board, reset the round
    },
    onInput({ playerId, seat, color, input }) {
      // interpret input.button / input.type
    },
    onPlayerJoin(player) {},
    onPlayerLeave({ playerId }) {},
  });

  // Push controller state (what each phone should show)
  Consoul.setState({
    shared: { phase: 'rolling' },
    perPlayer: { [playerId]: { canRoll: true } },
  });

  // Propose the outcome; the host phone confirms it
  Consoul.gameOver({
    winnerName: 'Pickle',
    scores: [{ playerId, name: 'Pickle', score: 4 }],
    summary: 'Pickle reached home first.',
  });
</script>`}</Code>
        <p>The controller side is symmetrical:</p>
        <Code>{`Consoul.controller({
  onInit({ player, game, control }) { /* build the pad */ },
  onControl(state) { /* update buttons */ },
});

Consoul.sendInput({ type: 'button', button: 'roll' });`}</Code>
      </Section>

      <Section id="security" title="Security">
        <ul className="list-disc space-y-2 pl-5">
          <li>Every socket payload is validated with Zod schemas.</li>
          <li>
            Host actions require the first phone&apos;s socket; player tokens are random and
            session-scoped, and the display token grants no control.
          </li>
          <li>Inputs are rate-limited per player (60/s) and only relayed while playing.</li>
          <li>Game iframes run in an opaque sandbox origin with no access to the platform DOM.</li>
          <li>Admin is a signed HTTP-only cookie; pass the password through <code>ADMIN_PASSWORD</code>.</li>
          <li>Codes are numeric 6-digit values, sessions expire and are swept when idle.</li>
        </ul>
      </Section>

      <Section id="api" title="HTTP API">
        <Code>{`GET    /api/health
GET    /api/config
GET    /api/games?category=&q=&players=
GET    /api/games/categories
GET    /api/games/:slug
POST   /api/sessions            { gameSlug } -> { session, screenToken }
GET    /api/sessions/:code

POST   /api/admin/login         { password }
POST   /api/admin/logout
GET    /api/admin/stats
GET    /api/admin/games
POST   /api/admin/games
PATCH  /api/admin/games/:id
DELETE /api/admin/games/:id
POST   /api/admin/uploads       multipart file
GET    /api/admin/categories
POST   /api/admin/categories
DELETE /api/admin/categories/:slug`}</Code>
      </Section>

      <div className="mt-14 flex flex-wrap gap-3">
        <Link to="/play" className="btn-primary">
          Try the console
        </Link>
        <Link to="/games" className="btn-ghost">
          Browse games
        </Link>
      </div>
    </div>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="mt-12 scroll-mt-24">
      <h2 className="h2">{title}</h2>
      <div className="mt-4 space-y-4 text-[15px] leading-relaxed text-muted">{children}</div>
    </section>
  );
}

function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-2xl border border-white/[0.07] bg-ink-900/80 p-4 text-[12.5px] leading-relaxed text-paper/80">
      <code>{children}</code>
    </pre>
  );
}
