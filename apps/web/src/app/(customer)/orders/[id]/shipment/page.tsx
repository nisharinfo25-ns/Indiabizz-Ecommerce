'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import type { Order } from '@indiabizz/shared-types';
import { ExternalLink, Truck } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function CustomerShipmentDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push(`/login?next=/orders/${id}/shipment`);
        return;
      }
      const detail = await new IndiabizzApiClient(supabase).getOrderDetail(id);
      setOrder(detail);
      setLoading(false);
    }
    void load();
  }, [id, router]);

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading shipment details...</div>;
  if (!order) return <div className="py-10 text-center text-sm text-red-400">Order not found.</div>;

  const shipment = order.shipments?.[0];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Shipment Details</h1>
        <Link href={`/orders/${order.id}`} className="text-xs text-ibz-gold hover:underline">
          Back to Order
        </Link>
      </div>

      {!shipment ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-6 text-sm text-ibz-muted">
          Courier dispatch details are not available yet.
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-ibz-border bg-ibz-card p-6">
          <div className="flex items-center gap-3">
            <Truck className="h-6 w-6 text-ibz-gold" />
            <div>
              <p className="text-base font-bold text-white">
                {shipment.custom_courier_name || shipment.courier_company}
              </p>
              <p className="text-xs text-ibz-muted">Order {order.order_number}</p>
            </div>
          </div>

          <dl className="grid gap-3 border-t border-ibz-border pt-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-ibz-muted">AWB / Tracking Number</dt>
              <dd className="font-semibold text-ibz-gold">{shipment.awb_number}</dd>
            </div>
            <div>
              <dt className="text-xs text-ibz-muted">Dispatch Date</dt>
              <dd className="text-white">{shipment.dispatch_date}</dd>
            </div>
            {shipment.expected_delivery_date && (
              <div>
                <dt className="text-xs text-ibz-muted">Expected Delivery Date (Estimate)</dt>
                <dd className="text-white">{shipment.expected_delivery_date}</dd>
              </div>
            )}
            {shipment.remarks && (
              <div className="sm:col-span-2">
                <dt className="text-xs text-ibz-muted">Seller Dispatch Remarks</dt>
                <dd className="text-white">{shipment.remarks}</dd>
              </div>
            )}
          </dl>

          <div className="flex flex-wrap gap-3 pt-2">
            {shipment.tracking_url && (
              <a
                href={shipment.tracking_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-ibz-gold px-4 py-2 text-sm font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black"
              >
                Official Courier Tracking Link <ExternalLink className="h-4 w-4" />
              </a>
            )}
            {order.status === 'DISPATCHED' && (
              <Link
                href={`/orders/${order.id}/confirm-delivery`}
                className="rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black"
              >
                I Have Received My Order
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
