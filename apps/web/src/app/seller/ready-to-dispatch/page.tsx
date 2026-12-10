'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function ReadyToDispatchPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    const res = await client.listOrders({ status: 'READY_TO_DISPATCH', pageSize: 50 });
    setOrders(res.items.filter((o) => o.payment_status === 'VERIFIED'));
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    return client.subscribeOrdersAndNotifications('seller-rtd', () => void load());
  }, []);

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading Ready to Dispatch queue...</div>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-white">Ready to Dispatch ({orders.length})</h1>
        <p className="text-xs text-ibz-muted">Only payment-verified orders appear here. Unpaid orders can never be dispatched.</p>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center text-sm text-ibz-muted">
          No orders waiting for dispatch.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => {
            const addr = o.shipping_address_snapshot;
            const totalUnits = (o.order_items ?? []).reduce((s, i) => s + i.quantity, 0);
            return (
              <div key={o.id} className="rounded-xl border border-ibz-border bg-ibz-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-ibz-gold">{o.order_number}</h2>
                    <p className="text-xs text-ibz-muted">
                      {addr.recipient_name} &bull; {addr.city}, {addr.state} - {addr.pincode}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="rounded-full bg-ibz-success/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                      Payment Verified: {formatINR(o.total_paise)}
                    </span>
                    <p className="mt-1 text-xs text-ibz-muted">{totalUnits} units to pack</p>
                  </div>
                </div>

                <div className="rounded-lg border border-ibz-border bg-ibz-secondary p-3 text-xs text-ibz-muted">
                  <strong className="text-white">Packing Summary:</strong>{' '}
                  {(o.order_items ?? []).map((i) => `${i.product_name} (${i.sku}) x${i.quantity}`).join(', ')}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link href={`/seller/orders/${o.id}`} className="rounded-lg border border-ibz-border px-3 py-1.5 text-xs text-white hover:border-ibz-gold">
                    View Order
                  </Link>
                  <a href={`/api/orders/${o.id}/invoice?format=packing`} target="_blank" rel="noreferrer" className="rounded-lg border border-ibz-border px-3 py-1.5 text-xs text-white hover:border-ibz-gold">
                    Packing Slip
                  </a>
                  <a href={`/api/orders/${o.id}/invoice?format=label`} target="_blank" rel="noreferrer" className="rounded-lg border border-ibz-border px-3 py-1.5 text-xs text-white hover:border-ibz-gold">
                    Shipping Label
                  </a>
                  <a href={`/api/orders/${o.id}/invoice`} target="_blank" rel="noreferrer" className="rounded-lg border border-ibz-border px-3 py-1.5 text-xs text-white hover:border-ibz-gold">
                    A4 Invoice
                  </a>
                  <Link href={`/seller/shipments?dispatchOrderId=${o.id}`} className="rounded-lg bg-ibz-gold px-4 py-1.5 text-xs font-semibold text-black">
                    Dispatch Order
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
