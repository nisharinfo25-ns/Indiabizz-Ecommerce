import { NextRequest, NextResponse } from 'next/server';
import { PLACEHOLDER_SUPABASE_ANON_KEY, readServerSupabaseEnv } from '@/lib/supabase/config';

const ALLOWED_PREFIXES = ['auth/v1', 'rest/v1', 'storage/v1', 'functions/v1'] as const;

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-profile',
  'apikey',
  'authorization',
  'cache-control',
  'content-profile',
  'content-type',
  'prefer',
  'range',
  'x-client-info',
  'x-supabase-api-version',
  'x-upsert',
] as const;

const FORWARDED_RESPONSE_HEADERS = [
  'content-disposition',
  'content-range',
  'content-type',
  'location',
  'www-authenticate',
  'x-total-count',
] as const;

function buildSafeSubPath(segments: string[]): string | null {
  const joined = segments.join('/').replace(/^\/+/, '');
  if (!joined || joined.includes('..') || joined.includes('\\')) return null;
  const allowed = ALLOWED_PREFIXES.some(
    (prefix) => joined === prefix || joined.startsWith(`${prefix}/`)
  );
  return allowed ? joined : null;
}

async function handleProxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const subPath = buildSafeSubPath(path ?? []);
  if (!subPath) {
    return NextResponse.json(
      { error: 'INVALID_SUPABASE_PATH', message: 'Invalid endpoint path.', msg: 'Invalid endpoint path.' },
      { status: 400 }
    );
  }

  const { url, anonKey, isConfigured } = readServerSupabaseEnv();
  if (!isConfigured) {
    const msg =
      'Server configuration error: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set in environment variables.';
    return NextResponse.json({ error: 'SUPABASE_NOT_CONFIGURED', message: msg, msg }, { status: 503 });
  }

  const targetUrl = `${url}/${subPath}${req.nextUrl.search}`;
  if (new URL(targetUrl).origin !== new URL(url).origin) {
    return NextResponse.json({ error: 'INVALID_ORIGIN', message: 'Origin mismatch.' }, { status: 400 });
  }

  const outHeaders = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const val = req.headers.get(name);
    if (val) outHeaders.set(name, val);
  }

  const incomingKey = outHeaders.get('apikey');
  if (!incomingKey || incomingKey === PLACEHOLDER_SUPABASE_ANON_KEY) {
    outHeaders.set('apikey', anonKey);
  }

  const incomingAuth = outHeaders.get('authorization');
  if (incomingAuth === `Bearer ${PLACEHOLDER_SUPABASE_ANON_KEY}`) {
    outHeaders.set('authorization', `Bearer ${anonKey}`);
  }

  const method = req.method.toUpperCase();
  const body =
    method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
      ? undefined
      : await req.arrayBuffer().then((buf) => (buf.byteLength > 0 ? buf : undefined));

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers: outHeaders,
      body,
      redirect: 'manual',
    });

    const resHeaders = new Headers();
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const val = upstream.headers.get(name);
      if (val) resHeaders.set(name, val);
    }
    resHeaders.set('Cache-Control', 'no-store');

    if (upstream.status === 204 || upstream.status === 205 || upstream.status === 304) {
      return new NextResponse(null, { status: upstream.status, headers: resHeaders });
    }

    const resBuf = await upstream.arrayBuffer();
    return new NextResponse(resBuf, { status: upstream.status, headers: resHeaders });
  } catch (err) {
    console.error('[INDIABIZZ /api/sb proxy error]', err);
    const msg = 'Unable to connect to authentication/database service. Please try again shortly.';
    return NextResponse.json({ error: 'UPSTREAM_UNREACHABLE', message: msg, msg }, { status: 502 });
  }
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handleProxy(req, ctx);
}
export async function POST(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handleProxy(req, ctx);
}
export async function PUT(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handleProxy(req, ctx);
}
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handleProxy(req, ctx);
}
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handleProxy(req, ctx);
}
export async function HEAD(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handleProxy(req, ctx);
}
export async function OPTIONS(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handleProxy(req, ctx);
}
