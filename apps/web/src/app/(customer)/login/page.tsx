'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, Suspense } from 'react';
import { loginSchema } from '@indiabizz/validation';
import { sanitizeInternalRedirect } from '@indiabizz/business-logic';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

function CustomerLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeInternalRedirect(searchParams.get('next'), '/orders');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter valid credentials.');
      return;
    }

    setBusy(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (authErr) throw authErr;
      router.push(nextPath);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-ibz-border bg-ibz-card p-6 sm:p-8">
      <h1 className="text-2xl font-bold text-white">Customer Sign In</h1>
      <p className="mt-1 text-sm text-ibz-muted">Sign in to manage orders, addresses, and payments.</p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div>
          <label className="block text-xs font-medium text-ibz-muted">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-ibz-muted">Password</label>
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
          {busy ? 'Signing in...' : 'Sign In'}
        </button>
      </form>

      <div className="mt-5 flex items-center justify-between text-xs text-ibz-muted">
        <Link href="/forgot-password" className="hover:text-ibz-gold">Forgot password?</Link>
        <Link href="/register" className="text-ibz-gold hover:underline">Create account</Link>
      </div>
    </div>
  );
}

export default function CustomerLoginPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-ibz-muted">Loading...</div>}>
      <CustomerLoginInner />
    </Suspense>
  );
}
