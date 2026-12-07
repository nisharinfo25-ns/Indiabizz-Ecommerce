'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR } from '@indiabizz/business-logic';
import type { Coupon } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerCouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [code, setCode] = useState('');
  const [type, setType] = useState<'PERCENTAGE' | 'FLAT_PAISE'>('PERCENTAGE');
  const [value, setValue] = useState('10');
  const [minOrderRupees, setMinOrderRupees] = useState('0');
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    setCoupons(await new IndiabizzApiClient(getBrowserSupabaseClient()).listCoupons());
  }

  useEffect(() => {
    void load();
  }, []);

  async function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const valInt = type === 'PERCENTAGE' ? Number(value) : Math.round(Number(value) * 100);
    const { error } = await getBrowserSupabaseClient().from('coupons').insert({
      code: code.trim().toUpperCase(),
      discount_type: type,
      discount_value: valInt,
      min_order_paise: Math.round(Number(minOrderRupees || 0) * 100),
      is_active: true,
    });
    if (error) setMsg(error.message);
    else {
      setCode('');
      setMsg('Coupon created.');
      void load();
    }
  }

  async function toggle(c: Coupon) {
    await getBrowserSupabaseClient().from('coupons').update({ is_active: !c.is_active }).eq('id', c.id);
    void load();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Coupons</h1>
      <form onSubmit={createCoupon} className="grid gap-3 rounded-xl border border-ibz-border bg-ibz-card p-5 sm:grid-cols-5">
        <input type="text" required placeholder="Code (e.g. GOLD10)" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        <select value={type} onChange={(e) => setType(e.target.value as 'PERCENTAGE' | 'FLAT_PAISE')} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white">
          <option value="PERCENTAGE">Percentage (%)</option>
          <option value="FLAT_PAISE">Flat Discount (INR)</option>
        </select>
        <input type="number" required min="1" placeholder="Value" value={value} onChange={(e) => setValue(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        <input type="number" min="0" placeholder="Min Order (INR)" value={minOrderRupees} onChange={(e) => setMinOrderRupees(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        <button type="submit" className="rounded-lg bg-ibz-gold px-4 py-2 text-xs font-semibold text-black">Create Coupon</button>
      </form>
      {msg && <p className="text-xs text-ibz-gold">{msg}</p>}

      <div className="overflow-x-auto rounded-xl border border-ibz-border bg-ibz-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-ibz-border bg-ibz-secondary text-ibz-muted">
            <tr><th className="p-3">Code</th><th className="p-3">Discount</th><th className="p-3">Min Order</th><th className="p-3">Used</th><th className="p-3">Status</th><th className="p-3 text-right">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-ibz-border">
            {coupons.map((c) => (
              <tr key={c.id}>
                <td className="p-3 font-bold text-ibz-gold">{c.code}</td>
                <td className="p-3">{c.discount_type === 'PERCENTAGE' ? `${c.discount_value}%` : formatINR(c.discount_value)}</td>
                <td className="p-3">{formatINR(c.min_order_paise)}</td>
                <td className="p-3">{c.used_count}</td>
                <td className="p-3">{c.is_active ? 'Active' : 'Disabled'}</td>
                <td className="p-3 text-right">
                  <button type="button" onClick={() => void toggle(c)} className="text-ibz-gold hover:underline">
                    {c.is_active ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
