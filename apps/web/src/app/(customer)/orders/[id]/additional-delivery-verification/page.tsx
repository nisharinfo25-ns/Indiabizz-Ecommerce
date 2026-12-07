'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import type { Order } from '@indiabizz/shared-types';
import { DeliveryConfirmationForm } from '@customer/components/DeliveryConfirmationForm';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function AdditionalDeliveryVerificationPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push(`/login?next=/orders/${id}/additional-delivery-verification`);
        return;
      }
      const detail = await new IndiabizzApiClient(supabase).getOrderDetail(id);
      setOrder(detail);
      setLoading(false);
    }
    void load();
  }, [id, router]);

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading...</div>;
  if (!order) return <div className="py-10 text-center text-sm text-red-400">Order not found.</div>;

  const latestReq = (order.delivery_verifications ?? [])
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {latestReq?.reason_or_remarks && (
        <div className="rounded-xl border border-ibz-warning/50 bg-ibz-warning/10 p-4 text-sm text-amber-200">
          <p className="font-semibold">Seller Delivery Verification Request</p>
          <p className="mt-1">{latestReq.reason_or_remarks}</p>
        </div>
      )}
      <DeliveryConfirmationForm order={order} isAdditional />
    </div>
  );
}
