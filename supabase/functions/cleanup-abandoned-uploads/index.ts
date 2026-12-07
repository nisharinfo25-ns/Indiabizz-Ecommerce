import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

Deno.serve(async (req) => {
  const authHeader = req.headers.get('Authorization');
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } }
  );

  // Collect referenced private paths before cleaning unreferenced objects > 24h old
  const { data: paySubs } = await supabase.from('payment_submissions').select('screenshot_path');
  const { data: delImgs } = await supabase.from('delivery_confirmation_images').select('storage_path');
  const { data: shipRecs } = await supabase.from('shipments').select('courier_receipt_path');

  const referenced = new Set<string>([
    ...(paySubs ?? []).map((r) => r.screenshot_path).filter(Boolean),
    ...(delImgs ?? []).map((r) => r.storage_path).filter(Boolean),
    ...(shipRecs ?? []).map((r) => r.courier_receipt_path).filter(Boolean),
  ]);

  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  let removed = 0;

  for (const bucket of ['payment-proofs', 'delivery-proofs', 'courier-receipts']) {
    const { data: folders } = await supabase.storage.from(bucket).list('', { limit: 1000 });
    for (const entry of folders ?? []) {
      if (entry.id === null) {
        const { data: files } = await supabase.storage.from(bucket).list(entry.name, { limit: 1000 });
        for (const f of files ?? []) {
          const fullPath = `${entry.name}/${f.name}`;
          const created = f.created_at ? new Date(f.created_at).getTime() : Date.now();
          if (!referenced.has(fullPath) && created < cutoff) {
            await supabase.storage.from(bucket).remove([fullPath]);
            removed += 1;
          }
        }
      }
    }
  }

  return new Response(JSON.stringify({ removed }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
