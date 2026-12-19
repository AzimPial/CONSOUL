import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Game } from '@shared/types';
import { api } from '../lib/api';
import { PageLoader, Spinner } from '../components/Feedback';
import { startConsole } from '../lib/startGame';

export function GameDetailPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let alive = true;
    setGame(null);
    setError(null);
    api
      .game(slug)
      .then((r) => alive && setGame(r.game))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [slug]);

  if (error) {
    return (
      <div className="shell py-24">
        <div className="card mx-auto max-w-md p-10 text-center">
          <p className="h2">Game not found</p>
          <p className="mt-2 text-sm text-muted">{error}</p>
          <Link to="/games" className="btn-primary mt-6">
            Back to the library
          </Link>
        </div>
      </div>
    );
  }

  if (!game) return <PageLoader label="Loading game" />;

  async function play() {
    setStarting(true);
    try {
      await startConsole(game!.slug, navigate);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start.');
      setStarting(false);
    }
  }

  return (
    <div>
      <div className="relative">
        <div className="absolute inset-0 h-[420px] overflow-hidden">
          <img src={game.hero || game.cover} alt="" className="h-full w-full object-cover opacity-40" />
          <div className="absolute inset-0 bg-gradient-to-b from-ink-950/40 via-ink-950/80 to-ink-950" />
        </div>

        <div className="shell relative pt-8">
          <Link to="/games" className="btn-quiet !px-0 text-sm">
            ← All games
          </Link>

          <div className="mt-10 grid gap-10 pb-4 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip !py-1.5 text-xs">{game.categoryName}</span>
                <span className="chip !py-1.5 text-xs">
                  {game.minPlayers === game.maxPlayers
                    ? `${game.minPlayers} player${game.minPlayers > 1 ? 's' : ''}`
                    : `${game.minPlayers}–${game.maxPlayers} players`}
                </span>
                {game.featured && <span className="chip chip-active !py-1.5 text-xs">Featured</span>}
              </div>
              <h1 className="h1 mt-4 text-4xl sm:text-6xl">{game.title}</h1>
              <p className="mt-3 max-w-2xl text-lg text-muted">{game.tagline}</p>
              <p className="mt-6 max-w-2xl whitespace-pre-line text-[15px] leading-relaxed text-muted/90">
                {game.description}
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3">
                <button type="button" onClick={play} className="btn-primary !px-8 !py-4" disabled={starting}>
                  {starting ? <Spinner size={18} /> : null}
                  Start playing now
                </button>
                <Link to="/controller" className="btn-ghost !px-6 !py-4">
                  Join with a phone
                </Link>
              </div>
              <p className="mt-4 text-xs text-white/35">
                Starts a live session and shows a join code on this screen.
              </p>
            </div>

            <div className="card overflow-hidden">
              <img src={game.cover} alt={`${game.title} key art`} className="aspect-video w-full object-cover" />
              <div className="space-y-3 p-5">
                <Row label="Category" value={game.categoryName} />
                <Row
                  label="Players"
                  value={`${game.minPlayers}–${game.maxPlayers}`}
                />
                <Row label="Orientation" value={game.orientation} />
                <Row label="Controls" value={controllerLabel(game.controllerType)} />
                <Row label="Plays" value={String(game.plays)} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="shell mt-12 grid gap-4 sm:grid-cols-3">
        {[
          { t: 'Open the console', d: 'The screen shows a 6-digit code and a QR.' },
          { t: 'Scan with a phone', d: 'Each player enters a name — no app required.' },
          { t: 'Play together', d: 'The first phone is host and starts the round when enough players are in.' },
        ].map((s, i) => (
          <div key={s.t} className="panel">
            <span className="font-display text-xs font-black tracking-[0.3em] text-accent/80">
              0{i + 1}
            </span>
            <p className="h3 mt-2">{s.t}</p>
            <p className="mt-1 text-sm text-muted">{s.d}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-white/[0.06] pb-2 last:border-0 last:pb-0">
      <span className="text-xs uppercase tracking-[0.15em] text-white/35">{label}</span>
      <span className="font-display text-sm font-bold capitalize text-paper">{value}</span>
    </div>
  );
}

function controllerLabel(type: Game['controllerType']) {
  switch (type) {
    case 'dpad':
      return 'D-pad + buttons';
    case 'steering':
      return 'Tilt / steering wheel';
    case 'quiz':
      return 'Answer pads';
    case 'party':
      return 'Party buttons';
    default:
      return 'Custom game controller';
  }
}
