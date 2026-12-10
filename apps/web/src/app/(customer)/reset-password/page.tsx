'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatAuthClientError, getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setErr('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setMsg('Password updated successfully. Redirecting to login...');
      setTimeout(() => router.push('/login'), 1500);
    } catch (e2) {
      setErr(formatAuthClientError(e2, 'Unable to reset password.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-ibz-border bg-ibz-card p-6 sm:p-8">
      <h1 className="text-2xl font-bold text-white">Reset Password</h1>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <input
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="New password (min 8 chars)"
          className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
        />
        {err && <p className="text-xs text-red-400">{err}</p>}
        {msg && <p className="text-xs text-emerald-400">{msg}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-lg bg-ibz-gold py-2.5 text-sm font-semibold text-black disabled:opacity-50">
          {busy ? 'Updating...' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}
