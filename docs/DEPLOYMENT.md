# INDIABIZZ Standard Vercel Deployment Guide

## 1. Dedicated Supabase Setup

1. Open your Supabase project (`https://ablmoyguqbkgnteogeez.supabase.co`) &rarr; **SQL Editor**.
2. Paste and execute the entire contents of `supabase/ALL_MIGRATIONS_COMBINED.sql` (or run `supabase/migrations/0001` through `0006` in order).
3. Configure **Supabase Auth URLs** (Authentication &rarr; URL Configuration):
   - **Site URL**: `https://<your-vercel-app>.vercel.app`
   - **Redirect URLs**:
     - `https://<your-vercel-app>.vercel.app/login`
     - `https://<your-vercel-app>.vercel.app/reset-password`
     - `https://<your-vercel-app>.vercel.app/seller/login`
4. Provision the initial **Seller Admin** account securely using `scripts/provision-seller.mjs`:
   ```bash
   INITIAL_SELLER_EMAIL=seller@yourdomain.com \
   INITIAL_SELLER_PASSWORD="StrongPassword123!" \
   NEXT_PUBLIC_SUPABASE_URL=https://ablmoyguqbkgnteogeez.supabase.co \
   SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key> \
   node scripts/provision-seller.mjs
   ```

---

## 2. Standard Vercel Deployment (Default Vercel Production URL, Zero Cron Jobs)

No custom domain, DNS records, or external cron services are required.

1. Push the repository to GitHub (`https://github.com/nisharinfo25-ns/Indiabizz-Ecommerce.git`).
2. In **Vercel Dashboard** &rarr; **Add New Project** &rarr; import `nisharinfo25-ns/Indiabizz-Ecommerce`:
   - Set **Root Directory** to `apps/web`.
   - Framework Preset: `Next.js` (auto-detected from `apps/web/vercel.json`).
   - Build Command: `cd ../.. && npm run build:web` (already configured in `apps/web/vercel.json`).
3. Add Environment Variables in **Vercel Project Settings &rarr; Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL=https://ablmoyguqbkgnteogeez.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-key>`
   - `SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>` (Server-only!)
   - `APP_SURFACE=all`
4. Click **Deploy**. Vercel issues your production URL (e.g. `https://indiabizz-ecommerce.vercel.app`):
   - **Customer Website**: `https://indiabizz-ecommerce.vercel.app/`
   - **Seller Admin Portal**: `https://indiabizz-ecommerce.vercel.app/seller/login` (and `/seller/dashboard`)
   - Customer pages never display links or navigation to `/seller/*`; seller access is enforced via Supabase Auth + `user_roles` (`seller_admin`) + PostgreSQL RLS + TOTP MFA.

---

## 3. Event-Driven Architecture (No Cron Jobs)

All order placement, stock reservation, UPI payment initiation, proof upload, payment verification & stock commit, manual courier dispatch, delivery confirmation, overdue unpaid payment expiry (`/api/seller/expire-overdue`), and reporting execute strictly through event-driven Next.js API routes and atomic Supabase PostgreSQL RPCs.

---

## 4. Database Backup, Recovery & Android APK/AAB

- Enable Supabase Daily Backups / PITR for commercial production, or run `pg_dump "$SUPABASE_DB_URL" --schema=public -Fc -f indiabizz_backup.dump`.
- For `apps/seller-mobile`, set `EXPO_PUBLIC_API_BASE_URL` to your deployed Vercel production URL (`https://<your-vercel-app>.vercel.app`) before generating release builds.
