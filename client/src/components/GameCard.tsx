import { Link } from 'react-router-dom';
import type { Game } from '@shared/types';

export function GameCard({ game, onPlay }: { game: Game; onPlay?: (game: Game) => void }) {
  const players =
    game.minPlayers === game.maxPlayers
      ? `${game.minPlayers} player${game.minPlayers > 1 ? 's' : ''}`
      : `${game.minPlayers}–${game.maxPlayers} players`;

  return (
    <div className="group relative">
      <div className="relative overflow-hidden rounded-card border border-white/[0.07] bg-ink-850">
        <div className="relative aspect-video overflow-hidden">
          <img
            src={game.cover}
            alt={game.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.06]"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.opacity = '0';
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(74deg, rgba(0,0,0,0.5) -2%, rgba(0,0,0,0) 52%), linear-gradient(0deg, rgba(8,8,8,0.55), transparent 45%)',
            }}
          />
          {game.featured && (
            <span className="absolute left-3 top-3 rounded-full bg-accent px-2.5 py-1 font-display text-[10px] font-black uppercase tracking-wider text-ink-950">
              Featured
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-3">
            <div>
              <p className="font-display text-sm font-black text-white drop-shadow sm:text-base">
                {game.title}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-white/70">
                {players} · {game.categoryName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onPlay?.(game)}
              className="relative z-10 flex h-9 w-9 items-center justify-center rounded-full bg-accent text-ink-950 shadow-lg transition hover:scale-105"
              aria-label={`Play ${game.title}`}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5.5v13l11-6.5L8 5.5Z" />
              </svg>
            </button>
          </div>
        </div>
      </div>
      <Link
        to={`/games/${game.slug}`}
        className="absolute inset-0 rounded-card focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
        aria-label={`${game.title} details`}
      />
    </div>
  );
}
