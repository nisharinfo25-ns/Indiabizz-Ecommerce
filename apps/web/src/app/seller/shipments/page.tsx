'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState, Suspense } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { COURIER_COMPANIES, type Order } from '@indiabizz/shared-types';
import { ImageCompressUpload, type UploadedImageInfo } from '@customer/components/ImageCompressUpload';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

function ShipmentsInner() {
  const searchParams = useSearchParams();
  const initialOrderId = searchParams.get('dispatchOrderId') || '';

  const [readyOrders, setReadyOrders] = useState<Order[]>([]);
  const [dispatchedOrders, setDispatchedOrders] = useState<Order[]>([]);
  const [orderId, setOrderId] = useState(initialOrderId);
  const [courierCompany, setCourierCompany] = useState<(typeof COURIER_COMPANIES)[number]>('ST Courier');
  const [customCourierName, setCustomCourierName] = useState('');
  const [awbNumber, setAwbNumber] = useState('');
  const [dispatchDate, setDispatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [expectedDate, setExpectedDate] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [remarks, setRemarks] = useState('');
  const [receiptUploads, setReceiptUploads] = useState<UploadedImageInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    const [rtd, disp] = await Promise.all([
      client.listOrders({ status: 'READY_TO_DISPATCH', pageSize: 50 }),
      client.listOrders({ status: ['DISPATCHED', 'DELIVERY_VERIFICATION_PENDING', 'DELIVERED'], pageSize: 50 }),
    ]);
    setReadyOrders(rtd.items);
    if (!orderId && rtd.items[0]) setOrderId(rtd.items[0].id);

    const detailedDisp = (await Promise.all(disp.items.slice(0, 20).map((o) => client.getOrderDetail(o.id)))).filter(
      (o): o is Order => Boolean(o)
    );
    setDispatchedOrders(detailedDisp);
  }

  useEffect(() => {
    void load();
  }, []);

  async function onDispatch(e: React.FormEvent) {
    e.preventDefault();
    if (!orderId || busy) return;
    setBusy(true);
    setMsg(null);
    const res = await fetch(`/api/orders/${orderId}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'dispatch',
        courierCompany,
        customCourierName: courierCompany === 'Other' ? customCourierName : null,
        awbNumber,
        dispatchDate,
        expectedDeliveryDate: expectedDate || null,
        trackingUrl: trackingUrl || null,
        courierReceiptPath: receiptUploads[0]?.path || null,
        remarks,
        source: 'seller_web',
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) setMsg(json.error || 'Dispatch failed.');
    else {
      setMsg('Order dispatched and customer notified.');
      setAwbNumber('');
      setRemarks('');
      setTrackingUrl('');
      setReceiptUploads([]);
      void load();
    }
  }

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-white">Manual Courier Dispatch &amp; Shipments</h1>

      <form onSubmit={onDispatch} className="rounded-xl border border-ibz-border bg-ibz-card p-6 space-y-4">
        <h2 className="text-base font-bold text-ibz-gold">Dispatch Payment-Verified Order</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-xs text-ibz-muted">Ready Order</label>
            <select
              required
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
            >
              <option value="">Select Ready Order...</option>
              {readyOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.order_number} — {o.shipping_address_snapshot.recipient_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-ibz-muted">Courier Company</label>
            <select
              value={courierCompany}
              onChange={(e) => setCourierCompany(e.target.value as (typeof COURIER_COMPANIES)[number])}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
            >
              {COURIER_COMPANIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {courierCompany === 'Other' && (
            <div>
              <label className="block text-xs text-ibz-muted">Custom Courier Name</label>
              <input
                type="text"
                required
                value={customCourierName}
                onChange={(e) => setCustomCourierName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-ibz-muted">AWB / Tracking Number</label>
            <input
              type="text"
              required
              value={awbNumber}
              onChange={(e) => setAwbNumber(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs text-ibz-muted">Dispatch Date</label>
            <input
              type="date"
              required
              value={dispatchDate}
              onChange={(e) => setDispatchDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs text-ibz-muted">Expected Delivery Date (Optional)</label>
            <input
              type="date"
              value={expectedDate}
              onChange={(e) => setExpectedDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs text-ibz-muted">Official Tracking URL (Optional)</label>
            <input
              type="url"
              value={trackingUrl}
              onChange={(e) => setTrackingUrl(e.target.value)}
              placeholder="https://www.stcourier.com/track..."
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs text-ibz-muted">Remarks</label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <ImageCompressUpload bucket="courier-receipts" label="Courier Receipt Photograph (Optional)" maxFiles={1} onChange={setReceiptUploads} />

        {msg && <p className="text-xs text-ibz-gold">{msg}</p>}

        <button
          type="submit"
          disabled={busy || !orderId}
          className="rounded-lg bg-ibz-gold px-5 py-2.5 text-xs font-semibold text-black disabled:opacity-50"
        >
          {busy ? 'Confirming Dispatch...' : 'Confirm Dispatch'}
        </button>
      </form>

      <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
        <h2 className="text-base font-bold text-white">Dispatched Shipments</h2>
        <div className="mt-3 divide-y divide-ibz-border text-xs">
          {dispatchedOrders.map((o) => {
            const s = o.shipments?.[0];
            if (!s) return null;
            return (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <span className="font-bold text-ibz-gold">{o.order_number}</span> &bull;{' '}
                  <span className="text-white">{s.custom_courier_name || s.courier_company}</span> &bull; AWB:{' '}
                  <strong className="text-white">{s.awb_number}</strong>
                </div>
                <div className="text-ibz-muted">
                  Dispatched {s.dispatch_date} &bull; {o.status}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function ShipmentsPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-ibz-muted">Loading shipments...</div>}>
      <ShipmentsInner />
    </Suspense>
  );
}
