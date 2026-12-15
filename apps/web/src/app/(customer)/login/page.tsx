'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { sanitizeInternalRedirect } from '@indiabizz/business-logic';
import { mergeGuestCartToDatabase, mergeGuestWishlistToDatabase } from '@customer/lib/guest-cart';
import { formatAuthClientError, getBrowserSupabaseClient } from '@/lib/supabase/browser';

function UnifiedLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeInternalRedirect(searchParams.get('next'), '/');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolveIdentifier(value: string): Promise<string> {
    const trimmed = value.trim();
    if (trimmed.includes('@')) return trimmed.toLowerCase();
    const res = await fetch('/api/auth/resolve-identifier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: trimmed }),
    });
    const payload = (await res.json().catch(() => ({}))) as { email?: string | null };
    return (payload.email || `${trimmed.toLowerCase()}@invalid.local`).trim().toLowerCase();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      setError('Enter valid credentials.');
      return;
    }

    setBusy(true);
    try {
      const email = await resolveIdentifier(cleanId);
      const supabase = getBrowserSupabaseClient();
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (authErr) throw authErr;

      const me = await new IndiabizzApiClient(supabase).getCurrentUserWithRole();

      // Backend role determines destination automatically (never client role toggles)
      if (me.isSeller) {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const verifiedTotp = (factors?.totp ?? []).find((f) => f.status === 'verified');
        if (verifiedTotp) {
          const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (aal?.currentLevel !== 'aal2') {
            setMfaFactorId(verifiedTotp.id);
            setBusy(false);
            return;
          }
        }
        router.replace('/seller/dashboard');
        router.refresh();
        return;
      }

      if (me.userId) {
        try {
          await mergeGuestCartToDatabase(supabase, me.userId);
        } catch {
          // Guest cart merge failures should not block customer sign-in.
        }
        try {
          await mergeGuestWishlistToDatabase(supabase, me.userId);
        } catch {
          // Guest wishlist merge failures should not block customer sign-in.
        }
      }

      const customerTarget = nextPath.startsWith('/seller') ? '/' : nextPath;
      router.replace(customerTarget);
      router.refresh();
    } catch {
      setError('Invalid credentials. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function onVerifyMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaFactorId) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: mfaFactorId });
      if (chErr) throw chErr;
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: ch.id,
        code: totpCode.trim(),
      });
      if (verErr) throw verErr;
      router.replace('/seller/dashboard');
      router.refresh();
    } catch (err) {
      setError(formatAuthClientError(err, 'Invalid authenticator code.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-ibz-border bg-ibz-card p-6 sm:p-8">
      <div className="mb-5 flex flex-col items-center text-center">
        <img src="/brand/logo.png" alt="INDIABIZZ" className="h-10 w-auto object-contain" />
        <h1 className="mt-3 text-2xl font-bold text-white">Sign In to INDIABIZZ</h1>
        <p className="mt-1 text-xs text-ibz-muted">Use your email or user ID and password to continue.</p>
      </div>

      {!mfaFactorId ? (
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ibz-muted">Email or User ID</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ibz-muted">Password</label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
            />
          </div>

          {error && <p className="rounded-lg border border-ibz-error/50 bg-ibz-error/10 p-2.5 text-xs text-red-300">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-ibz-gold py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light disabled:opacity-50"
          >
            {busy ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      ) : (
        <form onSubmit={onVerifyMfa} className="space-y-4">
          <div>
            <label className="block text-xs text-ibz-muted">6-Digit Authenticator Code (MFA)</label>
            <input
              type="text"
              inputMode="numeric"
              required
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="123456"
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-center text-lg tracking-widest text-white focus:border-ibz-gold focus:outline-none"
            />
          </div>
          {error && <p className="rounded-lg border border-ibz-error/50 bg-ibz-error/10 p-2.5 text-xs text-red-300">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-ibz-gold py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light disabled:opacity-50"
          >
            {busy ? 'Verifying...' : 'Verify & Continue'}
          </button>
        </form>
      )}

      <div className="mt-5 flex items-center justify-between text-xs text-ibz-muted">
        <Link href="/forgot-password" className="hover:text-ibz-gold">Forgot password?</Link>
        <Link href="/register" className="text-ibz-gold hover:underline">New customer? Register</Link>
      </div>
    </div>
  );
}

export default function UnifiedLoginPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-ibz-muted">Loading...</div>}>
      <UnifiedLoginInner />
    </Suspense>
  );
}

