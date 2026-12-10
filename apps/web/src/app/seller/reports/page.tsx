'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { SalesReportData } from '@indiabizz/shared-types';
import { Download, Printer } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'last_month' | 'custom';

function getPresetRange(preset: Preset, customStart: string, customEnd: string) {
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  if (preset === 'today') return { start: startOfDay(now).toISOString(), end: endOfDay(now).toISOString() };
  if (preset === 'yesterday') {
    const y = new Date(now.getTime() - 86400000);
    return { start: startOfDay(y).toISOString(), end: endOfDay(y).toISOString() };
  }
  if (preset === 'week') {
    const w = new Date(now.getTime() - 6 * 86400000);
    return { start: startOfDay(w).toISOString(), end: endOfDay(now).toISOString() };
  }
  if (preset === 'month') {
    return { start: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), end: endOfDay(now).toISOString() };
  }
  if (preset === 'last_month') {
    return {
      start: new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString(),
      end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999).toISOString(),
    };
  }
  return {
    start: customStart ? new Date(`${customStart}T00:00:00+05:30`).toISOString() : startOfDay(now).toISOString(),
    end: customEnd ? new Date(`${customEnd}T23:59:59+05:30`).toISOString() : endOfDay(now).toISOString(),
  };
}

export default function SellerReportsPage() {
  const [preset, setPreset] = useState<Preset>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [report, setReport] = useState<SalesReportData | null>(null);
  const [loading, setLoading] = useState(true);

  const range = getPresetRange(preset, customStart, customEnd);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const data = await new IndiabizzApiClient(getBrowserSupabaseClient()).getSalesReport(range.start, range.end);
      setReport(data);
      setLoading(false);
    }
    void load();
  }, [preset, customStart, customEnd]);

  async function exportExcel() {
    if (!report) return;
    const XLSX = await import('xlsx');
    const rows = [
      { Section: 'Summary', Label: 'Total Orders', Count: report.summary.total_orders, AmountINR: '' },
      { Section: 'Summary', Label: 'Verified Payments', Count: report.summary.verified_payments_count, AmountINR: (report.summary.verified_sales_paise / 100).toFixed(2) },
      { Section: 'Summary', Label: 'Pending Payments', Count: report.summary.pending_payments_count, AmountINR: '' },
      { Section: 'Summary', Label: 'Dispatched', Count: report.summary.dispatched_count, AmountINR: '' },
      { Section: 'Summary', Label: 'Delivered', Count: report.summary.delivered_count, AmountINR: (report.summary.delivered_order_value_paise / 100).toFixed(2) },
      ...report.by_category.map((c) => ({ Section: 'Category', Label: c.category_name, Count: c.units_sold, AmountINR: (c.revenue_paise / 100).toFixed(2) })),
      ...report.by_product.map((p) => ({ Section: 'Product', Label: `${p.product_name} (${p.sku})`, Count: p.units_sold, AmountINR: (p.revenue_paise / 100).toFixed(2) })),
    ];
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SalesReport');
    XLSX.writeFile(wb, `indiabizz-sales-report-${preset}.xlsx`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h1 className="text-2xl font-bold text-white">Business Reports &amp; Analytics</h1>
          <p className="text-xs text-ibz-muted">Revenue calculated strictly from verified payments (Asia/Kolkata)</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void exportExcel()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ibz-gold px-3 py-2 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black"
          >
            <Download className="h-3.5 w-3.5" /> Export Excel
          </button>
          <a
            href={`/api/seller/reports/export?start=${encodeURIComponent(range.start)}&end=${encodeURIComponent(range.end)}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ibz-gold px-3 py-2 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-ibz-gold px-3 py-2 text-xs font-semibold text-black"
          >
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* Print Header with Official Logo */}
      <div className="hidden print:flex items-center justify-between border-b border-black pb-4">
        <div className="bg-black p-2 rounded">
          <img src="/brand/logo.png" alt="INDIABIZZ" className="h-9 w-auto" />
        </div>
        <div className="text-right text-xs">
          <strong>INDIABIZZ Sales &amp; Verification Report</strong>
          <div>Generated (IST): {formatISTDateTime(new Date())}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 no-print">
        {(
          [
            ['today', "Today's Orders"],
            ['yesterday', 'Yesterday'],
            ['week', 'This Week'],
            ['month', 'This Month'],
            ['last_month', 'Last Month'],
            ['custom', 'Custom Range'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setPreset(k)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
              preset === k ? 'border-ibz-gold bg-ibz-gold text-black' : 'border-ibz-border bg-ibz-card text-white'
            }`}
          >
            {label}
          </button>
        ))}

        {preset === 'custom' && (
          <div className="flex gap-2">
            <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="rounded border border-ibz-border bg-ibz-card px-2 py-1 text-xs text-white" />
            <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="rounded border border-ibz-border bg-ibz-card px-2 py-1 text-xs text-white" />
          </div>
        )}
      </div>

      {loading || !report ? (
        <div className="py-10 text-center text-sm text-ibz-muted">Aggregating report...</div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-ibz-border bg-ibz-card p-4">
              <p className="text-[11px] text-ibz-muted">Total Orders</p>
              <p className="mt-1 text-xl font-bold">{report.summary.total_orders}</p>
            </div>
            <div className="rounded-xl border border-ibz-border bg-ibz-card p-4">
              <p className="text-[11px] text-ibz-muted">Verified Payments</p>
              <p className="mt-1 text-xl font-bold">{report.summary.verified_payments_count}</p>
            </div>
            <div className="rounded-xl border border-ibz-border bg-ibz-card p-4">
              <p className="text-[11px] text-ibz-muted">Verified Sales</p>
              <p className="mt-1 text-xl font-bold text-ibz-gold">{formatINR(report.summary.verified_sales_paise)}</p>
            </div>
            <div className="rounded-xl border border-ibz-border bg-ibz-card p-4">
              <p className="text-[11px] text-ibz-muted">Pending Payments</p>
              <p className="mt-1 text-xl font-bold">{report.summary.pending_payments_count}</p>
            </div>
            <div className="rounded-xl border border-ibz-border bg-ibz-card p-4">
              <p className="text-[11px] text-ibz-muted">Dispatched</p>
              <p className="mt-1 text-xl font-bold">{report.summary.dispatched_count}</p>
            </div>
            <div className="rounded-xl border border-ibz-border bg-ibz-card p-4">
              <p className="text-[11px] text-ibz-muted">Delivered Value</p>
              <p className="mt-1 text-xl font-bold text-ibz-success">{formatINR(report.summary.delivered_order_value_paise)}</p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
              <h2 className="text-base font-bold text-white">Category-Wise Verified Sales</h2>
              <div className="mt-3 divide-y divide-ibz-border text-xs">
                {report.by_category.length === 0 ? (
                  <p className="py-3 text-ibz-muted">No verified category sales in this period.</p>
                ) : report.by_category.map((c) => (
                  <div key={c.category_name} className="flex justify-between py-2">
                    <span>{c.category_name} ({c.units_sold} units)</span>
                    <span className="font-semibold text-ibz-gold">{formatINR(c.revenue_paise)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
              <h2 className="text-base font-bold text-white">Product-Wise Verified Sales</h2>
              <div className="mt-3 divide-y divide-ibz-border text-xs">
                {report.by_product.length === 0 ? (
                  <p className="py-3 text-ibz-muted">No verified product sales in this period.</p>
                ) : report.by_product.map((p) => (
                  <div key={`${p.product_id}-${p.sku}`} className="flex justify-between py-2">
                    <span>{p.product_name} ({p.sku}) &times; {p.units_sold}</span>
                    <span className="font-semibold text-ibz-gold">{formatINR(p.revenue_paise)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
