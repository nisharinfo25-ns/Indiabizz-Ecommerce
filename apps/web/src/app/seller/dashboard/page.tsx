'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { Order, SalesReportData, SellerDashboardMetrics } from '@indiabizz/shared-types';
import { OrderStatusBadge } from '@customer/components/OrderStatusBadge';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerDashboardPage() {
  const [metrics, setMetrics] = useState<SellerDashboardMetrics | null>(null);
  const [report, setReport] = useState<SalesReportData | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [lowStockItems, setLowStockItems] = useState<Array<{ variant_id: string; available_stock: number; low_stock_threshold: number; variant?: { sku: string; product?: { name: string } } }>>([]);
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [loading, setLoading] = useState(true);

  async function load() {
    const supabase = getBrowserSupabaseClient();
    const client = new IndiabizzApiClient(supabase);
    const end = new Date().toISOString();
    const start =
      rangeDays === 0
        ? undefined
        : new Date(Date.now() - rangeDays * 24 * 60 * 60 * 1000).toISOString();

    const [m, r, ord, inv] = await Promise.all([
      client.getSellerDashboardMetrics(start, end),
      client.getSalesReport(start ?? new Date(Date.now() - 30 * 86400000).toISOString(), end),
      client.listOrders({ page: 1, pageSize: 8 }),
      supabase
        .from('inventory')
        .select('variant_id, available_stock, low_stock_threshold, variant:product_variants(sku, product:products(name))')
        .order('available_stock', { ascending: true })
        .limit(20),
    ]);

    setMetrics(m);
    setReport(r);
    setRecentOrders(ord.items);
    const low = ((inv.data ?? []) as unknown as typeof lowStockItems).filter(
      (i) => i.available_stock <= i.low_stock_threshold
    );
    setLowStockItems(low.slice(0, 8));
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    return client.subscribeOrdersAndNotifications('seller-dashboard', () => void load());
  }, [rangeDays]);

  if (loading || !metrics) {
    return <div className="py-12 text-center text-sm text-ibz-muted">Loading real-time seller metrics...</div>;
  }

  const statCards = [
    { label: 'Total Products', value: metrics.total_products, href: '/seller/products' },
    { label: 'Active Products', value: metrics.active_products ?? metrics.total_products, href: '/seller/products' },
    { label: 'Total Categories', value: metrics.total_categories ?? 0, href: '/seller/categories' },
    { label: 'Total Customers', value: metrics.total_customers, href: '/seller/customers' },
    { label: 'Total Orders', value: metrics.total_orders, href: '/seller/orders' },
    { label: 'New Orders', value: metrics.new_orders, href: '/seller/orders?status=ORDER_PLACED', highlight: metrics.new_orders > 0 },
    { label: 'Awaiting Approval', value: metrics.new_orders, href: '/seller/orders?status=ORDER_PLACED' },
    { label: 'Payment Pending', value: metrics.awaiting_payment, href: '/seller/orders?status=AWAITING_PAYMENT' },
    { label: 'Payment Verification', value: metrics.payment_verification_pending + metrics.additional_payment_verification_required, href: '/seller/payment-verification', highlight: metrics.payment_verification_pending > 0 },
    { label: 'Ready to Dispatch', value: metrics.ready_to_dispatch, href: '/seller/ready-to-dispatch', highlight: metrics.ready_to_dispatch > 0 },
    { label: 'Dispatched', value: metrics.dispatched_orders, href: '/seller/shipments' },
    { label: 'Delivered', value: metrics.delivered_orders, href: '/seller/orders?status=DELIVERED' },
    { label: 'Cancelled', value: metrics.cancelled_orders ?? 0, href: '/seller/orders?status=ORDER_CANCELLED' },
    { label: 'Low Stock', value: metrics.low_stock_products, href: '/seller/inventory', highlight: metrics.low_stock_products > 0 },
    { label: 'Out of Stock', value: metrics.out_of_stock_products ?? 0, href: '/seller/inventory' },
    { label: "Today's Verified Revenue", value: formatINR(metrics.today_verified_revenue_paise ?? 0), href: '/seller/reports' },
    { label: 'Monthly Verified Revenue', value: formatINR(metrics.monthly_verified_revenue_paise ?? metrics.verified_sales_paise), href: '/seller/reports' },
    { label: 'Total Verified Sales', value: formatINR(metrics.verified_sales_paise), href: '/seller/reports' },
  ];

  const maxDailySales = Math.max(1, ...(report?.daily.map((d) => d.verified_sales_paise) ?? [1]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Seller Dashboard</h1>
          <p className="text-xs text-ibz-muted">Database-aggregated live analytics (Asia/Kolkata)</p>
        </div>
        <select
          value={rangeDays}
          onChange={(e) => setRangeDays(Number(e.target.value))}
          aria-label="Date range filter"
          className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-xs text-white focus:border-ibz-gold focus:outline-none"
        >
          <option value={1}>Last 24 Hours</option>
          <option value={7}>Last 7 Days</option>
          <option value={30}>Last 30 Days</option>
          <option value={90}>Last 90 Days</option>
          <option value={0}>All Time</option>
        </select>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {statCards.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            className={`rounded-xl border p-4 transition hover:border-ibz-gold ${
              c.highlight ? 'border-ibz-gold/60 bg-ibz-gold/5' : 'border-ibz-border bg-ibz-card'
            }`}
          >
            <p className="text-[11px] font-medium uppercase tracking-wider text-ibz-muted">{c.label}</p>
            <p className="mt-1.5 text-lg font-bold text-white">{c.value}</p>
          </Link>
        ))}
      </div>

      {/* Daily Verified Sales & Best Sellers */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Daily Verified Sales Chart</h2>
            <Link href="/seller/reports" className="text-xs text-ibz-gold hover:underline">Full Reports &rarr;</Link>
          </div>
          {report && report.daily.length > 0 ? (
            <div className="mt-4 flex h-44 items-end gap-2 overflow-x-auto pb-2">
              {report.daily.map((d) => {
                const pct = Math.max(6, Math.round((d.verified_sales_paise / maxDailySales) * 100));
                return (
                  <div key={d.day} className="flex min-w-[44px] flex-1 flex-col items-center gap-1.5">
                    <span className="text-[10px] text-ibz-gold">{formatINR(d.verified_sales_paise)}</span>
                    <div className="flex h-28 w-full items-end rounded bg-ibz-secondary p-1">
                      <div className="w-full rounded bg-ibz-gold" style={{ height: `${pct}%` }} />
                    </div>
                    <span className="text-[10px] text-ibz-muted">{d.day.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 text-xs text-ibz-muted">No verified sales recorded in the selected date range.</p>
          )}
        </div>

        <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
          <h2 className="text-base font-bold text-white">Best-Selling Products</h2>
          <div className="mt-3 divide-y divide-ibz-border text-xs">
            {(report?.by_product ?? []).length === 0 ? (
              <p className="py-4 text-ibz-muted">No verified sales yet.</p>
            ) : (
              report!.by_product.slice(0, 6).map((p) => (
                <div key={`${p.product_id}-${p.sku}`} className="flex items-center justify-between py-2">
                  <div className="truncate pr-2">
                    <p className="truncate font-semibold text-white">{p.product_name}</p>
                    <p className="text-[11px] text-ibz-muted">{p.units_sold} sold</p>
                  </div>
                  <span className="font-bold text-ibz-gold">{formatINR(p.revenue_paise)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Recent Orders</h2>
            <Link href="/seller/orders" className="text-xs text-ibz-gold hover:underline">View All</Link>
          </div>
          <div className="mt-3 divide-y divide-ibz-border">
            {recentOrders.length === 0 ? (
              <p className="py-4 text-xs text-ibz-muted">No orders yet.</p>
            ) : (
              recentOrders.map((o) => (
                <Link key={o.id} href={`/seller/orders/${o.id}`} className="flex items-center justify-between gap-2 py-2.5 text-xs hover:text-ibz-gold">
                  <div>
                    <p className="font-semibold text-white">{o.order_number}</p>
                    <p className="text-[11px] text-ibz-muted">{formatISTDateTime(o.created_at)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <OrderStatusBadge status={o.status} />
                    <span className="font-semibold text-ibz-gold">{formatINR(o.total_paise)}</span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Low-Stock &amp; Out-of-Stock Alerts</h2>
            <Link href="/seller/inventory" className="text-xs text-ibz-gold hover:underline">Manage Inventory</Link>
          </div>
          <div className="mt-3 divide-y divide-ibz-border">
            {lowStockItems.length === 0 ? (
              <p className="py-4 text-xs text-ibz-muted">All active variants are adequately stocked.</p>
            ) : (
              lowStockItems.map((item) => (
                <div key={item.variant_id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-white">{item.variant?.product?.name || 'Variant'}</p>
                    <p className="text-[11px] text-ibz-muted">SKU: {item.variant?.sku}</p>
                  </div>
                  <span className={`rounded px-2 py-0.5 font-semibold ${item.available_stock <= 0 ? 'bg-ibz-error/25 text-red-300' : 'bg-ibz-warning/20 text-amber-300'}`}>
                    {item.available_stock <= 0 ? 'Out of Stock' : `${item.available_stock} left`}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
