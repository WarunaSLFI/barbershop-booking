import type { RequestHandler } from 'express';

type RateLimitOptions = { limit: number; windowMs: number; message: string };

/**
 * A single shared fixed-window limit for the whole process. Enough to keep a public demo
 * on a small database plan from being flooded; not a per-client limiter.
 */
export function fixedWindowRateLimit({ limit, windowMs, message }: RateLimitOptions): RequestHandler {
  let windowStarted = Date.now();
  let requestCount = 0;

  return (_req, res, next) => {
    const now = Date.now();
    if (now - windowStarted >= windowMs) {
      windowStarted = now;
      requestCount = 0;
    }
    if (++requestCount > limit) {
      res.set('Retry-After', String(Math.ceil((windowMs - (now - windowStarted)) / 1_000)));
      res.status(429).json({ message });
      return;
    }
    next();
  };
}
