import { useState } from 'react';
import { formatCode } from '@shared/ids';

export function JoinCode({ code, compact = false }: { code: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const pretty = formatCode(code);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* ignore */
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      title="Copy code"
      className={`group inline-flex items-center gap-3 rounded-2xl bg-ink-950 px-5 ${
        compact ? 'py-2' : 'py-3.5'
      } transition hover:ring-1 hover:ring-accent/40`}
    >
      <span
        className={`code-digits text-paper ${compact ? 'text-xl sm:text-2xl' : 'text-3xl sm:text-4xl'}`}
      >
        {pretty}
      </span>
      <span className="text-[11px] font-semibold uppercase tracking-widest text-white/40 group-hover:text-accent">
        {copied ? 'Copied' : 'Copy'}
      </span>
    </button>
  );
}

export function JoinUrl({ url, compact = false }: { url: string; compact?: boolean }) {
  const display = url.replace(/^https?:\/\//, '');
  return (
    <p className={`font-display font-bold text-white/60 ${compact ? 'text-xs' : 'text-sm'}`}>
      {display}
    </p>
  );
}
