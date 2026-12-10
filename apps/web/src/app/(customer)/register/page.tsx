'use client';

import Link from 'next/link';
import { useState } from 'react';
import { registerCustomerSchema } from '@indiabizz/validation';
import { formatAuthClientError, getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function CustomerRegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (password !== confirmPassword) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    const parsed = registerCustomerSchema.safeParse({ fullName, email, phone, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Please check your registration details.');
      return;
    }

    setBusy(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const { error: signErr } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            full_name: parsed.data.fullName,
            phone: parsed.data.phone,
          },
        },
      });
      if (signErr) throw signErr;
      setSuccess('Account created! Check your email inbox to verify your address, or sign in directly if verification is disabled.');
    } catch (err) {
      setError(formatAuthClientError(err, 'Registration failed.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-ibz-border bg-ibz-card p-6 sm:p-8">
      <h1 className="text-2xl font-bold text-white">Create Customer Account</h1>
      <p className="mt-1 text-sm text-ibz-muted">Register to shop on INDIABIZZ.</p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div>
          <label className="block text-xs font-medium text-ibz-muted">Full Name</label>
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-ibz-muted">Mobile Number (10 digits)</label>
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="9876543210"
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-ibz-muted">Email Address</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-ibz-muted">Password (min 8 chars)</label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-ibz-muted">Confirm Password</label>
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
          />
        </div>

        {error && <p className="rounded-lg border border-ibz-error/50 bg-ibz-error/10 p-2.5 text-xs text-red-300">{error}</p>}
        {success && <p className="rounded-lg border border-ibz-success/50 bg-ibz-success/10 p-2.5 text-xs text-emerald-300">{success}</p>}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-ibz-gold py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light disabled:opacity-50"
        >
          {busy ? 'Creating Account...' : 'Register'}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-ibz-muted">
        Already have an account? <Link href="/login" className="text-ibz-gold hover:underline">Sign In</Link>
      </p>
    </div>
  );
}
