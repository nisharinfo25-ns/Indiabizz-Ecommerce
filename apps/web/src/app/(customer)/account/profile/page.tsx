'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function CustomerProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login?next=/account/profile');
        return;
      }
      const { data: prof } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
      setEmail(prof?.email || user.email || '');
      setFullName(prof?.full_name || '');
      setPhone(prof?.phone || '');
      setLoading(false);
    }
    void load();
  }, [router]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: fullName.trim(), phone: phone.trim() })
      .eq('id', user.id);
    setBusy(false);
    setMsg(error ? error.message : 'Profile updated.');
  }

  async function logout() {
    const supabase = getBrowserSupabaseClient();
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading profile...</div>;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">My Profile</h1>
        <button type="button" onClick={() => void logout()} className="rounded-lg border border-ibz-border px-3 py-1.5 text-xs text-red-400 hover:border-red-400">
          Logout
        </button>
      </div>

      <form onSubmit={save} className="space-y-4 rounded-xl border border-ibz-border bg-ibz-card p-6">
        <div>
          <label className="block text-xs text-ibz-muted">Email</label>
          <input type="email" disabled value={email} className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-ibz-muted" />
        </div>
        <div>
          <label className="block text-xs text-ibz-muted">Full Name</label>
          <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none" />
        </div>
        <div>
          <label className="block text-xs text-ibz-muted">Mobile Number</label>
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none" />
        </div>
        {msg && <p className="text-xs text-ibz-gold">{msg}</p>}
        <button type="submit" disabled={busy} className="rounded-lg bg-ibz-gold px-5 py-2 text-sm font-semibold text-black disabled:opacity-50">
          {busy ? 'Saving...' : 'Save Profile'}
        </button>
      </form>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/account/addresses" className="rounded-xl border border-ibz-border bg-ibz-card p-4 hover:border-ibz-gold">
          <h2 className="text-sm font-semibold text-white">Saved Addresses</h2>
          <p className="mt-1 text-xs text-ibz-muted">Manage delivery addresses for faster checkout.</p>
        </Link>
        <Link href="/orders" className="rounded-xl border border-ibz-border bg-ibz-card p-4 hover:border-ibz-gold">
          <h2 className="text-sm font-semibold text-white">My Orders</h2>
          <p className="mt-1 text-xs text-ibz-muted">Track order acceptance, UPI payment, and courier status.</p>
        </Link>
      </div>
    </div>
  );
}
