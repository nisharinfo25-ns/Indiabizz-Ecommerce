import type { SupabaseClient } from '@supabase/supabase-js';
import { getServerSupabaseClient } from './supabase/server';

export interface AuthContext {
  supabase: SupabaseClient;
  userId: string;
  email: string | null;
  isSeller: boolean;
  isCustomer: boolean;
  aal: string | null;
  hasVerifiedMfa: boolean;
}

export async function getAuthContext(): Promise<AuthContext | null> {
  const supabase = await getServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: roles }, { data: aalData }, { data: factors }] = await Promise.all([
    supabase.from('profiles').select('is_active').eq('id', user.id).maybeSingle(),
    supabase.from('user_roles').select('role, is_active').eq('user_id', user.id),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);

  if (profile && profile.is_active === false) {
    throw new Error('FORBIDDEN');
  }

  const activeRoles = (roles ?? []).filter((r) => r.is_active).map((r) => r.role);
  const verifiedTotp = (factors?.totp ?? []).some((f) => f.status === 'verified');

  return {
    supabase,
    userId: user.id,
    email: user.email ?? null,
    isSeller: activeRoles.includes('seller_admin'),
    isCustomer: activeRoles.includes('customer'),
    aal: aalData?.currentLevel ?? null,
    hasVerifiedMfa: verifiedTotp,
  };
}

export async function requireCustomerAuth(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) throw new Error('AUTHENTICATION_REQUIRED');
  return ctx;
}

export async function requireSellerAuth(requireMfaIfEnrolled = false): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) throw new Error('AUTHENTICATION_REQUIRED');
  if (!ctx.isSeller) throw new Error('UNAUTHORIZED_SELLER');
  if (requireMfaIfEnrolled && ctx.hasVerifiedMfa && ctx.aal !== 'aal2') {
    throw new Error('MFA_VERIFICATION_REQUIRED');
  }
  return ctx;
}
