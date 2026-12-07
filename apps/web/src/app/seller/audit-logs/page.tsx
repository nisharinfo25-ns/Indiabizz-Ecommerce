'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatISTDateTime } from '@indiabizz/business-logic';
import type { AuditLog } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerAuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    async function load() {
      const res = await new IndiabizzApiClient(getBrowserSupabaseClient()).listAuditLogs(1, 100);
      setLogs(res.items);
    }
    void load();
  }, []);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-white">Audit Logs</h1>
      <div className="overflow-x-auto rounded-xl border border-ibz-border bg-ibz-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-ibz-border bg-ibz-secondary text-ibz-muted">
            <tr><th className="p-3">Time (IST)</th><th className="p-3">Action</th><th className="p-3">Entity</th><th className="p-3">Source</th><th className="p-3">Details</th></tr>
          </thead>
          <tbody className="divide-y divide-ibz-border">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="p-3 text-ibz-muted">{formatISTDateTime(l.created_at)}</td>
                <td className="p-3 font-semibold text-ibz-gold">{l.action}</td>
                <td className="p-3">{l.entity_type}: {l.entity_id}</td>
                <td className="p-3">{l.source_interface}</td>
                <td className="p-3 font-mono text-[11px] text-ibz-muted">{JSON.stringify(l.details)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
