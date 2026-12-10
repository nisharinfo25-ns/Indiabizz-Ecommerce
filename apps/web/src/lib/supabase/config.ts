import type { CookieOptionsWithName } from '@supabase/ssr';

export const PLACEHOLDER_SUPABASE_URL = 'https://placeholder.supabase.co';
export const PLACEHOLDER_SUPABASE_ANON_KEY = 'placeholder-anon-key';

/**
 * Shared cookie name keeps browser SSR and server handlers aligned even when
 * build-time NEXT_PUBLIC_* values are injected at runtime via /api/sb.
 */
export const SUPABASE_COOKIE_OPTIONS: CookieOptionsWithName = {
  name: 'sb-indiabizz-auth-token',
};

export function isValidSupabaseConfig(url: string, anonKey: string): boolean {
  return Boolean(
    url &&
      anonKey &&
      !url.includes('your-project-ref') &&
      !url.includes('placeholder.supabase.co')
  );
}

/**
 * Server-side env reader using bracket indexing so bundlers do not inline
 * undefined build-time values into API/SSR routes on dynamic hosts.
 */
export function readServerSupabaseEnv(): {
  url: string;
  anonKey: string;
  isConfigured: boolean;
} {
  const rawUrl = (process.env['NEXT_PUBLIC_SUPABASE_URL'] || '').trim().replace(/\/+$/, '');
  const rawKey = (process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] || '').trim();
  const isConfigured = isValidSupabaseConfig(rawUrl, rawKey);
  return {
    url: isConfigured ? rawUrl : PLACEHOLDER_SUPABASE_URL,
    anonKey: isConfigured ? rawKey : PLACEHOLDER_SUPABASE_ANON_KEY,
    isConfigured,
  };
}
