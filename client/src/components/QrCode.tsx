import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function QrCode({ value, size = 168 }: { value: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(value, {
      margin: 1,
      width: size * 2,
      color: { dark: '#080808', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setSrc(url);
      })
      .catch(() => {
        if (!cancelled) setSrc(null);
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  return (
    <div
      className="flex items-center justify-center rounded-2xl bg-white p-2.5"
      style={{ width: size + 20, height: size + 20 }}
    >
      {src ? (
        <img src={src} width={size} height={size} alt="Scan to join with your phone" />
      ) : (
        <div className="h-full w-full animate-pulse rounded-xl bg-ink-800" />
      )}
    </div>
  );
}
