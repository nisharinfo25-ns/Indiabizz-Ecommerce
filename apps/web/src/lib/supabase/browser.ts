import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isValidSupabaseConfig,
  PLACEHOLDER_SUPABASE_ANON_KEY,
  PLACEHOLDER_SUPABASE_URL,
  SUPABASE_COOKIE_OPTIONS,
} from './config';

let browserClient: SupabaseClient | null = null;
let preferSameOriginProxy = false;

function getBuildTimePublicEnv() {
  // Dot-notation access allows Next.js to inline NEXT_PUBLIC_* into browser chunks.
  const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const rawKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  const hasBuildTimeConfig = isValidSupabaseConfig(rawUrl, rawKey);
  return {
    url: hasBuildTimeConfig ? rawUrl : PLACEHOLDER_SUPABASE_URL,
    anonKey: hasBuildTimeConfig ? rawKey : PLACEHOLDER_SUPABASE_ANON_KEY,
    hasBuildTimeConfig,
  };
}

export function isSupabaseConfigured(): boolean {
  const { hasBuildTimeConfig } = getBuildTimePublicEnv();
  // In the browser, /api/sb provides runtime fallback even if build-time NEXT_PUBLIC_* were absent.
  return hasBuildTimeConfig || typeof window !== 'undefined';
}

function toSameOriginProxyUrl(rawUrl: string, configuredOrigin: string | null): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.origin === PLACEHOLDER_SUPABASE_URL ||
      (configuredOrigin && parsed.origin === configuredOrigin)
    ) {
      const pathAndQuery = `${parsed.pathname.replace(/^\/+/, '')}${parsed.search}`;
      return `/api/sb/${pathAndQuery}`;
    }
  } catch {
    return null;
  }
  return null;
}

function createResilientFetch(configuredUrl: string, hasBuildTimeConfig: boolean): typeof fetch {
  let configuredOrigin: string | null = null;
  try {
    configuredOrigin = new URL(configuredUrl).origin;
  } catch {
    configuredOrigin = null;
  }

  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const proxyUrl =
      typeof window !== 'undefined' ? toSameOriginProxyUrl(rawUrl, configuredOrigin) : null;

    if (proxyUrl && (preferSameOriginProxy || !hasBuildTimeConfig)) {
      const proxyInput = input instanceof Request ? new Request(proxyUrl, input) : proxyUrl;
      return fetch(proxyInput, init);
    }

    const retryReq = input instanceof Request ? input.clone() : null;
    try {
      return await fetch(input, init);
    } catch (err) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      const isReplayableStream =
        typeof ReadableStream !== 'undefined' && init?.body instanceof ReadableStream;
      if (!isAbort && !isReplayableStream && proxyUrl) {
        preferSameOriginProxy = true;
        const retryInput = retryReq ? new Request(proxyUrl, retryReq) : proxyUrl;
        return fetch(retryInput, init);
      }
      throw err;
    }
  };
}

export function formatAuthClientError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(raw)) {
    return 'Network request failed while reaching INDIABIZZ authentication servers. Please check your connection and try again.';
  }
  return raw || fallback;
}

export function getBrowserSupabaseClient(): SupabaseClient {
  if (browserClient) return browserClient;
  const { url, anonKey, hasBuildTimeConfig } = getBuildTimePublicEnv();
  browserClient = createBrowserClient(url, anonKey, {
    cookieOptions: SUPABASE_COOKIE_OPTIONS,
    global: {
      fetch: createResilientFetch(url, hasBuildTimeConfig),
    },
  });
  return browserClient;
}
