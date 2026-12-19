import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { ControllerType, SessionPlayer, SessionResult, SessionSnapshot } from '@shared/types';
import { formatCode, isCodeComplete, normalizeCode, randomName } from '@shared/ids';
import { api } from '../lib/api';
import { getSocket } from '../lib/socket';
import { players as playerStore, rememberName, rememberedName } from '../lib/storage';
import { Logo, MarkOnly } from '../components/Logo';
import { JoinCode } from '../components/JoinCode';
import { QrCode } from '../components/QrCode';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { Spinner } from '../components/Feedback';

export function ControllerPage() {
  const { code } = useParams();
  if (!code) return <ControllerLanding />;
  return <ControllerSession code={normalizeCode(code)} />;
}

/* ─────────────────────────────────────────────────────────────────
   Entry: code + QR
   ───────────────────────────────────────────────────────────────── */

function ControllerLanding() {
  const navigate = useNavigate();
  const [raw, setRaw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);

  const code = normalizeCode(raw);

  const go = useCallback(
    async (value: string) => {
      const clean = normalizeCode(value);
      if (!isCodeComplete(clean)) {
        setError('Enter the full code shown on the screen.');
        return;
      }
      setBusy(true);
      setError(null);
      try {
        await api.session(clean);
        navigate(`/controller/${clean}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'That code is not active.');
        setBusy(false);
      }
    },
    [navigate],
  );

  return (
    <div className="controller-surface flex min-h-[100dvh] flex-col bg-ink-950 px-5 pb-8 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="flex items-center justify-between">
        <Link to="/" aria-label="consoul home">
          <Logo size={30} />
        </Link>
        <span className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-accent">
          Controller
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-center py-10">
        <div className="mx-auto w-full max-w-sm">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/10 text-accent">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="4" y="3" width="16" height="18" rx="4" />
              <path d="M9 17h6" strokeLinecap="round" />
            </svg>
          </div>
          <h1 className="mt-6 text-center font-display text-3xl font-black leading-tight">
            Join the console
          </h1>
          <p className="mt-2 text-center text-sm text-muted">
            Type the code on the big screen, or scan its QR.
          </p>

          <div className="mt-8">
            <input
              value={code}
              onChange={(e) => {
                setRaw(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && go(code)}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              placeholder="000 000"
              aria-label="Session code"
              className="input code-digits !py-5 text-center !text-3xl tracking-[0.28em]"
            />
            {error && <p className="mt-3 text-center text-sm text-danger">{error}</p>}
            <button
              type="button"
              onClick={() => go(code)}
              disabled={busy || !isCodeComplete(code)}
              className="btn-primary mt-4 w-full !py-4 text-base"
            >
              {busy ? <Spinner size={18} /> : null}
              Join game
            </button>
            <button
              type="button"
              onClick={() => setScanning(true)}
              className="btn-ghost mt-3 w-full !py-3.5 text-sm"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" strokeLinecap="round" />
                <path d="M8 12h8" strokeLinecap="round" />
              </svg>
              Scan a QR code
            </button>
          </div>

          <p className="mt-8 text-center text-xs leading-relaxed text-white/30">
            No app install. This page is the controller — keep it open while you play.
          </p>
        </div>
      </div>

      {scanning && <ScannerSheet onClose={() => setScanning(false)} onCode={(c) => go(c)} />}
    </div>
  );
}

function ScannerSheet({ onClose, onCode }: { onClose: () => void; onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    const Detector = (window as any).BarcodeDetector;

    if (!Detector) {
      setError('This browser cannot scan QR codes. Type the code instead.');
      return;
    }

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (stopped || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        const detector = new Detector({ formats: ['qr_code'] });
        const tick = async () => {
          if (stopped || !videoRef.current) return;
          try {
            const found = await detector.detect(videoRef.current);
            if (found.length) {
              const value: string = found[0].rawValue || '';
              const match = value.match(/(\d{6,9})/);
              if (match) {
                stream?.getTracks().forEach((t) => t.stop());
                onCode(match[1]);
                return;
              }
            }
          } catch {
            /* keep scanning */
          }
          setTimeout(tick, 450);
        };
        tick();
      } catch {
        setError('Camera blocked. Type the code instead — it works everywhere.');
      }
    })();

    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink-950/95 backdrop-blur">
      <div className="flex items-center justify-between p-5">
        <p className="font-display text-sm font-black uppercase tracking-[0.2em]">Scan the screen</p>
        <button
          type="button"
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10"
          aria-label="Close scanner"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="flex flex-1 items-center justify-center p-5">
        <div className="relative aspect-square w-full max-w-sm overflow-hidden rounded-3xl border border-white/15 bg-black">
          <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-10 rounded-2xl border-2 border-accent/70" />
          {error && (
            <div className="absolute inset-0 flex items-center justify-center bg-ink-950/90 p-6 text-center text-sm text-muted">
              {error}
            </div>
          )}
        </div>
      </div>
      <p className="p-5 text-center text-xs text-white/35">
        Point the camera at the QR on the console screen.
      </p>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
   Session: nickname → lobby → controller
   ───────────────────────────────────────────────────────────────── */

interface GameMessage {
  channel?: string;
  type?: string;
  payload?: any;
}

function ControllerSession({ code }: { code: string }) {
  const navigate = useNavigate();
  const [snap, setSnap] = useState<SessionSnapshot | null>(null);
  const [name, setName] = useState(rememberedName() || randomName());
  const [me, setMe] = useState<{ token: string; playerId: string } | null>(() =>
    playerStore.get(code),
  );
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [controlState, setControlState] = useState<any>(null);
  const [overResult, setOverResult] = useState<SessionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [online, setOnline] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [joinBase, setJoinBase] = useState(window.location.origin);

  const codeRef = useRef(code);
  const meRef = useRef(me);
  const nameRef = useRef(name);
  meRef.current = me;
  nameRef.current = name;

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const controlRef = useRef<any>(null);
  controlRef.current = controlState;

  useEffect(() => {
    api
      .config()
      .then((c) => setJoinBase(c.publicUrl))
      .catch(() => {});
  }, []);

  const player = useMemo(
    () => snap?.players.find((p) => p.id === me?.playerId) ?? null,
    [snap, me],
  );
  const isHost = Boolean(player?.isHost);
  const canStart = Boolean(
    snap &&
      snap.players.filter((p) => p.connected).length >= snap.session.minPlayers,
  );

  /* ── socket ─────────────────────────────────────────────────── */
  useEffect(() => {
    const socket = getSocket();

    const onConnect = () => {
      setOnline(true);
      // Reconnect automatically if we already belong to this session.
      const stored = meRef.current;
      if (stored) {
        socket.emit('player:join', {
          code: codeRef.current,
          name: nameRef.current || 'Player',
          reconnectToken: stored.token,
        });
      }
    };
    const onDisconnect = () => setOnline(false);

    const onYouJoined = (payload: { playerId: string; token: string; seat: number }) => {
      const value = { token: payload.token, playerId: payload.playerId };
      playerStore.set(codeRef.current, value);
      setMe(value);
      setJoined(true);
      setJoining(false);
      setError(null);
    };

    const onState = (next: SessionSnapshot) => {
      setSnap(next);
      if (next.session.status !== 'playing') setOverResult(null);
      const stored = meRef.current;
      if (stored && next.players.some((p) => p.id === stored.playerId)) setJoined(true);
    };

    const onControl = (payload: { state: unknown }) => {
      setControlState(payload?.state ?? null);
      postToController({ type: 'controller:state', payload: { state: payload?.state ?? null } });
    };

    const onStarted = () => {
      setError(null);
      setOverResult(null);
    };
    const onFinished = () => setOverResult(null);
    const onGameOver = (payload: { result?: SessionResult | null }) => {
      setOverResult(payload.result ?? null);
    };
    const onClosed = () => {
      setFatal('The host closed this session.');
    };
    const onError = (payload: { code: string; message: string }) => {
      const soft = ['RATE_LIMITED'].includes(payload.code);
      if (payload.code === 'SESSION_NOT_FOUND' || payload.code === 'SESSION_CLOSED') {
        setFatal(payload.message);
        playerStore.remove(codeRef.current);
      } else if (payload.code === 'TAKEN_OVER') {
        setError('This controller was opened in another tab.');
      } else if (!soft) {
        setError(payload.message);
        setJoining(false);
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('you:joined', onYouJoined);
    socket.on('session:state', onState);
    socket.on('control:state', onControl);
    socket.on('session:started', onStarted);
    socket.on('session:finished', onFinished);
    socket.on('game:over', onGameOver);
    socket.on('session:closed', onClosed);
    socket.on('error', onError);

    if (socket.connected) onConnect();
    else socket.connect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('you:joined', onYouJoined);
      socket.off('session:state', onState);
      socket.off('control:state', onControl);
      socket.off('session:started', onStarted);
      socket.off('session:finished', onFinished);
      socket.off('game:over', onGameOver);
      socket.off('session:closed', onClosed);
      socket.off('error', onError);
    };
  }, []);

  /* ── load session info (also validates the code on deep link) ── */
  useEffect(() => {
    let alive = true;
    api
      .session(code)
      .then((data) => {
        if (!alive) return;
        setSnap({ session: data.session, game: data.game, players: data.players });
        if (data.session.status === 'closed') setFatal('This session has ended.');
      })
      .catch((e) => alive && setFatal(e.message));
    return () => {
      alive = false;
    };
  }, [code]);

  const join = () => {
    const clean = name.trim().slice(0, 18);
    if (!clean) {
      setError('Pick a nickname first.');
      return;
    }
    setJoining(true);
    setError(null);
    rememberName(clean);
    const stored = playerStore.get(code);
    getSocket().emit('player:join', {
      code,
      name: clean,
      reconnectToken: stored?.token,
    });
  };

  const leave = () => {
    getSocket().emit('player:leave');
    playerStore.remove(code);
    navigate('/controller');
  };

  /* ── iframe bridge ──────────────────────────────────────────── */
  const postToController = useCallback((message: GameMessage) => {
    iframeRef.current?.contentWindow?.postMessage({ channel: 'consoul', ...message }, '*');
  }, []);

  const sendInit = useCallback(() => {
    if (!snap || !player) return;
    postToController({
      type: 'controller:init',
      payload: {
        player: { id: player.id, name: player.name, seat: player.seat, color: player.color },
        game: { id: snap.game?.id, title: snap.game?.title },
        control: controlRef.current,
      },
    });
  }, [snap, player, postToController]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data as GameMessage;
      if (!data || data.channel !== 'consoul') return;
      if (data.type === 'controller:ready') {
        sendInit();
      } else if (data.type === 'controller:input') {
        const input = data.payload?.input ?? data.payload;
        if (input) getSocket().emit('player:input', { input });
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sendInit]);

  const emitInput = useCallback((button: string, type: 'button' | 'action' = 'button') => {
    getSocket().emit('player:input', { input: { type, button } });
    if ('vibrate' in navigator) navigator.vibrate?.(8);
  }, []);

  const startGame = useCallback(() => {
    getSocket().emit('game:start', { code });
  }, [code]);

  const finishRound = useCallback(() => {
    getSocket().emit('game:finish', {
      result: snap?.session.result ?? overResult ?? null,
    });
  }, [snap?.session.result, overResult]);

  const closeRoom = useCallback(() => {
    if (window.confirm('Close the room for every phone and this screen?')) {
      getSocket().emit('session:close', {});
    }
  }, []);

  /* ── render ─────────────────────────────────────────────────── */
  if (fatal) {
    return (
      <MobileMessage
        title="Session unavailable"
        body={fatal}
        primary={{ label: 'Try another code', onClick: () => navigate('/controller') }}
      />
    );
  }

  if (!snap) {
    return (
      <div className="controller-surface flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-ink-950">
        <MarkOnly size={46} />
        <Spinner className="text-accent" />
        <p className="font-display text-xs font-bold uppercase tracking-[0.25em] text-muted">
          Finding the game
        </p>
      </div>
    );
  }

  const status = snap.session.status;

  const needJoin = !joined && (!me || !snap.players.some((p) => p.id === me.playerId));

  if (needJoin && status === 'lobby') {
    return (
      <NicknameSheet
        code={code}
        gameTitle={snap.game?.title ?? 'Game'}
        name={name}
        setName={setName}
        onJoin={join}
        joining={joining}
        error={error}
        online={online}
        players={snap.players.length}
        maxPlayers={snap.session.maxPlayers}
      />
    );
  }

  if (needJoin && status !== 'lobby') {
    return (
      <MobileMessage
        title="This round already started"
        body="The host has to finish the round before new players can join. Ask them to start a new one, or scan again when the lobby reopens."
        primary={{ label: 'Back', onClick: () => navigate('/controller') }}
      />
    );
  }

  return (
    <div className="controller-surface flex min-h-[100dvh] flex-col bg-ink-950">
      {/* top bar */}
      <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex min-w-0 items-center gap-2.5">
          <MarkOnly size={26} />
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-black leading-tight">
              {snap.game?.title ?? 'consoul'}
            </p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-white/35">
              {status === 'playing' ? 'In play' : status === 'finished' ? 'Round over' : 'Lobby'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isHost && (
            <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.16em] text-accent">
              Host
            </span>
          )}
          <span className={`h-2 w-2 rounded-full ${online ? 'bg-accent' : 'bg-warn'}`} />
          <span className="code-digits text-xs text-white/50">{formatCode(code)}</span>
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 text-white/60"
            aria-label="Invite players"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        {status === 'lobby' && (
          <LobbyView
            snap={snap}
            player={player}
            isHost={isHost}
            canStart={canStart}
            onStart={startGame}
            onReady={() => getSocket().emit('player:ready', { ready: true })}
            onLeave={leave}
            onClose={closeRoom}
            error={error}
          />
        )}

        {status === 'playing' && snap.game && (
          <>
            <GameController
              snap={snap}
              player={player}
              controllerType={snap.game.controllerType}
              hasController={Boolean(snap.game.hasController)}
              iframeRef={iframeRef}
              onReady={sendInit}
              onInput={emitInput}
              online={online}
            />
            {isHost && (
              <HostBar
                gameOver={Boolean(overResult)}
                onFinish={finishRound}
                onClose={closeRoom}
                minPlayers={snap.session.minPlayers}
                connected={snap.players.filter((p) => p.connected).length}
                error={error}
              />
            )}
          </>
        )}

        {status === 'finished' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent/10 text-accent">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="m5 13 4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p className="font-display text-2xl font-black">Round over</p>
            {snap.session.result?.winnerName ? (
              <p className="text-sm text-muted">
                Winner: <span className="font-bold text-accent">{snap.session.result.winnerName}</span>
              </p>
            ) : (
              <p className="max-w-xs text-sm text-muted">
                Nice one. Stay on this page for the next round.
              </p>
            )}
            {snap.session.result?.scores?.length ? (
              <ul className="mt-2 w-full max-w-xs space-y-1.5">
                {snap.session.result.scores.map((s, i) => (
                  <li
                    key={s.playerId}
                    className="flex items-center justify-between rounded-lg bg-white/[0.04] px-3 py-2 text-sm"
                  >
                    <span>
                      {i + 1}. {s.name}
                    </span>
                    <span className="font-display font-black text-accent">{s.score}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {isHost ? (
              <div className="mt-4 flex w-full max-w-xs gap-2">
                <button
                  type="button"
                  onClick={startGame}
                  disabled={!canStart}
                  className="btn-primary flex-1 !py-3.5"
                >
                  Play again
                </button>
                <button type="button" onClick={closeRoom} className="btn-quiet !py-3.5">
                  Close room
                </button>
              </div>
            ) : (
              <p className="mt-3 text-xs text-white/30">Waiting for the host…</p>
            )}
          </div>
        )}

        {(status === 'closed' || status === 'loading') && (
          <div className="flex flex-1 items-center justify-center p-6 text-center">
            <p className="text-sm text-muted">
              {status === 'closed' ? 'This session has ended.' : 'Game is loading…'}
            </p>
          </div>
        )}
      </div>

      {inviteOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink-950/80 p-4 backdrop-blur">
          <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-ink-900 p-6 text-center">
            <p className="eyebrow">Invite</p>
            <p className="h3 mt-1">Add another phone</p>
            <div className="mt-4 flex justify-center">
              <QrCode value={`${joinBase}/controller/${code}`} size={150} />
            </div>
            <div className="mt-4 flex justify-center">
              <JoinCode code={code} />
            </div>
            <button type="button" className="btn-ghost mt-5 w-full" onClick={() => setInviteOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
   Nickname
   ───────────────────────────────────────────────────────────────── */

function NicknameSheet({
  code,
  gameTitle,
  name,
  setName,
  onJoin,
  joining,
  error,
  online,
  players,
  maxPlayers,
}: {
  code: string;
  gameTitle: string;
  name: string;
  setName: (v: string) => void;
  onJoin: () => void;
  joining: boolean;
  error: string | null;
  online: boolean;
  players: number;
  maxPlayers: number;
}) {
  return (
    <div className="controller-surface flex min-h-[100dvh] flex-col bg-ink-950 px-5 pb-8 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="flex items-center justify-between">
        <MarkOnly size={30} />
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/40">
          <span className={`h-2 w-2 rounded-full ${online ? 'bg-accent' : 'bg-warn'}`} />
          {online ? 'Connected' : 'Offline'}
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-center py-8">
        <div className="mx-auto w-full max-w-sm">
          <p className="text-center text-xs font-black uppercase tracking-[0.24em] text-accent">
            {gameTitle}
          </p>
          <h1 className="mt-3 text-center font-display text-3xl font-black">What&apos;s your nickname?</h1>
          <p className="mt-2 text-center text-sm text-muted">
            {players}/{maxPlayers} players in the lobby · code {formatCode(code)}
          </p>

          <div className="mt-8">
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 18))}
              onKeyDown={(e) => e.key === 'Enter' && onJoin()}
              maxLength={18}
              autoFocus
              placeholder="Pickle"
              aria-label="Nickname"
              className="input text-center !text-2xl"
            />
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {['Pickle', 'Comet', 'Tiger', 'Noodle', 'Ghost', 'Rocket'].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setName(suggestion)}
                  className="rounded-full border border-white/10 px-3 py-1 text-xs text-muted hover:border-accent/40 hover:text-paper"
                >
                  {suggestion}
                </button>
              ))}
            </div>

            {error && <p className="mt-3 text-center text-sm text-danger">{error}</p>}

            <button
              type="button"
              onClick={onJoin}
              disabled={joining || !name.trim()}
              className="btn-primary mt-5 w-full !py-4"
            >
              {joining ? <Spinner size={18} /> : null}
              Enter the lobby
            </button>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-white/25">
        Your name is only used in this session.
      </p>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
   Lobby
   ───────────────────────────────────────────────────────────────── */

function LobbyView({
  snap,
  player,
  isHost,
  canStart,
  onStart,
  onReady,
  onLeave,
  onClose,
  error,
}: {
  snap: SessionSnapshot;
  player: SessionPlayer | null;
  isHost: boolean;
  canStart: boolean;
  onStart: () => void;
  onReady: () => void;
  onLeave: () => void;
  onClose: () => void;
  error: string | null;
}) {
  const allHere = snap.players.length >= snap.session.minPlayers;
  return (
    <div className="flex flex-1 flex-col px-5 pb-6 pt-6">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col">
        <div className="flex flex-col items-center">
          {player ? (
            <div
              className="flex h-28 w-28 items-center justify-center rounded-full border-4"
              style={{
                borderColor: player.color.hex,
                background: `radial-gradient(circle at 30% 25%, ${player.color.hex}55, ${player.color.hex}18)`,
                boxShadow: `0 0 60px -18px ${player.color.hex}`,
              }}
            >
              <span className="font-display text-4xl font-black" style={{ color: player.color.hex }}>
                {player.name.slice(0, 1).toUpperCase()}
              </span>
            </div>
          ) : (
            <div className="h-28 w-28 animate-pulse rounded-full bg-white/10" />
          )}
          <p className="mt-4 font-display text-2xl font-black">{player?.name ?? 'You'}</p>
          <p className="mt-1 text-xs font-bold uppercase tracking-[0.18em] text-accent">
            {isHost ? 'Host · controls the screen' : player?.ready ? 'Ready' : 'In the lobby'}
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-white/35">Room</p>
            <p className="text-xs text-muted">
              {snap.players.length}/{snap.session.maxPlayers}
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-1">
            {snap.players.map((p) => (
              <PlayerAvatar key={p.id} player={p} size={44} dim={!p.connected} />
            ))}
          </div>
        </div>

        <div className="mt-6 text-center">
          <p className="font-display text-lg font-black">
            {isHost
              ? allHere
                ? 'Everyone is here'
                : 'Waiting for players'
              : allHere
                ? 'Waiting for the host'
                : 'Wait for more players to join'}
          </p>
          <p className="mt-1 text-sm text-muted">
            {isHost
              ? allHere
                ? 'Start the game on this phone when the room is ready.'
                : `Start unlocks at ${snap.session.minPlayers} connected players.`
              : allHere
                ? 'The host phone starts the game from its lobby.'
                : `This game needs ${snap.session.minPlayers} players to start.`}
          </p>
          {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        </div>

        <div className="mt-auto space-y-2 pt-6">
          {isHost ? (
            <button
              type="button"
              onClick={onStart}
              disabled={!canStart}
              className="btn-primary w-full !py-4 text-base"
            >
              Start game
            </button>
          ) : (
            <button
              type="button"
              onClick={onReady}
              disabled={player?.ready}
              className="btn-primary w-full !py-4 text-base"
            >
              {player?.ready ? 'Ready — waiting for host' : 'Yes, everyone is here'}
            </button>
          )}
          <button type="button" onClick={onLeave} className="btn-quiet w-full text-sm">
            Leave session
          </button>
          {isHost && (
            <button type="button" onClick={onClose} className="btn-quiet w-full text-sm text-danger/80">
              Close room
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
   In-game controller
   ───────────────────────────────────────────────────────────────── */

function GameController({
  snap,
  player,
  controllerType,
  hasController,
  iframeRef,
  onReady,
  onInput,
  online,
}: {
  snap: SessionSnapshot;
  player: SessionSnapshot['players'][number] | null;
  controllerType: ControllerType;
  hasController: boolean;
  iframeRef: React.MutableRefObject<HTMLIFrameElement | null>;
  onReady: () => void;
  onInput: (button: string, type?: 'button' | 'action') => void;
  online: boolean;
}) {
  if (hasController && snap.game) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {/* The iframe needs a definite height: `h-full` alone falls back to
            the browser's 150px default inside an auto-height flex parent. */}
        <div className="relative min-h-0 flex-1 bg-ink-950">
          <iframe
            ref={iframeRef}
            key={snap.game.id}
            title={`${snap.game.title} controller`}
            src={`/games/${snap.game.id}/controller.html`}
            sandbox="allow-scripts allow-pointer-lock"
            allow="autoplay; gamepad"
            className="absolute inset-0 h-full w-full"
            onLoad={onReady}
          />
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2.5 text-[11px] text-white/35">
          <span className="flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-accent' : 'bg-warn'}`} />
            {player?.name}
          </span>
          <span>Keep this screen open</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <GenericController type={controllerType} player={player} onInput={onInput} />
      <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2.5 text-[11px] text-white/35">
        <span className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-accent' : 'bg-warn'}`} />
          {player?.name}
        </span>
        <span>Default {controllerType} controls</span>
      </div>
    </div>
  );
}

function HostBar({
  gameOver,
  onFinish,
  onClose,
  minPlayers,
  connected,
  error,
}: {
  gameOver: boolean;
  onFinish: () => void;
  onClose: () => void;
  minPlayers: number;
  connected: number;
  error: string | null;
}) {
  return (
    <div className="shrink-0 border-t border-white/[0.06] px-4 py-2.5">
      {error && (
        <p className="mb-2 rounded-lg bg-danger/10 px-3 py-1.5 text-[11px] text-danger">{error}</p>
      )}
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/35">
          {gameOver ? 'Round over' : `Host · ${connected}/${minPlayers} here`}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onFinish}
            className={gameOver ? 'btn-primary !px-4 !py-2 text-xs' : 'btn-quiet !px-3 text-xs'}
          >
            {gameOver ? 'Finish round' : 'End round'}
          </button>
          <button type="button" onClick={onClose} className="btn-quiet !px-3 text-xs text-danger/80">
            Close room
          </button>
        </div>
      </div>
    </div>
  );
}

function GenericController({
  type,
  player,
  onInput,
}: {
  type: ControllerType;
  player: SessionSnapshot['players'][number] | null;
  onInput: (button: string, type?: 'button' | 'action') => void;
}) {
  const accent = player?.color.hex ?? '#06F78A';

  const press = (button: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    onInput(button);
  };

  if (type === 'steering') {
    return (
      <div className="flex flex-1 flex-col justify-end gap-4 p-5">
        <div className="mx-auto grid w-full max-w-sm grid-cols-2 gap-3">
          <HoldButton onDown={() => onInput('left')} label="◀" />
          <HoldButton onDown={() => onInput('right')} label="▶" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            className="rounded-2xl bg-white/10 py-8 font-display text-lg font-black text-paper active:bg-white/20"
            onPointerDown={press('brake')}
          >
            Brake
          </button>
          <button
            type="button"
            className="rounded-2xl py-8 font-display text-lg font-black text-ink-950 active:brightness-110"
            style={{ backgroundColor: accent }}
            onPointerDown={press('boost')}
          >
            Boost
          </button>
        </div>
      </div>
    );
  }

  if (type === 'quiz') {
    return (
      <div className="grid flex-1 grid-cols-2 gap-3 p-4">
        {[
          { key: 'a', label: 'A', color: '#FF4D5E' },
          { key: 'b', label: 'B', color: '#4D8DFF' },
          { key: 'c', label: 'C', color: '#FFC53D' },
          { key: 'd', label: 'D', color: '#22E07A' },
        ].map((opt) => (
          <button
            key={opt.key}
            type="button"
            onPointerDown={press(opt.key)}
            className="flex items-center justify-center rounded-2xl font-display text-4xl font-black text-ink-950 active:brightness-110"
            style={{ backgroundColor: opt.color }}
          >
            {opt.label}
          </button>
        ))}
      </div>
    );
  }

  if (type === 'party') {
    return (
      <div className="flex flex-1 flex-col gap-3 p-5">
        <button
          type="button"
          onPointerDown={press('buzz')}
          className="flex-1 rounded-3xl font-display text-4xl font-black text-ink-950 active:scale-[0.98]"
          style={{ backgroundColor: accent, boxShadow: `0 0 80px -20px ${accent}` }}
        >
          BUZZ
        </button>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onPointerDown={press('a')}
            className="rounded-2xl bg-white/10 py-7 font-display text-2xl font-black active:bg-white/20"
          >
            A
          </button>
          <button
            type="button"
            onPointerDown={press('b')}
            className="rounded-2xl bg-white/10 py-7 font-display text-2xl font-black active:bg-white/20"
          >
            B
          </button>
        </div>
      </div>
    );
  }

  // dpad / custom
  return (
    <div className="flex flex-1 flex-col justify-between p-5">
      <div className="mx-auto grid w-full max-w-[280px] grid-cols-3 grid-rows-3 gap-2">
        <span />
        <PadButton label="▲" onPress={press('up')} />
        <span />
        <PadButton label="◀" onPress={press('left')} />
        <span className="flex items-center justify-center">
          <span className="h-3 w-3 rounded-full bg-white/15" />
        </span>
        <PadButton label="▶" onPress={press('right')} />
        <span />
        <PadButton label="▼" onPress={press('down')} />
        <span />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 pb-2">
        <button
          type="button"
          onPointerDown={press('b')}
          className="rounded-2xl bg-white/10 py-7 font-display text-xl font-black active:bg-white/20"
        >
          B
        </button>
        <button
          type="button"
          onPointerDown={press('a')}
          className="rounded-2xl py-7 font-display text-xl font-black text-ink-950 active:brightness-110"
          style={{ backgroundColor: accent }}
        >
          A
        </button>
      </div>
    </div>
  );
}

function PadButton({ label, onPress }: { label: string; onPress: (e: React.PointerEvent) => void }) {
  return (
    <button
      type="button"
      onPointerDown={onPress}
      className="flex aspect-square items-center justify-center rounded-xl bg-white/[0.07] text-xl text-paper active:bg-accent/30"
    >
      {label}
    </button>
  );
}

function HoldButton({ onDown, label }: { onDown: () => void; label: string }) {
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.preventDefault();
        onDown();
      }}
      className="rounded-2xl bg-white/10 py-12 font-display text-3xl font-black active:bg-white/20"
    >
      {label}
    </button>
  );
}

/* ─────────────────────────────────────────────────────────────────
   Small screens
   ───────────────────────────────────────────────────────────────── */

function MobileMessage({
  title,
  body,
  primary,
}: {
  title: string;
  body: string;
  primary: { label: string; onClick: () => void };
}) {
  return (
    <div className="controller-surface flex min-h-[100dvh] flex-col items-center justify-center gap-5 bg-ink-950 p-6 text-center">
      <MarkOnly size={46} />
      <div>
        <p className="font-display text-2xl font-black">{title}</p>
        <p className="mx-auto mt-2 max-w-xs text-sm text-muted">{body}</p>
      </div>
      <button type="button" onClick={primary.onClick} className="btn-primary w-full max-w-xs">
        {primary.label}
      </button>
      <Link to="/" className="text-xs text-white/30">
        consoul
      </Link>
    </div>
  );
}
