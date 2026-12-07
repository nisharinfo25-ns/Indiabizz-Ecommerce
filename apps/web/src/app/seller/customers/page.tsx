'use client';

import { useEffect, useState } from 'react';
import { formatISTDateTime } from '@indiabizz/business-logic';
import type { Profile } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerCustomersPage() {
  const [customers, setCustomers] = useState<Profile[]>([]);

  useEffect(() => {
    async function load() {
      const { data } = await getBrowserSupabaseClient()
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      setCustomers((data ?? []) as Profile[]);
    }
    void load();
  }, []);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-white">Customers</h1>
      <div className="overflow-x-auto rounded-xl border border-ibz-border bg-ibz-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-ibz-border bg-ibz-secondary text-ibz-muted">
            <tr><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Phone</th><th className="p-3">Joined (IST)</th></tr>
          </thead>
          <tbody className="divide-y divide-ibz-border">
            {customers.map((c) => (
              <tr key={c.id}>
                <td className="p-3 font-semibold text-white">{c.full_name || '—'}</td>
                <td className="p-3 text-ibz-muted">{c.email}</td>
                <td className="p-3 text-ibz-muted">{c.phone || '—'}</td>
                <td className="p-3 text-ibz-muted">{formatISTDateTime(c.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
