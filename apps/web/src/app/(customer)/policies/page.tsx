import { IndiabizzApiClient } from '@indiabizz/api-client';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import type { StoreSettings } from '@indiabizz/shared-types';

export const dynamic = 'force-dynamic';

export default async function PoliciesPage() {
  let store: StoreSettings | null = null;
  if (isServerSupabaseConfigured()) {
    try {
      store = await new IndiabizzApiClient(await getServerSupabaseClient()).getStoreSettings();
    } catch {
      store = null;
    }
  }

  const sections = [
    { title: 'Privacy Policy', body: store?.privacy_policy || 'Customer data is strictly protected and used only for order fulfillment and verification.' },
    { title: 'Terms and Conditions', body: store?.terms_and_conditions || 'Orders are accepted subject to inventory verification and manual UPI payment confirmation.' },
    { title: 'Shipping Policy', body: store?.shipping_policy || 'Orders are dispatched via verified couriers after payment verification.' },
    { title: 'Cancellation & Refund Policy', body: store?.cancellation_refund_policy || 'Customers may cancel unverified orders before dispatch. Defective, incorrect, or undelivered product issues are resolved directly via Customer Support without waiving statutory customer rights.' },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold text-white">Business Policies</h1>
      <div className="space-y-4">
        {sections.map((s) => (
          <section key={s.title} className="rounded-xl border border-ibz-border bg-ibz-card p-6">
            <h2 className="text-lg font-bold text-ibz-gold">{s.title}</h2>
            <p className="mt-2 whitespace-pre-line text-sm text-ibz-muted">{s.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
}
