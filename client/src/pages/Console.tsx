import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Game, SessionSnapshot } from '@shared/types';
import { formatCode } from '@shared/ids';
import { api } from '../lib/api';
import { getSocket } from '../lib/socket';
import { screens } from '../lib/storage';
import { startConsole } from '../lib/startGame';
import { MarkOnly, Logo } from '../components/Logo';
import { JoinCode } from '../components/JoinCode';
import { QrCode } from '../components/QrCode';
import { PlayerAvatar, EmptySeat } from '../components/PlayerAvatar';
import { Spinner } from '../components/Feedback';

/* ─────────────────────────────────────────────────────────────────
   /play — launcher (no session yet)
   ───────────────────────────────────────────────────────────────── */

export function ConsolePage() {
  const { code } = useParams();
  if (!code) return <ConsoleLauncher />;
  return <ConsoleSession code={code} />;
}

function ConsoleLauncher() {
  const navigate = useNavigate();
  const [games, setGames] = useState<Game[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api
      .games()
      .then((r) => setGames(r.games))
      .catch((e) => setError(e.message));
  }, []);

  async function launch(game: Game) {
    setBusy(game.id);
    try {
      await startConsole(game.slug, navigate);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start a session.');
      setBusy(null);
    }
  }

  return (
    <div className="screen min-h-[100dvh]">
      <header className="shell flex h-20 items-center justify-between">
        <Link to="/" aria-label="consoul home">
          <Logo />
        </Link>
        <Link to="/games" className="btn-ghost !py-2.5 text-sm">
          Library
        </Link>
      </header>

      <div className="shell flex flex-1 flex-col justify-center py-10">
        <div className="mx-auto w-full max-w-5xl">
          <p className="eyebrow">Console setup</p>
          <h1 className="h1 mt-3 text-4xl sm:text-5xl">What are we playing?</h1>
          <p className="mt-3 max-w-xl text-muted">
            Pick a game for this screen. We&apos;ll generate a join code and a QR — the first
            phone to join becomes the host and controls the room.
          </p>

          {error && (
            <div className="mt-6 rounded-2xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
              {error}
            </div>
          )}

          <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {games === null
              ? Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="card h-32 animate-pulse" />
                ))
              : games.map((game) => (
                  <button
                    key={game.id}
                    type="button"
                    onClick={() => launch(game)}
                    disabled={Boolean(busy)}
                    className="card group flex items-center gap-4 p-3 text-left transition hover:border-accent/40 hover:bg-ink-800 disabled:opacity-50"
                  >
                    <img
                      src={game.cover}
                      alt=""
                      className="h-16 w-24 flex-shrink-0 rounded-xl object-cover"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-sm font-black">
                        {game.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {game.minPlayers === game.maxPlayers
                          ? `${game.minPlayers} player${game.minPlayers > 1 ? 's' : ''}`
                          : `${game.minPlayers}–${game.maxPlayers} players`}
                      </span>
                    </span>
                    {busy === game.id ? (
                      <Spinner size={18} className="text-accent" />
                    ) : (
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent/10 text-accent transition group-hover:bg-accent group-hover:text-ink-950">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M8 5.5v13l11-6.5L8 5.5Z" />
                        </svg>
                      </span>
                    )}
                  </button>
                ))}
          </div>

          {games?.length === 0 && (
            <div className="card mt-6 p-8 text-center">
              <p className="h3">No games installed</p>
              <p className="mt-2 text-sm text-muted">
                Add a folder with <code className="text-accent">consoul.game.json</code> to the
                <code className="mx-1 text-accent">/games</code> directory, then restart the server.
              </p>
            </div>
          )}

          <div className="mt-10 flex flex-wrap items-center gap-6 rounded-xl2 border border-white/[0.06] bg-white/[0.02] p-6">
            <div className="flex-1">
              <p className="font-display text-sm font-black">Got a phone? You&apos;re a controller.</p>
              <p className="mt-1 text-sm text-muted">
                Open the controller page on your phone and enter the code shown here.
              </p>
            </div>
            <Link to="/controller" className="btn-ghost text-sm">
              Open controller
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
   /play/:code — live console
   ───────────────────────────────────────────────────────────────── */

interface GameMessage {
  channel?: string;
  type?: string;
  payload?: any;
}

