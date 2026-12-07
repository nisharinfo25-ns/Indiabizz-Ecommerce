'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import type { Order } from '@indiabizz/shared-types';
import { DeliveryConfirmationForm } from '@customer/components/DeliveryConfirmationForm';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function ConfirmDeliveryPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push(`/login?next=/orders/${id}/confirm-delivery`);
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

  return (
    <div className="mx-auto max-w-2xl">
      <DeliveryConfirmationForm order={order} />
    </div>
  );
}
