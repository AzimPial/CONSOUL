import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Game } from '@shared/types';
import { api } from '../lib/api';
import { GameCard } from '../components/GameCard';
import { Spinner } from '../components/Feedback';
import { startConsole } from '../lib/startGame';

export function HomePage() {
  const navigate = useNavigate();
  const [games, setGames] = useState<Game[] | null>(null);
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    let alive = true;
    api
      .games()
      .then((res) => alive && setGames(res.games))
      .catch(() => alive && setGames([]));
    return () => {
      alive = false;
    };
  }, []);

  const featured = useMemo(() => {
    if (!games?.length) return [];
    const picks = games.filter((g) => g.featured);
    return (picks.length ? picks : games).slice(0, 4);
  }, [games]);

  useEffect(() => {
    if (featured.length < 2) return;
    const id = setInterval(() => setSlide((s) => (s + 1) % featured.length), 6500);
    return () => clearInterval(id);
  }, [featured.length]);

  const carouselGame = featured[slide] ?? null;

  return (
    <div>
      {/* ── hero ─────────────────────────────────────────────── */}
      <section className="relative overflow-hidden pb-16 pt-10 sm:pt-16">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(700px 380px at 78% 10%, rgba(6,247,138,0.13), transparent 70%), radial-gradient(500px 300px at 12% 0%, rgba(77,141,255,0.1), transparent 70%)',
          }}
        />
        <div className="shell relative grid items-center gap-14 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="animate-riseIn">
            <span className="eyebrow">Phones + screen = console</span>
            <h1 className="h1 mt-4 text-balance">
              Your room is
              <br />
              the <span className="text-accent">arcade</span>.
            </h1>
            <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-muted">
              Open the console on any screen. Everyone else scans the code and their phone becomes
              a controller. No downloads, no accounts, no controllers to lose.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/play" className="btn-primary !px-8 !py-4">
                Start a console
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5.5v13l11-6.5L8 5.5Z" />
                </svg>
              </Link>
              <Link to="/controller" className="btn-ghost !px-7 !py-4">
                I&apos;m here to play
              </Link>
            </div>
            <div className="mt-10 flex flex-wrap gap-x-8 gap-y-3 text-sm text-muted">
              <span className="flex items-center gap-2">
                <Dot /> Works on any phone
              </span>
              <span className="flex items-center gap-2">
                <Dot /> Up to 8 players
              </span>
              <span className="flex items-center gap-2">
                <Dot /> Zero installs
              </span>
            </div>
          </div>

          <DeviceArt />
        </div>
      </section>

      {/* ── featured carousel ────────────────────────────────── */}
      <section className="shell mt-4">
        <div className="flex items-end justify-between gap-6">
          <div>
            <p className="eyebrow">On the console now</p>
            <h2 className="h2 mt-2">Pick tonight&apos;s game</h2>
          </div>
          <Link to="/games" className="btn-quiet hidden sm:inline-flex">
            Browse all games →
          </Link>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {games === null
            ? Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="card aspect-video animate-pulse" />
              ))
            : featured.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  onPlay={async (g) => {
                    try {
                      await startConsole(g.slug, navigate);
                    } catch {
                      navigate(`/games/${g.slug}`);
                    }
                  }}
                />
              ))}
        </div>

        {carouselGame && (
          <div className="mt-8 flex items-center gap-2">
            {featured.map((g, i) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSlide(i)}
                aria-label={`Feature ${g.title}`}
                className={`h-1.5 rounded-full transition-all ${
                  i === slide ? 'w-8 bg-accent' : 'w-3 bg-white/20 hover:bg-white/40'
                }`}
              />
            ))}
            <span className="ml-2 text-xs text-white/35">Featured tonight</span>
          </div>
        )}
      </section>

      {/* ── how it works ─────────────────────────────────────── */}
      <section className="shell mt-24">
        <p className="eyebrow">Three steps, one minute</p>
        <h2 className="h2 mt-2">From pocket to player</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            {
              n: '01',
              t: 'Open the console',
              d: 'Put the game on a TV, laptop or projector. A join code appears in the corner.',
            },
            {
              n: '02',
              t: 'Scan and pick a name',
              d: 'Point a phone camera at the QR — or type the code at /controller. No app store.',
            },
            {
              n: '03',
              t: 'Press start together',
              d: 'The first phone in owns the room. Its host controls start the round when everyone is ready.',
            },
          ].map((step) => (
            <div key={step.n} className="panel animate-riseIn">
              <span className="font-display text-xs font-black tracking-[0.3em] text-accent/80">
                {step.n}
              </span>
              <p className="h3 mt-3">{step.t}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted">{step.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── live stats strip ─────────────────────────────────── */}
      <section className="shell mt-20">
        <div className="card flex flex-col gap-8 p-8 sm:flex-row sm:items-center sm:justify-around">
          {[
            { k: games?.length ?? '—', v: 'games installed' },
            { k: '8', v: 'players per screen' },
            { k: '<1s', v: 'phone to console' },
            { k: '0', v: 'app installs' },
          ].map((s) => (
            <div key={s.v} className="text-center">
              <p className="font-display text-4xl font-black text-accent">{s.k}</p>
              <p className="mt-1 text-xs uppercase tracking-[0.18em] text-white/40">{s.v}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── library preview ──────────────────────────────────── */}
      <section className="shell mt-24">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow">The library</p>
            <h2 className="h2 mt-2">Made for a full couch</h2>
          </div>
          <Link to="/games" className="btn-quiet">
            See everything →
          </Link>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {games === null ? (
            <div className="col-span-full flex h-40 items-center justify-center text-muted">
              <Spinner className="text-accent" />
            </div>
          ) : games.length === 0 ? (
            <div className="card col-span-full p-10 text-center">
              <p className="h3">No games installed yet</p>
              <p className="mt-2 text-sm text-muted">
                Drop a folder into <code className="text-accent">/games</code> and it appears here.
                See <Link to="/docs" className="text-accent underline">the docs</Link>.
              </p>
            </div>
          ) : (
            games.slice(0, 8).map((game) => <GameCard key={game.id} game={game} />)
          )}
        </div>
      </section>

      {/* ── CTA ─────────────────────────────────────────────── */}
      <section className="shell mt-24">
        <div className="relative overflow-hidden rounded-xl2 border border-accent/20 bg-gradient-to-br from-accent/[0.14] via-ink-850 to-ink-900 p-10 sm:p-14">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-accent/20 blur-3xl" />
          <div className="relative max-w-2xl">
            <p className="eyebrow">No controller left behind</p>
            <h2 className="h2 mt-3 text-3xl sm:text-4xl">
              Everyone already has a controller in their pocket.
            </h2>
            <p className="mt-3 text-muted">
              The screen runs the game. The phones send the inputs. consoul keeps the room in sync
              over a single realtime session — built to be extended with your own games.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/play" className="btn-primary !px-7 !py-4">
                Launch the console
              </Link>
              <Link to="/docs" className="btn-ghost !px-7 !py-4">
                Build a game
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Dot() {
  return <span className="h-1.5 w-1.5 rounded-full bg-accent" />;
}

/** Original CSS-only illustration of a TV with phones as controllers. */
function DeviceArt() {
  return (
    <div className="relative mx-auto hidden w-full max-w-[520px] lg:block">
      <div className="relative animate-floaty">
        <div className="rounded-[26px] border border-white/10 bg-gradient-to-b from-ink-750 to-ink-900 p-3 shadow-[0_50px_120px_-40px_rgba(0,0,0,1)]">
          <div className="relative aspect-video overflow-hidden rounded-[18px] bg-ink-950">
            <div
              className="absolute inset-0 opacity-90"
              style={{
                background:
                  'radial-gradient(120% 90% at 50% 0%, rgba(6,247,138,0.35), transparent 55%), radial-gradient(80% 60% at 80% 100%, rgba(77,141,255,0.35), transparent 60%)',
              }}
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
              <span className="font-display text-[10px] font-black uppercase tracking-[0.5em] text-white/50">
                consoul
              </span>
              <span className="code-digits text-4xl text-paper sm:text-5xl">482 913</span>
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.3em] text-accent">
                waiting for players
              </span>
            </div>
            <div className="absolute inset-x-0 top-0 h-16 animate-scanline bg-gradient-to-b from-transparent via-white/[0.07] to-transparent" />
            <div className="absolute left-4 top-4 flex gap-1.5">
              <span className="h-2 w-2 rounded-full bg-danger/80" />
              <span className="h-2 w-2 rounded-full bg-warn/80" />
              <span className="h-2 w-2 rounded-full bg-accent/80" />
            </div>
          </div>
        </div>
        <div className="mx-auto h-3 w-24 rounded-b-xl bg-ink-800" />
        <div className="mx-auto h-1.5 w-40 rounded-full bg-ink-700" />
      </div>

      <div className="absolute -bottom-10 -left-6 w-[120px] rotate-[-12deg] rounded-[22px] border border-white/15 bg-ink-800 p-2 shadow-2xl">
        <div className="rounded-[15px] bg-ink-950 p-3">
          <div className="mx-auto mb-2 h-1 w-8 rounded-full bg-white/20" />
          <div className="flex items-center justify-center rounded-xl border border-accent/30 bg-accent/10 py-3 font-display text-[11px] font-black text-accent">
            ROLL
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <span className="h-6 rounded-lg bg-white/10" />
            <span className="h-6 rounded-lg bg-white/10" />
          </div>
        </div>
      </div>

      <div className="absolute -right-4 top-10 w-[104px] rotate-[10deg] rounded-[20px] border border-white/15 bg-ink-800 p-2 shadow-2xl">
        <div className="rounded-[13px] bg-ink-950 p-2.5">
          <div className="flex items-center gap-1.5">
            <span className="h-6 w-6 rounded-full bg-accent/80" />
            <span className="text-[9px] font-bold text-white/60">Pickle</span>
          </div>
          <div className="mt-3 space-y-1.5">
            <span className="block h-1.5 w-full rounded-full bg-white/15" />
            <span className="block h-1.5 w-2/3 rounded-full bg-white/15" />
          </div>
        </div>
      </div>
    </div>
  );
}
