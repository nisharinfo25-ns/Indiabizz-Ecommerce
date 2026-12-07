import { IndiabizzApiClient } from '@indiabizz/api-client';
import { CustomerShell } from '@customer/components/CustomerShell';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function CustomerLayout({ children }: { children: React.ReactNode }) {
  let storeInfo = null;
  if (isServerSupabaseConfigured()) {
    try {
      const supabase = await getServerSupabaseClient();
      const client = new IndiabizzApiClient(supabase);
      storeInfo = await client.getStoreSettings();
    } catch {
      storeInfo = null;
    }
  }
  return <CustomerShell storeInfo={storeInfo}>{children}</CustomerShell>;
}
