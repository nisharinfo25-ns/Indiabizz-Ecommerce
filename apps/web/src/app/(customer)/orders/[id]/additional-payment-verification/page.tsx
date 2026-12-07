'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { PaymentProofForm } from '@customer/components/PaymentProofForm';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function AdditionalPaymentVerificationPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push(`/login?next=/orders/${id}/additional-payment-verification`);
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

  const latestIssue = (order.payment_verifications ?? [])
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {latestIssue && (
        <div className="rounded-xl border border-ibz-warning/50 bg-ibz-warning/10 p-4 text-sm">
          <p className="font-semibold text-amber-200">Seller Verification Request</p>
          <p className="mt-1 text-amber-100">{latestIssue.reason}</p>
        </div>
      )}

      {(order.payment_submissions ?? []).length > 0 && (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-5 space-y-2">
          <h2 className="text-sm font-bold text-white">Previous Submissions (Preserved)</h2>
          {(order.payment_submissions ?? []).map((s) => (
            <div key={s.id} className="flex flex-wrap justify-between gap-2 border-t border-ibz-border pt-2 text-xs text-ibz-muted">
              <span>#{s.submission_sequence} — UTR: <strong className="text-white">{s.utr_number}</strong> ({formatINR(s.paid_amount_paise)})</span>
              <span>{s.review_status} | {formatISTDateTime(s.created_at)}</span>
            </div>
          ))}
        </div>
      )}

      <PaymentProofForm order={order} isAdditional />
    </div>
  );
}
