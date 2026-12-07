'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import type { Order } from '@indiabizz/shared-types';
import { CheckCircle2, Maximize2, X } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerDeliveryVerificationPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  const [reasonMap, setReasonMap] = useState<Record<string, string>>({});
  const [manualSource, setManualSource] = useState<Record<string, string>>({});
  const [manualDate, setManualDate] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    const { items } = await client.listOrders({
      status: [
        'DELIVERY_VERIFICATION_PENDING',
        'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED',
        'DISPATCHED',
        'DELIVERY_INVESTIGATION',
      ],
      pageSize: 50,
    });
    const detailed = (await Promise.all(items.map((o) => client.getOrderDetail(o.id)))).filter(
      (o): o is Order => Boolean(o)
    );

    const urls: Record<string, string> = {};
    for (const o of detailed) {
      for (const c of o.delivery_confirmations ?? []) {
        for (const img of c.delivery_confirmation_images ?? []) {
          const u = await client.createSignedUrl('delivery-proofs', img.storage_path, 300);
          if (u) urls[img.id] = u;
        }
      }
    }

    setOrders(detailed);
    setSignedUrls(urls);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    return client.subscribeOrdersAndNotifications('seller-delivery-verify', () => void load());
  }, []);

  async function submitDecision(
    order: Order,
    decision: 'VERIFIED' | 'NEED_MORE_VERIFICATION' | 'MANUAL_DELIVERED',
    confId?: string
  ) {
    setBusyId(order.id);
    setFeedback(null);
    const res = await fetch(`/api/orders/${order.id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify_delivery',
        decision,
        deliveryConfirmationId: confId ?? null,
        verificationSource:
          decision === 'MANUAL_DELIVERED'
            ? manualSource[order.id] || 'Official Courier Tracking / POD'
            : 'CUSTOMER_CONFIRMATION',
        confirmedDeliveryDate:
          manualDate[order.id] || new Date().toISOString().slice(0, 10),
        reasonOrRemarks: reasonMap[order.id] || (decision === 'VERIFIED' ? 'Customer delivery photos verified.' : ''),
        source: 'seller_web',
      }),
    });
    const json = await res.json();
    setBusyId(null);
    if (!res.ok) setFeedback(json.error || 'Delivery verification update failed.');
    else {
      setFeedback(`Updated delivery status for ${order.order_number}.`);
      void load();
    }
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading delivery verification queue...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Delivery Verification</h1>
        <p className="text-xs text-ibz-muted">
          Approve customer received-product photographs or perform documented manual delivery confirmation.
        </p>
      </div>

      {feedback && <div className="rounded-lg border border-ibz-gold/50 bg-ibz-gold/10 p-3 text-xs text-ibz-gold">{feedback}</div>}

      {orders.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center text-sm text-ibz-muted">
          No dispatched or pending delivery verifications.
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map((order) => {
            const confs = (order.delivery_confirmations ?? []).slice().sort((a, b) => b.submission_sequence - a.submission_sequence);
            const latestConf = confs[0];
            const shipment = order.shipments?.[0];

            return (
              <div key={order.id} className="rounded-2xl border border-ibz-border bg-ibz-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ibz-border pb-3">
                  <div>
                    <h2 className="text-lg font-bold text-ibz-gold">{order.order_number}</h2>
                    <p className="text-xs text-ibz-muted">
                      {order.shipping_address_snapshot.recipient_name} &bull;{' '}
                      {shipment ? `${shipment.custom_courier_name || shipment.courier_company} (AWB: ${shipment.awb_number})` : 'No AWB'}
                    </p>
                  </div>
                  <span className="rounded-full border border-ibz-gold/40 px-2.5 py-0.5 text-xs text-ibz-gold">
                    {order.status}
                  </span>
                </div>

                {latestConf ? (
                  <div className="space-y-3">
                    <div className="text-xs text-ibz-muted">
                      Customer Reported Received Date: <strong className="text-white">{latestConf.received_date}</strong>
                      {latestConf.remarks && <p className="mt-1">Remarks: {latestConf.remarks}</p>}
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                      {(latestConf.delivery_confirmation_images ?? []).map((img) => {
                        const url = signedUrls[img.id];
                        return url ? (
                          <div key={img.id} className="relative overflow-hidden rounded-lg border border-ibz-border bg-black">
                            <img src={url} alt="Received product" className="h-32 w-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setZoomUrl(url)}
                              className="absolute right-1.5 top-1.5 rounded bg-black/80 p-1 text-ibz-gold"
                              aria-label="Zoom delivery photo"
                            >
                              <Maximize2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : null;
                      })}
                    </div>

                    {order.status === 'DELIVERY_VERIFICATION_PENDING' && (
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void submitDecision(order, 'VERIFIED', latestConf.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-ibz-success px-4 py-2 text-xs font-semibold text-black"
                        >
                          <CheckCircle2 className="h-4 w-4" /> Verify &amp; Mark as Delivered
                        </button>
                        <input
                          type="text"
                          placeholder="Reason if more photos needed..."
                          value={reasonMap[order.id] || ''}
                          onChange={(e) => setReasonMap((m) => ({ ...m, [order.id]: e.target.value }))}
                          className="min-w-[220px] flex-1 rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
                        />
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => void submitDecision(order, 'NEED_MORE_VERIFICATION', latestConf.id)}
                          className="rounded-lg bg-ibz-warning px-3 py-2 text-xs font-semibold text-black"
                        >
                          Need More Verification
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-ibz-muted">Customer has not uploaded received-product photos yet.</p>
                )}

                {/* Seller-only Manual Delivery Confirmation Backup */}
                <details className="rounded-lg border border-ibz-border bg-ibz-secondary p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-ibz-gold">
                    Manual Delivery Confirmation (Seller Backup Only)
                  </summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      placeholder="Source (e.g. Official Courier POD)"
                      value={manualSource[order.id] || ''}
                      onChange={(e) => setManualSource((m) => ({ ...m, [order.id]: e.target.value }))}
                      className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="date"
                      value={manualDate[order.id] || new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setManualDate((m) => ({ ...m, [order.id]: e.target.value }))}
                      className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      placeholder="Mandatory verification remarks..."
                      value={reasonMap[order.id] || ''}
                      onChange={(e) => setReasonMap((m) => ({ ...m, [order.id]: e.target.value }))}
                      className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() => void submitDecision(order, 'MANUAL_DELIVERED')}
                    className="mt-3 rounded-lg border border-ibz-gold px-4 py-1.5 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black"
                  >
                    Confirm Manual Delivery
                  </button>
                </details>
              </div>
            );
          })}
        </div>
      )}

      {zoomUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <button
            type="button"
            onClick={() => setZoomUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-ibz-card p-2 text-white"
            aria-label="Close zoom"
          >
            <X className="h-5 w-5" />
          </button>
          <img src={zoomUrl} alt="Delivery proof fullscreen" className="max-h-[90vh] max-w-[95vw] object-contain" />
        </div>
      )}
    </div>
  );
}
