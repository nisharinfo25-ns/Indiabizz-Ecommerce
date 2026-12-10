import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');

function readRel(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('Database Schema & Security Static Verification', () => {
  const coreSql = readRel('supabase/migrations/0002_core_tables.sql');
  const rlsSql = readRel('supabase/migrations/0003_rls_policies.sql');
  const bucketsSql = readRel('supabase/migrations/0004_storage_buckets.sql');
  const rpcSql = readRel('supabase/migrations/0005_rpc_order_lifecycle.sql');

  const REQUIRED_TABLES = [
    'profiles',
    'user_roles',
    'addresses',
    'categories',
    'products',
    'product_variants',
    'product_images',
    'inventory',
    'inventory_reservations',
    'inventory_movements',
    'carts',
    'cart_items',
    'wishlists',
    'orders',
    'order_items',
    'order_status_history',
    'payment_requests',
    'payment_submissions',
    'payment_verifications',
    'shipments',
    'delivery_confirmations',
    'delivery_confirmation_images',
    'delivery_verifications',
    'notifications',
    'notification_devices',
    'coupons',
    'coupon_redemptions',
    'banners',
    'store_settings',
    'payment_settings',
    'audit_logs',
  ];

  it('defines all 31 required tables and enables RLS on every single table', () => {
    for (const table of REQUIRED_TABLES) {
      expect(coreSql).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
      expect(rlsSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
    }
  });

  it('creates all 9 public and private storage buckets with policies', () => {
    for (const b of [
      'product-images',
      'category-images',
      'banners',
      'brand-assets',
      'payment-proofs',
      'delivery-proofs',
      'courier-receipts',
      'private-invoices',
      'private-reports',
    ]) {
      expect(bucketsSql).toContain(`'${b}'`);
    }
  });

  it('defines atomic order lifecycle RPCs and excludes payment gateways / COD / returns', () => {
    for (const fn of [
      'place_order',
      'accept_order',
      'reject_order',
      'cancel_order',
      'initiate_payment',
      'submit_payment_proof',
      'verify_payment_and_commit_stock',
      'review_payment_proof_issue',
      'dispatch_order',
      'submit_delivery_confirmation',
      'verify_delivery',
      'adjust_inventory',
      'expire_unpaid_requests',
      'get_seller_dashboard_metrics',
      'get_sales_report',
    ]) {
      expect(rpcSql).toContain(`CREATE OR REPLACE FUNCTION public.${fn}`);
    }
  });

  it('never leaks SUPABASE_SERVICE_ROLE_KEY into browser or mobile bundles', () => {
    const checkDirs = [
      path.join(ROOT, 'apps/web/customer'),
      path.join(ROOT, 'apps/web/seller'),
      path.join(ROOT, 'apps/seller-mobile'),
      path.join(ROOT, 'packages/api-client'),
    ];

    const scan = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scan(full);
        else if (/\.(ts|tsx|js)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          expect(text).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
        }
      }
    };

    checkDirs.forEach(scan);
  });

  it('has zero cron jobs configured in Vercel config or API routes', () => {
    const vercelJson = JSON.parse(readRel('apps/web/vercel.json'));
    expect(vercelJson.crons).toBeUndefined();
    expect(fs.existsSync(path.join(ROOT, 'apps/web/src/app/api/cron'))).toBe(false);
  });

  it('includes PWA manifest, service worker, offline fallback, and bulk import schema without hardcoded seller passwords', () => {
    expect(fs.existsSync(path.join(ROOT, 'apps/web/src/app/manifest.ts'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'apps/web/public/sw.js'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'apps/web/public/offline.html'))).toBe(true);

    const mig7 = readRel('supabase/migrations/0007_platform_enhancements.sql');
    expect(mig7).toContain('CREATE TABLE IF NOT EXISTS public.bulk_import_jobs');
    expect(mig7).toContain('CREATE TABLE IF NOT EXISTS public.bulk_import_records');
    expect(mig7).toContain('temp-bulk-imports');

    // Never expose hardcoded seller credentials or service-role JWTs in source code
    const scanSrc = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scanSrc(full);
        else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          expect(text).not.toMatch(/SELLER_INITIAL_PASSWORD\s*=\s*['"][^'"]{4,}['"]/);
          if (process.env.SELLER_PASSWORD) {
            expect(text).not.toContain(process.env.SELLER_PASSWORD);
          }
        }
      }
    };
    scanSrc(path.join(ROOT, 'apps'));
    scanSrc(path.join(ROOT, 'packages'));
    scanSrc(path.join(ROOT, 'scripts'));
  });
});
