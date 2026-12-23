type RateEntry = { count: number; resetAt: number };

const buckets = new Map<string, RateEntry>();

export function createRateLimiter(options: { windowMs: number; limit: number }) {
  return (req: any, res: any, next: any) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }
    if (entry.count >= options.limit) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
    entry.count += 1;
    next();
  };
}

export function validateSecurityConfig() {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 32 || secret.includes('replace-with')) {
    throw new Error('JWT_SECRET must be a unique secret of at least 32 characters.');
  }
  const corsOrigin = process.env.CORS_ORIGIN?.trim();
  if (process.env.NODE_ENV === 'production' && !corsOrigin) {
    throw new Error('CORS_ORIGIN must be explicitly configured in production.');
  }
}
