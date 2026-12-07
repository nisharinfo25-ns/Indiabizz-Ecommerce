'use client';

import { useEffect, useState } from 'react';
import { formatISTDateTime } from '@indiabizz/business-logic';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

interface InvRow {
  variant_id: string;
  physical_stock: number;
  reserved_stock: number;
  available_stock: number;
  low_stock_threshold: number;
  variant?: { sku: string; colour: string | null; size: string | null; product?: { name: string } };
}

interface MovementRow {
  id: string;
  movement_type: string;
  quantity_delta: number;
  physical_after: number;
  reserved_after: number;
  reason: string;
  source_interface: string;
  created_at: string;
  variant?: { sku: string };
}

export default function SellerInventoryPage() {
  const [rows, setRows] = useState<InvRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [deltaMap, setDeltaMap] = useState<Record<string, string>>({});
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const supabase = getBrowserSupabaseClient();
    const [{ data: inv }, { data: mov }] = await Promise.all([
      supabase.from('inventory').select('*, variant:product_variants(sku, colour, size, product:products(name))').order('available_stock', { ascending: true }).limit(100),
      supabase.from('inventory_movements').select('*, variant:product_variants(sku)').order('created_at', { ascending: false }).limit(50),
    ]);
    setRows((inv ?? []) as unknown as InvRow[]);
    setMovements((mov ?? []) as unknown as MovementRow[]);
  }

  useEffect(() => {
    void load();
  }, []);

  async function adjust(variantId: string) {
    setMsg(null);
    const delta = Number(deltaMap[variantId] || 0);
    const reason = (reasonMap[variantId] || '').trim();
    const res = await fetch('/api/seller/inventory/adjust', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ variantId, delta, reason, source: 'seller_web' }),
    });
    const json = await res.json();
    if (!res.ok) setMsg(json.error || 'Adjustment failed.');
    else {
      setMsg('Inventory updated.');
      setDeltaMap((m) => ({ ...m, [variantId]: '' }));
      setReasonMap((m) => ({ ...m, [variantId]: '' }));
      void load();
    }
  }

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-white">Inventory Management</h1>
      {msg && <p className="text-xs text-ibz-gold">{msg}</p>}

      <div className="overflow-x-auto rounded-xl border border-ibz-border bg-ibz-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-ibz-border bg-ibz-secondary text-ibz-muted">
            <tr>
              <th className="p-3">SKU / Product</th>
              <th className="p-3">Physical</th>
              <th className="p-3">Reserved</th>
              <th className="p-3">Available</th>
              <th className="p-3">Adjust Stock (+/-) &amp; Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ibz-border">
            {rows.map((r) => (
              <tr key={r.variant_id}>
                <td className="p-3">
                  <p className="font-semibold text-white">{r.variant?.product?.name}</p>
                  <p className="text-[11px] text-ibz-gold">{r.variant?.sku}</p>
                </td>
                <td className="p-3">{r.physical_stock}</td>
                <td className="p-3 text-ibz-warning">{r.reserved_stock}</td>
                <td className="p-3 font-bold text-white">{r.available_stock}</td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-2">
                    <input type="number" placeholder="+/- Qty" value={deltaMap[r.variant_id] || ''} onChange={(e) => setDeltaMap((m) => ({ ...m, [r.variant_id]: e.target.value }))} className="w-20 rounded border border-ibz-border bg-ibz-secondary px-2 py-1 text-white" />
                    <input type="text" placeholder="Reason..." value={reasonMap[r.variant_id] || ''} onChange={(e) => setReasonMap((m) => ({ ...m, [r.variant_id]: e.target.value }))} className="min-w-[140px] flex-1 rounded border border-ibz-border bg-ibz-secondary px-2 py-1 text-white" />
                    <button type="button" onClick={() => void adjust(r.variant_id)} className="rounded bg-ibz-gold px-3 py-1 font-semibold text-black">
                      Apply
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
        <h2 className="text-base font-bold text-white">Recent Stock History</h2>
        <div className="mt-3 divide-y divide-ibz-border text-xs">
          {movements.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                <strong className="text-ibz-gold">{m.variant?.sku}</strong> &bull; {m.movement_type} ({m.quantity_delta > 0 ? `+${m.quantity_delta}` : m.quantity_delta}) &bull; {m.reason}
              </span>
              <span className="text-ibz-muted">
                Phys: {m.physical_after} / Res: {m.reserved_after} &bull; {formatISTDateTime(m.created_at)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
