import { NextRequest, NextResponse } from 'next/server';

interface Bucket {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, Bucket>();

export function checkRateLimit(
  req: NextRequest,
  keyPrefix: string,
  maxRequests = Number(process.env.RATE_LIMIT_MAX_REQUESTS ?? 60),
  windowSeconds = Number(process.env.RATE_LIMIT_WINDOW_SECONDS ?? 60)
): NextResponse | null {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';
  const key = `${keyPrefix}:${ip}`;
  const now = Date.now();

  const existing = memoryStore.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryStore.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return null;
  }

  if (existing.count >= maxRequests) {
    const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment and retry.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } }
    );
  }

  existing.count += 1;
  return null;
}
