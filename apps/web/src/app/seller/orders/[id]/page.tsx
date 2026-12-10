'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { OrderStatusBadge } from '@customer/components/OrderStatusBadge';
import { OrderTimeline } from '@customer/components/OrderTimeline';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [validityHours, setValidityHours] = useState('24');
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    const detail = await new IndiabizzApiClient(getBrowserSupabaseClient()).getOrderDetail(id);
    setOrder(detail);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    return client.subscribeOrdersAndNotifications(`seller-order-${id}`, () => void load());
  }, [id]);

  async function runAction(payload: Record<string, unknown>, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/orders/${id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, source: 'seller_web' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Action failed.');
      setMsg({ type: 'ok', text: okText });
      await load();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Action failed.' });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading order...</div>;
  if (!order) return <div className="py-10 text-center text-sm text-red-400">Order not found.</div>;

  const addr = order.shipping_address_snapshot;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Order {order.order_number}</h1>
          <p className="text-xs text-ibz-muted">Placed {formatISTDateTime(order.created_at)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <OrderStatusBadge status={order.status} />
          <a
            href={`/api/orders/${order.id}/invoice?format=packing`}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-ibz-border px-3 py-1.5 text-xs font-semibold text-white hover:border-ibz-gold"
          >
            Packing Slip
          </a>
          <a
            href={`/api/orders/${order.id}/invoice?format=label`}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-ibz-border px-3 py-1.5 text-xs font-semibold text-white hover:border-ibz-gold"
          >
            Shipping Label
          </a>
          <a
            href={`/api/orders/${order.id}/invoice`}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-ibz-border px-3 py-1.5 text-xs font-semibold text-white hover:border-ibz-gold"
          >
            A4 Invoice
          </a>
          {addr.mobile_number && (
            <a
              href={`https://wa.me/91${addr.mobile_number.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                `Hello ${addr.recipient_name}, update from INDIABIZZ for Order ${order.order_number}: current status is ${order.status}. Total: ${formatINR(order.total_paise)}.`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-ibz-success/60 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-ibz-success/10"
            >
              WhatsApp Share
            </a>
          )}
        </div>
      </div>

      {msg && (
        <div className={`rounded-lg border p-3 text-xs ${msg.type === 'ok' ? 'border-ibz-success/50 bg-ibz-success/10 text-emerald-300' : 'border-ibz-error/50 bg-ibz-error/10 text-red-300'}`}>
          {msg.text}
        </div>
      )}

      {/* Seller Lifecycle Controls */}
      <div className="rounded-xl border border-ibz-gold/40 bg-ibz-card p-5 space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-ibz-gold">Seller Actions</h2>

        {order.status === 'ORDER_PLACED' && (
          <div className="flex flex-wrap items-end gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'accept' }, 'Order accepted & stock reserved.')}
              className="rounded-lg bg-ibz-success px-4 py-2 text-xs font-semibold text-black disabled:opacity-50"
            >
              Accept Order &amp; Reserve Stock
            </button>
            <div className="flex flex-1 min-w-[260px] gap-2">
              <input
                type="text"
                placeholder="Rejection reason (required)"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="flex-1 rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={busy || !rejectReason.trim()}
                onClick={() => void runAction({ action: 'reject', reason: rejectReason }, 'Order rejected.')}
                className="rounded-lg bg-ibz-error px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                Reject Order
              </button>
            </div>
          </div>
        )}

        {order.status === 'ORDER_ACCEPTED' && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs text-ibz-muted">
              Validity (Hours):
              <input
                type="number"
                min={1}
                max={168}
                value={validityHours}
                onChange={(e) => setValidityHours(e.target.value)}
                className="ml-2 w-20 rounded border border-ibz-border bg-ibz-secondary px-2 py-1 text-white"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(
                  { action: 'initiate_payment', validityHours: Number(validityHours) || 24 },
                  'UPI Payment request initiated and customer notified.'
                )
              }
              className="rounded-lg bg-ibz-gold px-4 py-2 text-xs font-semibold text-black disabled:opacity-50"
            >
              Initiate Payment (UPI)
            </button>
          </div>
        )}

        {(order.status === 'PAYMENT_UNDER_VERIFICATION' ||
          order.status === 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED') && (
          <Link
            href="/seller/payment-verification"
            className="inline-block rounded-lg bg-ibz-gold px-4 py-2 text-xs font-semibold text-black"
          >
            Go to Payment Verification Queue &rarr;
          </Link>
        )}

        {order.status === 'READY_TO_DISPATCH' && (
          <Link
            href={`/seller/shipments?dispatchOrderId=${order.id}`}
            className="inline-block rounded-lg bg-ibz-gold px-4 py-2 text-xs font-semibold text-black"
          >
            Enter Courier &amp; Dispatch Order &rarr;
          </Link>
        )}

        {(order.status === 'DISPATCHED' ||
          order.status === 'DELIVERY_VERIFICATION_PENDING' ||
          order.status === 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED') && (
          <Link
            href="/seller/delivery-verification"
            className="inline-block rounded-lg bg-ibz-gold px-4 py-2 text-xs font-semibold text-black"
          >
            Go to Delivery Verification &rarr;
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
            <h2 className="text-base font-bold text-white">Order Items</h2>
            <div className="mt-3 divide-y divide-ibz-border text-sm">
              {(order.order_items ?? []).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold text-white">{item.product_name}</p>
                    <p className="text-xs text-ibz-muted">
                      SKU: {item.sku} | Qty: {item.quantity} | Unit: {formatINR(item.unit_price_paise)}
                    </p>
                  </div>
                  <span className="font-semibold text-white">
                    {formatINR(item.line_total_paise + item.line_tax_paise)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
            <h2 className="mb-3 text-base font-bold text-white">Status History</h2>
            <OrderTimeline
              currentStatus={order.status}
              history={(order.order_status_history ?? []).slice().sort((a, b) => a.created_at.localeCompare(b.created_at))}
            />
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-5 text-sm">
            <h2 className="text-base font-bold text-white">Customer &amp; Shipping</h2>
            <p className="mt-2 font-medium text-white">{addr.recipient_name}</p>
            <p className="text-ibz-muted">{addr.mobile_number} | {addr.email}</p>
            <p className="mt-2 text-xs text-ibz-muted">
              {addr.door_number}, {addr.street}, {addr.area}, {addr.city}, {addr.state} - {addr.pincode}
            </p>
          </div>
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-5 text-sm">
            <h2 className="text-base font-bold text-white">Financial Summary</h2>
            <dl className="mt-2 space-y-1 text-xs">
              <div className="flex justify-between"><dt className="text-ibz-muted">Subtotal</dt><dd>{formatINR(order.subtotal_paise)}</dd></div>
              <div className="flex justify-between"><dt className="text-ibz-muted">Discount</dt><dd>-{formatINR(order.discount_paise)}</dd></div>
              <div className="flex justify-between"><dt className="text-ibz-muted">Shipping</dt><dd>{formatINR(order.shipping_paise)}</dd></div>
              <div className="flex justify-between"><dt className="text-ibz-muted">GST</dt><dd>{formatINR(order.tax_paise)}</dd></div>
              <div className="flex justify-between border-t border-ibz-border pt-2 font-bold text-ibz-gold">
                <dt>Total</dt><dd>{formatINR(order.total_paise)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
