'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { addressSchema } from '@indiabizz/validation';
import type { Address } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

const EMPTY_ADDR = {
  label: 'Home',
  address_type: 'Home' as 'Home' | 'Work' | 'Other',
  recipient_name: '',
  mobile_number: '',
  alternate_mobile_number: '',
  email: '',
  door_number: '',
  street: '',
  area: '',
  landmark: '',
  city: '',
  district: '',
  state: '',
  pincode: '',
  is_default: false,
};

export default function SavedAddressesPage() {
  const router = useRouter();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [form, setForm] = useState(EMPTY_ADDR);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login?next=/account/addresses');
      return;
    }
    const { data } = await supabase.from('addresses').select('*').eq('user_id', user.id).order('is_default', { ascending: false });
    setAddresses((data ?? []) as Address[]);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function addAddress(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = addressSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check address fields.');
      return;
    }
    setBusy(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      if (parsed.data.is_default) {
        await supabase.from('addresses').update({ is_default: false }).eq('user_id', user.id);
      }
      const { error: insErr } = await supabase.from('addresses').insert({
        ...parsed.data,
        user_id: user.id,
      });
      if (insErr) throw insErr;
      setForm(EMPTY_ADDR);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save address.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteAddr(id: string) {
    const supabase = getBrowserSupabaseClient();
    await supabase.from('addresses').delete().eq('id', id);
    await load();
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading addresses...</div>;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <h1 className="text-2xl font-bold text-white">Saved Addresses</h1>

      <div className="grid gap-4 sm:grid-cols-2">
        {addresses.map((a) => (
          <div key={a.id} className="rounded-xl border border-ibz-border bg-ibz-card p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ibz-gold">{a.label} {a.is_default ? '(Default)' : ''}</span>
              <button type="button" onClick={() => void deleteAddr(a.id)} className="text-xs text-red-400 hover:underline">
                Delete
              </button>
            </div>
            <p className="mt-1 font-medium text-white">{a.recipient_name}</p>
            <p className="text-ibz-muted">{a.door_number}, {a.street}, {a.area}{a.landmark ? `, ${a.landmark}` : ''}</p>
            <p className="text-ibz-muted">{a.city}, {a.state} - {a.pincode}</p>
            <p className="mt-1 text-xs text-ibz-muted">{a.mobile_number} | {a.email}</p>
          </div>
        ))}
      </div>

      <form onSubmit={addAddress} className="space-y-4 rounded-xl border border-ibz-border bg-ibz-card p-6">
        <h2 className="text-lg font-bold text-white">Add New Address</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ['label', 'Address Label (Home/Office)'],
              ['recipient_name', 'Full Name'],
              ['mobile_number', 'Mobile Number (10 digits)'],
              ['alternate_mobile_number', 'Alternate Mobile (Optional)'],
              ['email', 'Email'],
              ['door_number', 'House / Door No.'],
              ['street', 'Street'],
              ['area', 'Area / Locality'],
              ['landmark', 'Landmark (Optional)'],
              ['city', 'City'],
              ['district', 'District'],
              ['state', 'State'],
              ['pincode', 'PIN Code (6 digits)'],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs text-ibz-muted">{label}</label>
              <input
                type="text"
                required={key !== 'landmark' && key !== 'alternate_mobile_number' && key !== 'district'}
                value={String(form[key] ?? '')}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
              />
            </div>
          ))}
          <div>
            <label className="block text-xs text-ibz-muted">Address Type</label>
            <select
              value={form.address_type}
              onChange={(e) => setForm((f) => ({ ...f, address_type: e.target.value as 'Home' | 'Work' | 'Other' }))}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
            >
              <option value="Home">Home</option>
              <option value="Work">Work</option>
              <option value="Other">Other</option>
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-white">
          <input type="checkbox" checked={form.is_default} onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))} className="accent-ibz-gold" />
          Set as default shipping address
        </label>
        {error && <p className="text-xs text-red-400">{error}</p>}
        <button type="submit" disabled={busy} className="rounded-lg bg-ibz-gold px-5 py-2 text-sm font-semibold text-black disabled:opacity-50">
          {busy ? 'Saving...' : 'Save Address'}
        </button>
      </form>
    </div>
  );
}
