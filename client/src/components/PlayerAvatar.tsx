import type { SessionPlayer } from '@shared/types';

export function PlayerAvatar({
  player,
  size = 64,
  dim = false,
}: {
  player: SessionPlayer;
  size?: number;
  dim?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-2" style={{ width: size + 24 }}>
      <div
        className={`relative flex items-center justify-center rounded-full border-[3px] transition ${
          dim ? 'opacity-40 grayscale' : ''
        }`}
        style={{
          width: size,
          height: size,
          borderColor: player.color.hex,
          background: `radial-gradient(circle at 30% 25%, ${player.color.hex}55, ${player.color.hex}18)`,
          boxShadow: dim ? 'none' : `0 0 30px -8px ${player.color.hex}80`,
        }}
      >
        <span
          className="font-display font-black"
          style={{ fontSize: size * 0.4, color: player.color.hex }}
        >
          {player.name.slice(0, 1).toUpperCase()}
        </span>
        {!player.connected && (
          <span className="absolute -bottom-1 -right-1 rounded-full border-2 border-ink-950 bg-warn px-1.5 text-[9px] font-black text-ink-950">
            !
          </span>
        )}
      </div>
      <p className="max-w-full truncate text-center font-display text-xs font-bold text-paper/85">
        {player.name}
      </p>
    </div>
  );
}

export function EmptySeat({ size = 64 }: { size?: number }) {
  return (
    <div className="flex flex-col items-center gap-2" style={{ width: size + 24 }}>
      <div
        className="flex items-center justify-center rounded-full border-2 border-dashed border-white/20 text-white/25"
        style={{ width: size, height: size }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 5v14M5 12h14" strokeLinecap="round" />
        </svg>
      </div>
      <p className="font-display text-[10px] font-bold uppercase tracking-wider text-white/25">Open</p>
    </div>
  );
}
