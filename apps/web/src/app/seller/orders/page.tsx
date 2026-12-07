'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState, Suspense } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import { ORDER_STATUSES, type Order, type OrderStatus } from '@indiabizz/shared-types';
import { OrderStatusBadge } from '@customer/components/OrderStatusBadge';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

function SellerOrdersInner() {
  const searchParams = useSearchParams();
  const initialStatus = (searchParams.get('status') as OrderStatus) || '';
  const [statusFilter, setStatusFilter] = useState<string>(initialStatus);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    // Event-driven expiry check on overdue unpaid payment requests (no cron job required)
    await fetch('/api/seller/expire-overdue', { method: 'POST' }).catch(() => undefined);
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    const res = await client.listOrders({
      page,
      pageSize: 25,
      status: statusFilter ? (statusFilter as OrderStatus) : undefined,
      search: search || undefined,
    });
    setOrders(res.items);
    setTotal(res.total);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    return client.subscribeOrdersAndNotifications('seller-orders-list', () => void load());
  }, [page, statusFilter, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">Orders ({total})</h1>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="Search Order #..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-xs text-white focus:border-ibz-gold focus:outline-none"
          />
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-xs text-white focus:border-ibz-gold focus:outline-none"
          >
            <option value="">All Statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-ibz-muted">Loading orders...</div>
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center text-sm text-ibz-muted">
          No orders match your filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-ibz-border bg-ibz-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-ibz-border bg-ibz-secondary text-ibz-muted">
              <tr>
                <th className="p-3">Order #</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Items</th>
                <th className="p-3">Amount</th>
                <th className="p-3">Status</th>
                <th className="p-3">Date (IST)</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ibz-border">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-ibz-secondary/50">
                  <td className="p-3 font-semibold text-ibz-gold">{o.order_number}</td>
                  <td className="p-3">
                    <p className="font-medium text-white">{o.shipping_address_snapshot.recipient_name}</p>
                    <p className="text-[11px] text-ibz-muted">{o.shipping_address_snapshot.mobile_number}</p>
                  </td>
                  <td className="p-3">{(o.order_items ?? []).reduce((s, i) => s + i.quantity, 0)}</td>
                  <td className="p-3 font-semibold text-white">{formatINR(o.total_paise)}</td>
                  <td className="p-3"><OrderStatusBadge status={o.status} /></td>
                  <td className="p-3 text-ibz-muted">{formatISTDateTime(o.created_at)}</td>
                  <td className="p-3 text-right">
                    <Link
                      href={`/seller/orders/${o.id}`}
                      className="rounded border border-ibz-gold px-2.5 py-1 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black"
                    >
                      Manage
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function SellerOrdersPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-ibz-muted">Loading...</div>}>
      <SellerOrdersInner />
    </Suspense>
  );
}
