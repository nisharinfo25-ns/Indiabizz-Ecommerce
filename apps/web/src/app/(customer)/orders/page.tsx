'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { OrderStatusBadge } from '@customer/components/OrderStatusBadge';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function MyOrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login?next=/orders');
      return;
    }
    const client = new IndiabizzApiClient(supabase);
    const res = await client.listOrders({ page: 1, pageSize: 50 });
    setOrders(res.items);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    return client.subscribeOrdersAndNotifications('customer-orders', () => void load());
  }, []);

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading your orders...</div>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">My Orders</h1>

      {orders.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center">
          <p className="text-sm text-ibz-muted">You have not placed any orders yet.</p>
          <Link href="/products" className="mt-4 inline-block rounded-lg bg-ibz-gold px-5 py-2 text-sm font-semibold text-black">
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div key={order.id} className="rounded-xl border border-ibz-border bg-ibz-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ibz-border pb-3">
                <div>
                  <Link href={`/orders/${order.id}`} className="text-base font-bold text-ibz-gold hover:underline">
                    {order.order_number}
                  </Link>
                  <p className="text-xs text-ibz-muted">Placed on {formatISTDateTime(order.created_at)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <OrderStatusBadge status={order.status} />
                  <span className="text-base font-bold text-white">{formatINR(order.total_paise)}</span>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ibz-muted">
                <span>{(order.order_items ?? []).length} item(s)</span>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/orders/${order.id}`} className="rounded-lg border border-ibz-border px-3 py-1.5 font-medium text-white hover:border-ibz-gold">
                    View Details
                  </Link>
                  {order.status === 'AWAITING_PAYMENT' && (
                    <Link href={`/orders/${order.id}/pay`} className="rounded-lg bg-ibz-gold px-3 py-1.5 font-semibold text-black">
                      Pay via UPI
                    </Link>
                  )}
                  {order.status === 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED' && (
                    <Link href={`/orders/${order.id}/additional-payment-verification`} className="rounded-lg bg-ibz-warning px-3 py-1.5 font-semibold text-black">
                      Submit Additional Proof
                    </Link>
                  )}
                  {order.status === 'DISPATCHED' && (
                    <Link href={`/orders/${order.id}/confirm-delivery`} className="rounded-lg bg-ibz-gold px-3 py-1.5 font-semibold text-black">
                      I Have Received My Order
                    </Link>
                  )}
                  {order.status === 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED' && (
                    <Link href={`/orders/${order.id}/additional-delivery-verification`} className="rounded-lg bg-ibz-warning px-3 py-1.5 font-semibold text-black">
                      Upload More Delivery Photos
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
