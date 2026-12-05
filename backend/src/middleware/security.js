import { AppError } from './errors.js';

export function createRateLimiter({
  windowMs,
  max,
  keyGenerator,
  message = 'Too many requests. Please try again shortly.',
  maxEntries = 10000,
}) {
  const buckets = new Map();
  let lastPrune = Date.now();

  function pruneExpired(now) {
    if (now - lastPrune < windowMs && buckets.size < maxEntries) {
      return;
    }
    lastPrune = now;
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
    while (buckets.size > maxEntries) {
      const oldestKey = buckets.keys().next().value;
      buckets.delete(oldestKey);
    }
  }

  function consume(key) {
    const now = Date.now();
    pruneExpired(now);

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      const entry = { count: 1, resetAt: now + windowMs };
      buckets.set(key, entry);
      return { allowed: true, remaining: max - 1, resetAt: entry.resetAt };
    }

    existing.count += 1;
    if (existing.count > max) {
      return { allowed: false, remaining: 0, resetAt: existing.resetAt };
    }
    return { allowed: true, remaining: max - existing.count, resetAt: existing.resetAt };
  }

  function middleware(req, res, next) {
    const key = keyGenerator ? keyGenerator(req) : getClientIp(req);
    const result = consume(key);
    if (!result.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: message,
        code: 'RATE_LIMITED',
      });
    }
    return next();
  }

  return {
    middleware,
    consume,
    reset: (key) => buckets.delete(key),
  };
}

export function getClientIp(req) {
  const xff = req.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function errorHandler(isProd) {
  return function expressErrorHandler(err, req, res, _next) {
    if (res.headersSent) {
      return;
    }

    if (err instanceof AppError) {
      return res.status(err.status).json({
        error: err.message,
        ...(err.code ? { code: err.code } : {}),
        ...(err.errors ? { errors: err.errors } : {}),
      });
    }

    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: 'Malformed JSON request body.',
        code: 'INVALID_JSON',
      });
    }

    if (err?.type === 'entity.too.large') {
      return res.status(413).json({
        error: 'Request payload is too large.',
        code: 'PAYLOAD_TOO_LARGE',
      });
    }

    console.error('[API Error]', {
      method: req.method,
      path: req.originalUrl || req.url,
      message: err?.message,
      stack: isProd ? undefined : err?.stack,
    });

    return res.status(500).json({
      error: 'Internal server error. Please retry shortly.',
      code: 'INTERNAL_ERROR',
    });
  };
}
