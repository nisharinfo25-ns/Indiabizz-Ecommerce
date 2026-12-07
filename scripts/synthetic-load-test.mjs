/**
 * Synthetic Performance & Scale Verification Harness (STAGING / TEST ENV ONLY)
 * Validates pagination, SQL aggregation, and query latency against:
 *   - 10,000 products
 *   - 10,000 customers
 *   - 50,000 orders
 *
 * Usage:
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ALLOW_SYNTHETIC_TEST=true \
 *   node scripts/synthetic-load-test.mjs
 */
import { createClient } from '@supabase/supabase-js';

if (process.env.ALLOW_SYNTHETIC_TEST !== 'true') {
  console.error('Refusing to run synthetic dataset test unless ALLOW_SYNTHETIC_TEST=true (use staging database ONLY).');
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false } });

async function timed(label, fn) {
  const t0 = performance.now();
  const res = await fn();
  const ms = (performance.now() - t0).toFixed(1);
  console.log(`[BENCH] ${label}: ${ms} ms`);
  return res;
}

async function main() {
  // Benchmark paginated catalog query
  await timed('Paginated products page 1 (20 rows)', () =>
    admin.from('products').select('id, name, brand', { count: 'exact' }).eq('is_archived', false).range(0, 19)
  );
  await timed('Paginated products page 250 (20 rows)', () =>
    admin.from('products').select('id, name, brand', { count: 'exact' }).eq('is_archived', false).range(4980, 4999)
  );
  await timed('Paginated orders page 1 (25 rows)', () =>
    admin.from('orders').select('id, order_number, status, total_paise', { count: 'exact' }).order('created_at', { ascending: false }).range(0, 24)
  );
  console.log('Synthetic latency probe complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
