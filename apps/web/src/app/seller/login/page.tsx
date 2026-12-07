'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { loginSchema } from '@indiabizz/validation';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter valid seller credentials.');
      return;
    }

    setBusy(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const { error: signErr } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (signErr) throw signErr;

      const me = await new IndiabizzApiClient(supabase).getCurrentUserWithRole();
      if (!me.isSeller) {
        await supabase.auth.signOut();
        throw new Error('This account does not have authorized seller administrator permissions.');
      }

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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Seller sign in failed.');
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
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
        factorId: mfaFactorId,
      });
      if (chErr) throw chErr;
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.id,
        code: totpCode.trim(),
      });
      if (verErr) throw verErr;
      router.replace('/seller/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid authenticator code.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-ibz-bg p-4">
      <div className="w-full max-w-md rounded-2xl border border-ibz-border bg-ibz-card p-8">
        <div className="flex flex-col items-center text-center">
          <img src="/brand/logo.png" alt="INDIABIZZ" className="h-12 w-auto object-contain" />
          <span className="mt-3 rounded-full border border-ibz-gold/40 bg-ibz-gold/10 px-3 py-0.5 text-xs font-semibold text-ibz-gold">
            Seller Administration Portal
          </span>
          <p className="mt-2 text-xs text-ibz-muted">
            Private authorized access only. Public registration is disabled.
          </p>
        </div>

        {!mfaFactorId ? (
          <form onSubmit={onLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs text-ibz-muted">Seller Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-ibz-muted">Password</label>
              <input
                type="password"
                required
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
              {busy ? 'Authenticating...' : 'Sign In to Seller Portal'}
            </button>
          </form>
        ) : (
          <form onSubmit={onVerifyMfa} className="mt-6 space-y-4">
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
              {busy ? 'Verifying MFA...' : 'Verify & Continue'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-[11px] text-ibz-muted">
          INDIABIZZ &bull; Developed by Code &amp; Construct
        </p>
      </div>
    </div>
  );
}
