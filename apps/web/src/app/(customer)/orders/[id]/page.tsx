'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { OrderStatusBadge } from '@customer/components/OrderStatusBadge';
import { OrderTimeline } from '@customer/components/OrderTimeline';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function CustomerOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push(`/login?next=/orders/${id}`);
      return;
    }
    const detail = await new IndiabizzApiClient(supabase).getOrderDetail(id);
    setOrder(detail);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    return client.subscribeOrdersAndNotifications(`cust-order-${id}`, () => void load());
  }, [id]);

  async function cancelOrder() {
    if (!order || cancelling) return;
    const reason = window.prompt('Enter cancellation reason:');
    if (!reason?.trim()) return;
    setCancelling(true);
    setError(null);
    const res = await fetch(`/api/orders/${order.id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel', reason, source: 'customer_web' }),
    });
    const json = await res.json();
    setCancelling(false);
    if (!res.ok) setError(json.error || 'Unable to cancel order.');
    else void load();
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading order details...</div>;
  if (!order) return <div className="py-10 text-center text-sm text-red-400">Order not found.</div>;

  const addr = order.shipping_address_snapshot;
  const shipment = order.shipments?.[0];
  const canCancel = ['ORDER_PLACED', 'ORDER_ACCEPTED', 'AWAITING_PAYMENT'].includes(order.status);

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
            href={`/api/orders/${order.id}/invoice`}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-ibz-border px-3 py-1.5 text-xs font-medium text-white hover:border-ibz-gold"
          >
            View / Print Invoice
          </a>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <a href={'/support?order=' + order.id} className="rounded-lg border border-ibz-border px-3 py-2 text-sm text-ibz-muted hover:border-ibz-gold hover:text-white">Contact Support</a>
      </div>

      {/* Contextual Action Bar */}
      <div className="flex flex-wrap gap-3">
        {order.status === 'AWAITING_PAYMENT' && (
          <>
            <Link href={`/orders/${order.id}/pay`} className="rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black">
              View Payment Request &amp; Pay UPI
            </Link>
            <Link href={`/orders/${order.id}/payment-proof`} className="rounded-lg border border-ibz-gold px-4 py-2 text-sm font-semibold text-ibz-gold">
              Submit Payment Proof
            </Link>
          </>
        )}
        {order.status === 'PAYMENT_EXPIRED' && (
          <Link href={`/orders/${order.id}/payment-proof`} className="rounded-lg border border-ibz-warning px-4 py-2 text-sm font-semibold text-ibz-warning">
            Report Late Payment (Seller Investigation)
          </Link>
        )}
        {order.status === 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED' && (
          <Link href={`/orders/${order.id}/additional-payment-verification`} className="rounded-lg bg-ibz-warning px-4 py-2 text-sm font-semibold text-black">
            Submit Additional Payment Verification
          </Link>
        )}
        {shipment && (
          <Link href={`/orders/${order.id}/shipment`} className="rounded-lg border border-ibz-border px-4 py-2 text-sm font-semibold text-white hover:border-ibz-gold">
            View Shipment &amp; Tracking
          </Link>
        )}
        {order.status === 'DISPATCHED' && (
          <Link href={`/orders/${order.id}/confirm-delivery`} className="rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black">
            I Have Received My Order
          </Link>
        )}
        {order.status === 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED' && (
          <Link href={`/orders/${order.id}/additional-delivery-verification`} className="rounded-lg bg-ibz-warning px-4 py-2 text-sm font-semibold text-black">
            Submit Additional Delivery Photos
          </Link>
        )}
        {canCancel && (
          <button
            type="button"
            disabled={cancelling}
            onClick={() => void cancelOrder()}
            className="rounded-lg border border-ibz-error/60 px-4 py-2 text-sm font-semibold text-red-400 hover:bg-ibz-error/10"
          >
            {cancelling ? 'Cancelling...' : 'Cancel Order'}
          </button>
        )}
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Items */}
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
            <h2 className="text-base font-bold text-white">Ordered Items</h2>
            <div className="mt-3 divide-y divide-ibz-border">
              {(order.order_items ?? []).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                  <div className="flex items-center gap-3">
                    {item.image_url && (
                      <img src={item.image_url} alt={item.product_name} className="h-14 w-14 rounded-lg object-cover" />
                    )}
                    <div>
                      <p className="font-semibold text-white">{item.product_name}</p>
                      <p className="text-xs text-ibz-muted">
                        SKU: {item.sku} {item.colour ? `| ${item.colour}` : ''} {item.size ? `| ${item.size}` : ''}
                      </p>
                      <p className="text-xs text-ibz-muted">Qty: {item.quantity} x {formatINR(item.unit_price_paise)}</p>
                    </div>
                  </div>
                  <span className="font-semibold text-white">{formatINR(item.line_total_paise + item.line_tax_paise)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Visual Order Timeline */}
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
            <h2 className="mb-4 text-base font-bold text-white">Order Timeline</h2>
            <OrderTimeline
              currentStatus={order.status}
              history={(order.order_status_history ?? []).slice().sort((a, b) => a.created_at.localeCompare(b.created_at))}
            />
          </div>
        </div>

        <div className="space-y-4">
          {/* Totals */}
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-5">
            <h2 className="text-base font-bold text-white">Amount Breakdown</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-ibz-muted">Subtotal</dt><dd>{formatINR(order.subtotal_paise)}</dd></div>
              <div className="flex justify-between"><dt className="text-ibz-muted">Discount</dt><dd className="text-ibz-success">-{formatINR(order.discount_paise)}</dd></div>
              <div className="flex justify-between"><dt className="text-ibz-muted">Shipping</dt><dd>{formatINR(order.shipping_paise)}</dd></div>
              <div className="flex justify-between"><dt className="text-ibz-muted">Tax (GST)</dt><dd>{formatINR(order.tax_paise)}</dd></div>
              <div className="flex justify-between border-t border-ibz-border pt-2 font-bold text-white">
                <dt>Total Payable</dt>
                <dd className="text-ibz-gold">{formatINR(order.total_paise)}</dd>
              </div>
            </dl>
          </div>

          {/* Delivery Address */}
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-5 text-sm">
            <h2 className="text-base font-bold text-white">Delivery Address</h2>
            <p className="mt-2 font-medium text-white">{addr.recipient_name}</p>
            <p className="text-ibz-muted">{addr.door_number}, {addr.street}, {addr.area}</p>
            <p className="text-ibz-muted">{addr.city}, {addr.state} - {addr.pincode}</p>
            <p className="mt-1 text-xs text-ibz-muted">{addr.mobile_number} | {addr.email}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
