import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (now > bucket.resetAt) buckets.delete(key);
  }
}

/**
 * Small fixed-window limiter with no extra dependency.
 * Every route gets its own scope so a busy game API cannot lock admins out.
 */
export function rateLimit(options: {
  scope: string;
  windowMs: number;
  max: number;
  message?: string;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    // Tests and local reverse-proxy setups usually share 127.0.0.1.
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.scope}:${ip}`;
    const now = Date.now();
    sweep(now);

    let bucket = buckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;

    const remaining = Math.max(0, options.max - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(options.max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > options.max) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({
        error: 'RATE_LIMITED',
        message: options.message || 'Too many requests. Try again shortly.',
      });
    }
    return next();
  };
}

/** Test hook. */
export function __resetRateLimits() {
  buckets.clear();
  lastSweep = Date.now();
}
