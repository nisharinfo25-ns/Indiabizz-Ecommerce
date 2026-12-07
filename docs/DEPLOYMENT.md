# INDIABIZZ Production Deployment Guide

## 1. Dedicated Supabase Setup

1. Create a **new independent Supabase project** (never connect to existing Indiabizz AWB/Accounts/Inventory/QR Warehouse databases).
2. Run SQL migrations in exact numeric order via Supabase Dashboard SQL Editor or `supabase db push`:
   - `supabase/migrations/0001_extensions_and_types.sql`
   - `supabase/migrations/0002_core_tables.sql`
   - `supabase/migrations/0003_rls_policies.sql`
   - `supabase/migrations/0004_storage_buckets.sql`
   - `supabase/migrations/0005_rpc_order_lifecycle.sql`
   - `supabase/migrations/0006_realtime_and_triggers.sql`
3. Deploy Edge Functions (`supabase/functions/expire-payments`, `supabase/functions/cleanup-abandoned-uploads`) and schedule `expire-payments` hourly using `CRON_SECRET` (or use Vercel Cron `/api/cron/expire-payments`).
4. Configure **Supabase Auth URLs**:
   - Site URL: `https://indiabizz.in`
   - Additional Redirect URLs:
     - `https://indiabizz.in/login`
     - `https://indiabizz.in/reset-password`
     - `https://seller.indiabizz.in/login`
5. Provision initial seller account securely via `scripts/provision-seller.mjs`, then sign in to `https://seller.indiabizz.in` and enroll TOTP MFA immediately in **Settings**.

---

## 2. Vercel Web Deployment (Single Deployment + Custom Domains)

1. Import the GitHub repository into Vercel with **Root Directory** set to `apps/web` (or configure `vercel.json` at `apps/web/vercel.json`).
2. Add Environment Variables in Vercel (Production):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (Server-only secret!)
   - `NEXT_PUBLIC_CUSTOMER_DOMAIN=indiabizz.in`
   - `NEXT_PUBLIC_SELLER_DOMAIN=seller.indiabizz.in`
   - `NEXT_PUBLIC_CUSTOMER_URL=https://indiabizz.in`
   - `NEXT_PUBLIC_SELLER_URL=https://seller.indiabizz.in`
   - `APP_SURFACE=all`
   - `CRON_SECRET=<strong-32-byte-secret>`
3. Attach Custom Domains in Vercel Project Settings &rarr; Domains:
   - `indiabizz.in` (and `www.indiabizz.in` redirecting to `indiabizz.in`)
   - `seller.indiabizz.in`
4. **DNS Configuration** at your domain registrar:
   - `A` record `@` &rarr; `76.76.21.21` (Vercel)
   - `CNAME` record `seller` &rarr; `cname.vercel-dns.com`
   - `CNAME` record `www` &rarr; `cname.vercel-dns.com`
   Vercel automatically provisions Let's Encrypt TLS/SSL certificates once DNS propagates.
5. `apps/web/src/middleware.ts` automatically routes `seller.indiabizz.in` requests to `/seller/*` and blocks `/seller/*` paths on `indiabizz.in`.

---

## 3. Android APK & AAB Release Build (`INDIABIZZ Seller`)

**Package ID**: `com.codeandconstruct.indiabizz.seller` (configurable via `EXPO_PUBLIC_ANDROID_PACKAGE`)

### Prerequisites
- JDK 17 or JDK 21 (React Native / Gradle 8 compatible)
- Android SDK (`platforms;android-35` / `android-36`, `build-tools;35.0.0`, `platform-tools`)
- Production `apps/seller-mobile/.env` pointing to deployed `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_API_BASE_URL=https://seller.indiabizz.in` (never localhost!)

### Step A: Generate Release Keystore (Keep Secure & Offline — NEVER Commit)
```bash
keytool -genkeypair -v -storetype PKCS12 -keystore indiabizz-seller-upload.keystore -alias indiabizz-seller-key -keyalg RSA -keysize 2048 -validity 10000
```

### Step B: Prebuild Native Android Project & Build Signed APK + AAB Locally
```bash
cd apps/seller-mobile
npx expo prebuild --platform android --clean
cd android
# Configure signing env vars or gradle.properties locally:
# INDIABIZZ_UPLOAD_STORE_FILE, INDIABIZZ_UPLOAD_KEY_ALIAS, INDIABIZZ_UPLOAD_STORE_PASSWORD, INDIABIZZ_UPLOAD_KEY_PASSWORD
./gradlew assembleRelease
./gradlew bundleRelease
```
Copy outputs to `releases/`:
- `android/app/build/outputs/apk/release/app-release.apk` &rarr; `releases/INDIABIZZ-Seller.apk`
- `android/app/build/outputs/bundle/release/app-release.aab` &rarr; `releases/INDIABIZZ-Seller.aab`

### Direct Phone Installation & Updates
1. Transfer `releases/INDIABIZZ-Seller.apk` to the seller's Android 10+ phone (or install via `adb install -r releases/INDIABIZZ-Seller.apk`).
2. Future updates MUST increment `versionCode` in `apps/seller-mobile/app.config.ts` and sign with the **exact same upload keystore** so Android upgrades cleanly in place without uninstalling.

### Google Play Store Preparation
- Upload `releases/INDIABIZZ-Seller.aab` to Google Play Console (Internal/Closed Testing first, then Production only after owner authorization).

---

## 4. Database Backup, Recovery & Operational Costs

- **Backups**: Enable Supabase Daily Automated Backups + Point-in-Time Recovery (PITR) on Supabase Pro plan for production e-commerce workloads. Perform periodic logical exports with `pg_dump "$SUPABASE_DB_URL" --schema=public -Fc -f indiabizz_backup.dump`.
- **Hosting Limits & Costs**:
  - Supabase Free tier pauses after 7 days of inactivity and caps DB at 500 MB / Storage at 1 GB; **Supabase Pro** is recommended for commercial production (PITR, higher egress, 8 GB DB, 100 GB storage).
  - Vercel Hobby is non-commercial; **Vercel Pro** is required for commercial production deployments.
  - Google Play Developer Account requires a one-time \$25 USD registration fee if publishing to Play Store (direct APK sideloading requires no fee).
