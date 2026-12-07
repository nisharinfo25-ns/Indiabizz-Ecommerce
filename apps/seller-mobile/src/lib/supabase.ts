import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';

const SecureStoreAdapter = {
  getItem: async (key: string) => {
    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string) => {
    try {
      await SecureStore.setItemAsync(key, value);
    } catch {
      // ignore storage errors on unsupported environments
    }
  },
  removeItem: async (key: string) => {
    try {
      await SecureStore.deleteItemAsync(key);
    } catch {
      // ignore
    }
  },
};

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;
export const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || extra.supabaseUrl || '';
export const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || extra.supabaseAnonKey || '';
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL || extra.apiBaseUrl || 'https://seller.indiabizz.in';

export function isMobileBackendConfigured(): boolean {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      !SUPABASE_URL.includes('localhost') &&
      !SUPABASE_URL.includes('127.0.0.1') &&
      !SUPABASE_URL.includes('your-project-ref')
  );
}

let client: SupabaseClient | null = null;

export function getMobileSupabase(): SupabaseClient {
  if (client) return client;
  client = createClient(
    SUPABASE_URL || 'https://placeholder.supabase.co',
    SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      auth: {
        storage: SecureStoreAdapter,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    }
  );
  return client;
}

export async function uploadPrivateImageFromUri(
  bucket: 'courier-receipts' | 'product-images' | 'banners' | 'brand-assets',
  uri: string,
  isPublic = false
): Promise<{ path: string; publicUrl?: string }> {
  const supabase = getMobileSupabase();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Seller session expired. Please sign in again.');

  const formData = new FormData();
  formData.append('bucket', bucket);
  formData.append('file', {
    uri,
    name: `upload-${Date.now()}.jpg`,
    type: 'image/jpeg',
  } as unknown as Blob);

  const endpoint = isPublic ? '/api/uploads/public' : '/api/uploads/private';
  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
    },
    body: formData,
  });

  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'Upload failed.');
  return json;
}
