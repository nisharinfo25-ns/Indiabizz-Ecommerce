import Link from 'next/link';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR } from '@indiabizz/business-logic';
import { CheckCircle2 } from 'lucide-react';
import { getServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function OrderSuccessPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await getServerSupabaseClient();
  const order = await new IndiabizzApiClient(supabase).getOrderDetail(id);

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-ibz-border bg-ibz-card p-8 text-center">
      <CheckCircle2 className="mx-auto h-12 w-12 text-ibz-success" />
      <h1 className="mt-4 text-2xl font-bold text-white">Order Placed Successfully!</h1>
      {order ? (
        <>
          <p className="mt-2 text-sm text-ibz-muted">
            Order Number: <strong className="text-ibz-gold">{order.order_number}</strong>
          </p>
          <p className="mt-1 text-sm text-ibz-muted">
            Total Amount: <strong className="text-white">{formatINR(order.total_paise)}</strong>
          </p>
          <p className="mt-4 rounded-lg border border-ibz-gold/40 bg-ibz-gold/10 p-3 text-xs text-ibz-gold-light">
            Your order has been placed successfully. Please wait for seller confirmation and payment instructions.
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-ibz-muted">Your order has been submitted.</p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href={`/orders/${id}`} className="rounded-lg bg-ibz-gold px-5 py-2.5 text-sm font-semibold text-black">
          View Order Details
        </Link>
        <Link href="/products" className="rounded-lg border border-ibz-border px-5 py-2.5 text-sm font-semibold text-white">
          Continue Shopping
        </Link>
      </div>
    </div>
  );
}