function ConsoleSession({ code }: { code: string }) {
  const navigate = useNavigate();
  const screenToken = useMemo(() => screens.get(code), [code]);
  const [snap, setSnap] = useState<SessionSnapshot | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [softError, setSoftError] = useState<string | null>(null);
  const [online, setOnline] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [gameLoading, setGameLoading] = useState(false);
  const [joinBase, setJoinBase] = useState<string>(() => window.location.origin);
  const [notice, setNotice] = useState<string | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const snapRef = useRef<SessionSnapshot | null>(null);
  snapRef.current = snap;

  useEffect(() => {
    api
      .config()
      .then((c) => setJoinBase(c.publicUrl))
      .catch(() => {});
  }, []);

  /* ── socket lifecycle ───────────────────────────────────────── */
  useEffect(() => {
    if (!screenToken) return;
    const socket = getSocket();

    const join = () => socket.emit('screen:join', { code, screenToken });

    const onConnect = () => {
      setOnline(true);
      join();
    };
    const onDisconnect = () => setOnline(false);
    const onState = (next: SessionSnapshot) => {
      setSnap(next);
      setSoftError(null);
      if (next.session.status === 'playing') {
        setGameLoading(false);
      }
    };
    const onStarted = () => {
      setSoftError(null);
      setGameLoading(true);
      window.setTimeout(() => setGameLoading(false), 1100);
    };
    const onFinished = () => setGameLoading(false);
    const onClosed = () => {
      setSnap((prev) => (prev ? { ...prev, session: { ...prev.session, status: 'closed' } } : prev));
    };
    const onError = (payload: { code: string; message: string }) => {
      // Losing the display key is fatal; everything else is a recoverable
      // lobby problem (not enough players, full room, rate limit…).
      if (payload.code === 'SESSION_NOT_FOUND' || payload.code === 'UNAUTHORIZED') {
        setError(payload);
      } else {
        setSoftError(payload.message);
      }
    };
    const onPlayerInput = (payload: unknown) => {
      postToGame({ type: 'screen:input', payload });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('session:state', onState);
    socket.on('session:started', onStarted);
    socket.on('session:finished', onFinished);
    socket.on('session:closed', onClosed);
    socket.on('error', onError);
    socket.on('player:input', onPlayerInput);

    if (socket.connected) {
      setOnline(true);
      join();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('session:state', onState);
      socket.off('session:started', onStarted);
      socket.off('session:finished', onFinished);
      socket.off('session:closed', onClosed);
      socket.off('error', onError);
      socket.off('player:input', onPlayerInput);
      // Release this display connection; the saved display key allows the TV
      // to reattach. Room ownership stays with the host phone.
      socket.emit('screen:leave');
    };
  }, [code, screenToken]);

  /* ── iframe bridge ──────────────────────────────────────────── */
  const buildPayload = useCallback(() => {
    const current = snapRef.current;
    if (!current) return null;
    return {
      code: current.session.code,
      status: current.session.status,
      game: {
        id: current.game?.id,
        title: current.game?.title,
        minPlayers: current.session.minPlayers,
        maxPlayers: current.session.maxPlayers,
      },
      players: current.players.map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        color: p.color,
        connected: p.connected,
      })),
    };
  }, []);

  const postToGame = useCallback(
    (message: GameMessage) => {
      iframeRef.current?.contentWindow?.postMessage({ channel: 'consoul', ...message }, '*');
    },
    [],
  );

  const sendInit = useCallback(() => {
    const payload = buildPayload();
    if (payload) postToGame({ type: 'screen:init', payload });
  }, [buildPayload, postToGame]);

  useEffect(() => {
    const payload = buildPayload();
    if (payload) postToGame({ type: 'screen:state', payload });
  }, [snap, buildPayload, postToGame]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as GameMessage;
      if (!data || data.channel !== 'consoul') return;
      const socket = getSocket();

      switch (data.type) {
        case 'screen:ready':
          sendInit();
          break;
        case 'screen:set-state':
          // Game data for controllers. This is not a host command.
          socket.emit('game:state', {
            shared: data.payload?.shared,
            perPlayer: data.payload?.perPlayer,
          });
          break;
        case 'screen:game-over':
          // The game proposes an outcome; the host phone confirms it.
          socket.emit('game:result', { result: data.payload?.result ?? null });
          break;
        case 'screen:notice':
          if (typeof data.payload?.message === 'string') {
            setNotice(data.payload.message);
            window.setTimeout(() => setNotice(null), 2200);
          }
          break;
        default:
          break;
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sendInit]);

  // The TV is a display only. Leaving this page never ends the room —
  // the host phone owns session lifecycle.
  const leaveDisplay = () => navigate('/play');

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      stageRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  /* ── error / connecting screens ─────────────────────────────── */
  if (!screenToken) {
    return (
      <ConsoleError
        title="This screen isn't attached to that session"
        body="The display key for this session lives in the browser that opened it. Start a new console, or reopen the original screen."
        primary={{ label: 'Start a console', to: '/play' }}
        secondary={{ label: 'Back home', to: '/' }}
      />
    );
  }

  if (error) {
    return (
      <ConsoleError
        title="Can't reach this session"
        body={error.message}
        primary={{ label: 'Start a console', to: '/play' }}
        secondary={{ label: 'Back home', to: '/' }}
      />
    );
  }

  if (!snap) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-ink-950">
        <MarkOnly size={54} />
        <div className="flex items-center gap-3 text-muted">
          <Spinner className="text-accent" />
          <span className="font-display text-sm font-bold uppercase tracking-[0.25em]">
            Preparing the console
          </span>
        </div>
      </div>
    );
  }

  const { session, game, players } = snap;
  const joinUrl = `${joinBase}/controller/${session.code}`;
  const connectedPlayers = players.filter((p) => p.connected).length;
  const stage = session.status;

  /* ── closed ─────────────────────────────────────────────────── */
  if (stage === 'closed') {
    return (
      <ConsoleStage
        session={snap}
        online={online}
        onFullscreen={toggleFullscreen}
        onClose={() => navigate('/play')}
        banner={softError}
      >
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-10 text-center">
          <MarkOnly size={46} />
          <p className="h2 mt-2">Session closed</p>
          <p className="max-w-sm text-sm text-muted">
            The code <span className="code-digits text-paper">{formatCode(session.code)}</span> is no
            longer active. Start a new console whenever the room is ready.
          </p>
          <button type="button" className="btn-primary mt-4" onClick={() => navigate('/play')}>
            Start a new console
          </button>
        </div>
      </ConsoleStage>
    );
  }

  /* ── finished ───────────────────────────────────────────────── */
  if (stage === 'finished') {
    const result = session.result ?? null;
    return (
      <ConsoleStage
        session={snap}
        online={online}
        onFullscreen={toggleFullscreen}
        onClose={leaveDisplay}
        banner={softError}
      >
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="card w-full max-w-lg p-8 text-center">
            <p className="eyebrow">Round complete</p>
            <h2 className="h2 mt-3">Good game.</h2>
            <p className="mt-2 text-sm text-muted">
              {result?.summary ||
                'The round has ended. Keep the room together for another one, or close the console.'}
            </p>

            {result?.scores?.length ? (
              <ul className="mt-6 space-y-2 text-left">
                {result.scores.map((s: any, i: number) => (
                  <li
                    key={s.playerId ?? i}
                    className="flex items-center justify-between rounded-xl bg-white/[0.04] px-4 py-2.5"
                  >
                    <span className="text-sm font-semibold">
                      {i + 1}. {s.name}
                    </span>
                    <span className="font-display font-black text-accent">{s.score}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            <p className="mt-6 text-xs text-white/35">
              The host phone can start another round or close the room.
            </p>
          </div>
        </div>
      </ConsoleStage>
    );
  }

  /* ── playing / loading ──────────────────────────────────────── */
  if (stage === 'playing' || stage === 'loading') {
    return (
      <ConsoleStage
        session={snap}
        online={online}
        onFullscreen={toggleFullscreen}
        onClose={leaveDisplay}
        compact
        banner={softError}
        extra={
          <button
            type="button"
            className="btn-quiet !px-3 text-xs"
            onClick={() => setShowJoin((v) => !v)}
          >
            Add phones
          </button>
        }
      >
        <div ref={stageRef} className="relative flex flex-1 items-center justify-center bg-ink-950 p-2 sm:p-4">
          <div className="relative w-full max-w-[1600px]">
            <div className="relative overflow-hidden rounded-2xl border border-white/[0.06] bg-ink-900 shadow-lift">
              <div className="aspect-video w-full">
                {game && !gameLoading ? (
                  <iframe
                    ref={iframeRef}
                    key={game.id}
                    title={game.title}
                    src={`/games/${game.id}/screen.html`}
                    className="h-full w-full"
                    sandbox="allow-scripts allow-pointer-lock"
                    allow="autoplay; fullscreen; gamepad"
                    onLoad={sendInit}
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-4">
                    <Spinner size={34} className="text-accent" />
                    <p className="font-display text-sm font-bold uppercase tracking-[0.25em] text-muted">
                      Loading {game?.title ?? 'game'}
                    </p>
                    <p className="text-xs text-white/30">Handing the screen over to the game…</p>
                  </div>
                )}
              </div>
              {notice && (
                <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
                  <span className="rounded-full bg-ink-950/90 px-4 py-2 text-xs font-semibold text-paper">
                    {notice}
                  </span>
                </div>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
              <div className="flex items-center gap-2 text-xs text-white/35">
                <span className="h-2 w-2 animate-pulse rounded-full bg-accent" />
                Live · {players.filter((p) => p.connected).length} connected
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-white/30">Controlled by the host phone</span>
                <button type="button" className="btn-quiet !px-3 text-xs" onClick={toggleFullscreen}>
                  Fullscreen
                </button>
              </div>
            </div>
          </div>

          {showJoin && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink-950/85 p-5 backdrop-blur">
              <div className="card w-full max-w-md p-7 text-center">
                <p className="eyebrow">Add more phones</p>
                <p className="h3 mt-2">Scan or enter the code</p>
                <div className="mt-5 flex justify-center">
                  <QrCode value={joinUrl} size={150} />
                </div>
                <div className="mt-4 flex justify-center">
                  <JoinCode code={session.code} />
                </div>
                <p className="mt-3 text-xs text-muted">
                  New players can join the next round. Players who dropped off reconnect
                  automatically with the same code.
                </p>
                <button type="button" className="btn-ghost mt-5 w-full" onClick={() => setShowJoin(false)}>
                  Back to game
                </button>
              </div>
            </div>
          )}
        </div>
      </ConsoleStage>
    );
  }

  /* ── lobby / connect ────────────────────────────────────────── */
  const waiting = players.length === 0;

  return (
    <ConsoleStage
      session={snap}
      online={online}
      onFullscreen={toggleFullscreen}
      onClose={leaveDisplay}
      banner={softError}
    >
      <div className="grid flex-1 gap-0 lg:grid-cols-2">
        {/* Left: brand / status panel */}
        <section className="relative flex flex-col justify-center overflow-hidden p-8 sm:p-12 lg:p-16">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(120% 90% at 10% 0%, rgba(6,247,138,0.22), transparent 55%), radial-gradient(90% 80% at 90% 100%, rgba(77,141,255,0.18), transparent 60%)',
            }}
          />
          <div className="relative">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.32em] text-accent">
              <span className={`h-2 w-2 rounded-full ${online ? 'bg-accent' : 'bg-warn'} ${online ? 'animate-pulse' : ''}`} />
              {online ? 'Console online' : 'Reconnecting'}
            </div>
            <h1 className="mt-6 font-display text-4xl font-black leading-[1.02] tracking-tight sm:text-6xl">
              {waiting ? (
                <>
                  Waiting for
                  <br />
                  the first controller
                </>
              ) : (
                <>
                  {players.length} of {session.maxPlayers}
                  <br />
                  in the room
                </>
              )}
            </h1>
            <p className="mt-5 max-w-md text-base leading-relaxed text-muted">
              {waiting
                ? 'Grab a phone, open the controller page and type the code on the right. The first player to join controls this screen.'
                : 'More players can join until the lobby is full. The host phone starts the game when everyone is ready.'}
            </p>

            <div className="mt-9 flex flex-wrap items-end gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.22em] text-white/35">
                  Session code
                </p>
                <p className="code-digits mt-1 text-5xl text-paper sm:text-6xl">
                  {formatCode(session.code)}
                </p>
              </div>
              <div className="hidden sm:block">
                <JoinCode code={session.code} compact />
              </div>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-3">
              <span className="rounded-full border border-accent/25 bg-accent/10 px-4 py-2.5 text-sm font-semibold text-accent">
                Host controls are on the first phone
              </span>
              <span className="text-xs text-muted">
                Needs {session.minPlayers}+ player{session.minPlayers > 1 ? 's' : ''} ·{' '}
                {connectedPlayers} connected
              </span>
            </div>

            <div className="mt-8">
              <p className="text-[11px] font-black uppercase tracking-[0.22em] text-white/35">
                {game?.title ?? 'Game'}
              </p>
              <p className="mt-1 text-sm text-muted">
                {game?.tagline || 'Get everyone on a phone and take over the big screen.'}
              </p>
            </div>
          </div>
        </section>

        {/* Right: connect card */}
        <section className="flex items-center justify-center border-t border-white/[0.06] p-6 sm:p-10 lg:border-l lg:border-t-0">
          <div className="w-full max-w-md">
            <div className="card p-6 sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="eyebrow">Join in</p>
                  <p className="h3 mt-1">Scan with your phone</p>
                </div>
                <QrCode value={joinUrl} size={112} />
              </div>

              <div className="mt-6 rounded-2xl border border-white/[0.07] bg-ink-950/60 p-4 text-center">
                <p className="text-[11px] font-black uppercase tracking-[0.22em] text-white/35">
                  or enter at
                </p>
                <p className="mt-1 font-display text-sm font-bold text-paper/80">
                  {joinBase.replace(/^https?:\/\//, '')}/controller
                </p>
                <div className="mt-3 flex justify-center">
                  <JoinCode code={session.code} />
                </div>
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-black uppercase tracking-[0.22em] text-white/35">
                    Players
                  </p>
                  <p className="text-xs text-muted">
                    {players.length}/{session.maxPlayers}
                  </p>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {players.map((p) => (
                    <PlayerAvatar key={p.id} player={p} size={52} dim={!p.connected} />
                  ))}
                  {players.length < session.maxPlayers && <EmptySeat size={52} />}
                </div>
                {players.some((p) => !p.connected) && (
                  <p className="mt-3 rounded-xl bg-warn/10 px-3 py-2 text-xs text-warn">
                    A player lost connection. We&apos;ll hold their seat for 20 seconds so they can
                    rejoin.
                  </p>
                )}
              </div>

              <p className="mt-5 text-center text-xs text-white/35">
                The host phone unlocks Start at {session.minPlayers} connected player
                {session.minPlayers > 1 ? 's' : ''}.
              </p>
            </div>

            <p className="mt-4 text-center text-xs text-white/30">
              Same Wi-Fi? The QR points at this machine&apos;s network address.
            </p>
          </div>
        </section>
      </div>
    </ConsoleStage>
  );
}

/* ─────────────────────────────────────────────────────────────────
   Shared console chrome
   ───────────────────────────────────────────────────────────────── */

function ConsoleStage({
  session,
  online,
  onFullscreen,
  onClose,
  compact = false,
  extra,
  banner,
  children,
}: {
  session: SessionSnapshot;
  online: boolean;
  onFullscreen: () => void;
  onClose: () => void;
  compact?: boolean;
  extra?: React.ReactNode;
  banner?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-ink-950">
      <header
        className={`flex items-center justify-between gap-4 border-b border-white/[0.06] px-4 ${
          compact ? 'h-14' : 'h-[68px] px-5 sm:px-8'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <Link to="/" className="flex items-center gap-2" aria-label="consoul home">
            <MarkOnly size={compact ? 26 : 30} />
            <span className="hidden font-display text-base font-black sm:inline">consoul</span>
          </Link>
          <span className="hidden h-5 w-px bg-white/10 sm:block" />
          <span className="hidden truncate text-xs font-semibold text-muted sm:block">
            {session.game?.title}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${online ? 'bg-accent' : 'bg-warn'}`} />
          <span className="code-digits text-sm text-paper sm:text-base">
            {formatCode(session.session.code)}
          </span>
          <span className="mx-1 h-5 w-px bg-white/10" />
          {extra}
          <button type="button" className="btn-quiet !px-3" onClick={onFullscreen} aria-label="Fullscreen">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3" strokeLinecap="round" />
            </svg>
          </button>
          <button type="button" className="btn-quiet !px-3 text-xs" onClick={onClose}>
            Close
          </button>
        </div>
      </header>

      {banner && (
        <div className="pointer-events-none fixed inset-x-0 top-[74px] z-40 flex justify-center px-4">
          <p className="rounded-full border border-warn/30 bg-ink-900/95 px-4 py-2 text-xs font-semibold text-warn shadow-lift">
            {banner}
          </p>
        </div>
      )}

      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}

function ConsoleError({
  title,
  body,
  primary,
  secondary,
}: {
  title: string;
  body: string;
  primary: { label: string; to: string };
  secondary: { label: string; to: string };
}) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-ink-950 p-6 text-center">
      <MarkOnly size={50} />
      <div>
        <h1 className="h2">{title}</h1>
        <p className="mx-auto mt-3 max-w-md text-sm text-muted">{body}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        <Link to={primary.to} className="btn-primary">
          {primary.label}
        </Link>
        <Link to={secondary.to} className="btn-ghost">
          {secondary.label}
        </Link>
      </div>
    </div>
  );
}

/* Small helper used by the join overlay/QR. */
