'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { CustomerSummary } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerCustomersPage() {
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    async function load() {
      const supabase = getBrowserSupabaseClient();
      try {
        const list = await new IndiabizzApiClient(supabase).getSellerCustomersSummary();
        setCustomers(list);
      } catch {
        const { data } = await supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(200);
        setCustomers(
          (data ?? []).map((p) => ({
            id: p.id,
            email: p.email,
            full_name: p.full_name,
            phone: p.phone,
            created_at: p.created_at,
            total_orders: 0,
            verified_purchase_paise: 0,
          }))
        );
      }
    }
    void load();
  }, []);

  const filtered = customers.filter(
    (c) =>
      !search.trim() ||
      c.full_name.toLowerCase().includes(search.toLowerCase()) ||
      c.email.toLowerCase().includes(search.toLowerCase()) ||
      (c.phone ?? '').includes(search.trim())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">Customers ({filtered.length})</h1>
        <input
          type="search"
          placeholder="Search name, email, mobile..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-xs text-white focus:border-ibz-gold focus:outline-none"
        />
      </div>
      <div className="overflow-x-auto rounded-xl border border-ibz-border bg-ibz-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-ibz-border bg-ibz-secondary text-ibz-muted">
            <tr>
              <th className="p-3">Customer Name</th>
              <th className="p-3">Email</th>
              <th className="p-3">Mobile</th>
              <th className="p-3">Total Orders</th>
              <th className="p-3">Verified Purchase</th>
              <th className="p-3">Registered (IST)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ibz-border">
            {filtered.map((c) => (
              <tr key={c.id}>
                <td className="p-3 font-semibold text-white">{c.full_name || '—'}</td>
                <td className="p-3 text-ibz-muted">{c.email}</td>
                <td className="p-3 text-ibz-muted">{c.phone || '—'}</td>
                <td className="p-3 font-semibold text-white">{c.total_orders}</td>
                <td className="p-3 font-semibold text-ibz-gold">{formatINR(c.verified_purchase_paise)}</td>
                <td className="p-3 text-ibz-muted">{formatISTDateTime(c.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
