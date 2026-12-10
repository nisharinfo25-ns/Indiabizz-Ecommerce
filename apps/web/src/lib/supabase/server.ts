import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';
import { readServerSupabaseEnv, SUPABASE_COOKIE_OPTIONS } from './config';

export function isServerSupabaseConfigured(): boolean {
  return readServerSupabaseEnv().isConfigured;
}

export async function getServerSupabaseClient(): Promise<SupabaseClient> {
  const { url, anonKey } = readServerSupabaseEnv();

  // Support Bearer JWT from authorized API clients
  const hdrs = await headers();
  const authHeader = hdrs.get('authorization');
  if (authHeader?.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      return createClient(url, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
  }

  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookieOptions: SUPABASE_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot mutate cookies during render; middleware refreshes sessions.
        }
      },
    },
  });
}

/**
 * Strictly server-only privileged client. NEVER import or expose to browser/client components.
 */
export function getServiceRoleSupabaseClient(): SupabaseClient {
  const { url, isConfigured } = readServerSupabaseEnv();
  const serviceKey = (process.env['SUPABASE_SERVICE_ROLE_KEY'] || '').trim();
  if (!isConfigured || !serviceKey) {
    throw new Error('Server configuration error: missing SUPABASE_SERVICE_ROLE_KEY.');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
