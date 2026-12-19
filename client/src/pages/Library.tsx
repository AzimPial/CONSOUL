import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Game, GameCategory } from '@shared/types';
import { api } from '../lib/api';
import { GameCard } from '../components/GameCard';
import { EmptyState, PageLoader } from '../components/Feedback';
import { startConsole } from '../lib/startGame';

const PLAYER_FILTERS = [1, 2, 4, 5, 8];

export function LibraryPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [games, setGames] = useState<Game[] | null>(null);
  const [categories, setCategories] = useState<GameCategory[]>([]);
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);

  const category = params.get('category') ?? 'all';
  const players = params.get('players') ? Number(params.get('players')) : undefined;

  useEffect(() => {
    api.categories().then((r) => setCategories(r.categories)).catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setGames(null);
    setError(null);
    const timer = setTimeout(() => {
      api
        .games({ category, q: query.trim() || undefined, players })
        .then((r) => alive && setGames(r.games))
        .catch((e) => alive && setError(e.message));
    }, query ? 220 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [category, players, query]);

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const activeFilters = useMemo(
    () => (category !== 'all' ? 1 : 0) + (players ? 1 : 0) + (query ? 1 : 0),
    [category, players, query],
  );

  async function play(game: Game) {
    setStarting(game.id);
    try {
      await startConsole(game.slug, navigate);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the game.');
      setStarting(null);
    }
  }

  return (
    <div className="shell py-12 sm:py-16">
      <div className="max-w-2xl">
        <p className="eyebrow">The library</p>
        <h1 className="h1 mt-3 text-4xl sm:text-5xl">Games for every group and mood</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-muted">
          Every title here runs on the shared screen while phones handle the controls. Filter by
          category or how many people are in the room — then hit play.
        </p>
      </div>

      <div className="mt-9 flex flex-col gap-4">
        <div className="relative">
          <svg
            className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-white/30"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              update('q', e.target.value || null);
            }}
            placeholder="Search games, genres, vibes…"
            className="input !pl-12"
            aria-label="Search games"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                update('q', null);
              }}
              className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-white/40 hover:text-paper"
              aria-label="Clear search"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => update('category', null)}
            className={`chip ${category === 'all' ? 'chip-active' : ''}`}
          >
            All categories
          </button>
          {categories.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => update('category', c.slug)}
              className={`chip ${category === c.slug ? 'chip-active' : ''}`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 font-display text-[11px] font-black uppercase tracking-[0.18em] text-white/35">
            Players
          </span>
          <button
            type="button"
            onClick={() => update('players', null)}
            className={`chip !px-3.5 !py-1.5 text-xs ${!players ? 'chip-active' : ''}`}
          >
            Any
          </button>
          {PLAYER_FILTERS.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => update('players', String(n))}
              className={`chip !px-3.5 !py-1.5 text-xs ${players === n ? 'chip-active' : ''}`}
            >
              {n}
              {n === PLAYER_FILTERS[PLAYER_FILTERS.length - 1] ? '+' : ''}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 flex items-center justify-between border-t border-white/[0.06] pt-6">
        <p className="text-sm text-muted">
          {games === null ? 'Loading…' : `${games.length} game${games.length === 1 ? '' : 's'}`}
          {activeFilters > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setParams(new URLSearchParams(), { replace: true });
              }}
              className="ml-3 text-xs font-semibold text-accent hover:underline"
            >
              Clear filters
            </button>
          )}
        </p>
      </div>

      {error && (
        <div className="mt-6 rounded-2xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          {error}
        </div>
      )}

      {games === null ? (
        <PageLoader label="Opening the shelf" />
      ) : games.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="Nothing matches that"
            body="Try a different category, player count or search. New games can be dropped into the /games folder at any time."
          />
        </div>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {games.map((game) => (
            <div key={game.id} className={starting === game.id ? 'opacity-60' : ''}>
              <GameCard game={game} onPlay={play} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
