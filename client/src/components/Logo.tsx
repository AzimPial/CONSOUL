export function Logo({ size = 34 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <defs>
          <linearGradient id="consoul-mark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#06F78A" />
            <stop offset="1" stopColor="#05C6A0" />
          </linearGradient>
        </defs>
        <rect x="1.5" y="1.5" width="37" height="37" rx="12" fill="url(#consoul-mark)" />
        <path
          d="M16.5 12.2c0-1.2 1.3-1.9 2.3-1.3l9.2 5.8c1 .6 1 2 0 2.6l-9.2 5.8c-1 .6-2.3-.1-2.3-1.3V12.2Z"
          fill="#080808"
        />
        <circle cx="10.2" cy="20" r="2.1" fill="#080808" opacity="0.55" />
      </svg>
      <span className="font-display text-[21px] font-black tracking-tight text-paper">consoul</span>
    </span>
  );
}

export function MarkOnly({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="consoul-mark-2" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#06F78A" />
          <stop offset="1" stopColor="#05C6A0" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="37" height="37" rx="12" fill="url(#consoul-mark-2)" />
      <path
        d="M16.5 12.2c0-1.2 1.3-1.9 2.3-1.3l9.2 5.8c1 .6 1 2 0 2.6l-9.2 5.8c-1 .6-2.3-.1-2.3-1.3V12.2Z"
        fill="#080808"
      />
      <circle cx="10.2" cy="20" r="2.1" fill="#080808" opacity="0.55" />
    </svg>
  );
}
