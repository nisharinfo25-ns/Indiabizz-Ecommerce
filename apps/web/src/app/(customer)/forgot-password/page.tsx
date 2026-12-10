'use client';

import Link from 'next/link';
import { useState } from 'react';
import { formatAuthClientError, getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setMsg('Password reset instructions have been sent if an account exists for this email.');
    } catch (e2) {
      setErr(formatAuthClientError(e2, 'Unable to send reset link.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-ibz-border bg-ibz-card p-6 sm:p-8">
      <h1 className="text-2xl font-bold text-white">Forgot Password</h1>
      <p className="mt-1 text-sm text-ibz-muted">Enter your registered email to receive a password reset link.</p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
        />
        {err && <p className="text-xs text-red-400">{err}</p>}
        {msg && <p className="text-xs text-emerald-400">{msg}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-lg bg-ibz-gold py-2.5 text-sm font-semibold text-black disabled:opacity-50">
          {busy ? 'Sending...' : 'Send Reset Link'}
        </button>
      </form>
      <p className="mt-4 text-center text-xs text-ibz-muted">
        <Link href="/login" className="text-ibz-gold hover:underline">Back to Sign In</Link>
      </p>
    </div>
  );
}
