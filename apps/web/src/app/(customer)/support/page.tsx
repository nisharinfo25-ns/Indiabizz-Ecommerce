import { IndiabizzApiClient } from '@indiabizz/api-client';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import type { StoreSettings } from '@indiabizz/shared-types';

export const dynamic = 'force-dynamic';

export default async function SupportPage() {
  let store: StoreSettings | null = null;
  if (isServerSupabaseConfigured()) {
    try {
      store = await new IndiabizzApiClient(await getServerSupabaseClient()).getStoreSettings();
    } catch {
      store = null;
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-white">Contact &amp; Customer Support</h1>
      <div className="space-y-4 rounded-xl border border-ibz-border bg-ibz-card p-6 text-sm text-ibz-muted">
        <p className="text-base font-semibold text-white">{store?.business_name || 'INDIABIZZ'}</p>
        <p>{store?.support_info || 'For assistance with defective, incorrect, undelivered items, or legitimate refund queries, please contact us using your Order ID.'}</p>
        {store?.business_address && <p><strong className="text-white">Address:</strong> {store.business_address}</p>}
        {store?.contact_phone && <p><strong className="text-white">Phone:</strong> {store.contact_phone}</p>}
        {store?.support_email && <p><strong className="text-white">Email:</strong> {store.support_email}</p>}
        {store?.gstin && <p><strong className="text-white">GSTIN:</strong> {store.gstin}</p>}
      </div>
    </div>
  );
}
