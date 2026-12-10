# INDIABIZZ — Production B2C E-Commerce Platform & PWA

**Developed by Code & Construct** | *Build. Innovate. Deliver.*

INDIABIZZ is a unified, production-ready single-vendor B2C multi-category e-commerce platform and Progressive Web App (PWA) powered by Next.js App Router, TypeScript, Tailwind CSS, and Supabase PostgreSQL/Auth/Storage.

---

## Key Highlights

- **One Unified Website & Single Installable PWA**:
  - One common homepage (`/`), one common login page (`/login`) with automatic backend role routing (`/` for customers, `/seller/dashboard` for the authorized seller), one customer registration page (`/register`), and one installable `INDIABIZZ` PWA (`manifest.webmanifest` + `/sw.js` + `/offline.html` + `Install App` prompt).
- **Bulk Product Listing (Excel / CSV / ZIP)**:
  - Download 20-column Excel (`.xlsx`) and CSV templates with sample rows.
  - Drag-and-drop Excel/CSV spreadsheets alongside multiple product images or `.zip` archives.
  - Automatic SKU-based image matching (`IND001.jpg`, `IND001_1.jpg`, `IND001_2.jpg`) plus manual override for unmatched images.
  - Row-level validation preview, duplicate SKU protection (`Create New Only`, `Update Existing by SKU`, `Create and Update`), Draft/Publish control, persisted `bulk_import_jobs`, chunked batch processing, and Retry Failed Imports.
- **Strict Seller-Controlled Order & Manual UPI Payment Lifecycle**:
  - Customers place orders with **zero payment gateway** and **no COD**.
  - Seller accepts order (atomic stock reservation) &rarr; initiates UPI request (QR + UPI ID + deep links) &rarr; customer submits screenshot & UTR &rarr; seller verifies actual bank credit &rarr; dispatches manually (finalizing stock deduction, A4 invoice, packing slip, thermal shipping label with barcode) &rarr; customer uploads delivery photos &rarr; seller verifies delivery.
- **Security & Performance**:
  - PostgreSQL RLS on all tables, atomic `FOR UPDATE` RPCs, magic-byte file verification, short-lived signed URLs for private buckets, rate limiting, race-safe debounced search (`AbortController`/request sequencing), and zero cron jobs.

---

## Local Development Setup

1. **Install dependencies** (`Node >= 20`, `npm >= 10`):
   ```bash
   npm install
   ```
2. **Environment variables**:
   Copy `.env.example` to `.env.local` and `apps/web/.env.local` with your Supabase URL, anon key, and server-only `SUPABASE_SERVICE_ROLE_KEY`.
3. **Database Setup**:
   Execute [supabase/ALL_MIGRATIONS_COMBINED.sql](supabase/ALL_MIGRATIONS_COMBINED.sql) (or `supabase/migrations/0001` through `0007` in order) in the Supabase Dashboard SQL Editor.
4. **Provision the Single Seller Account**:
   ```bash
   INITIAL_SELLER_EMAIL=indiabizz.co@gmail.com INITIAL_SELLER_PASSWORD="<password>" \
   NEXT_PUBLIC_SUPABASE_URL=https://ablmoyguqbkgnteogeez.supabase.co \
   SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
   node scripts/provision-seller.mjs
   ```
5. **Run Development / Production Server**:
   ```bash
   npm run build:web
   npm run start:web
   ```

---

## Verification Commands

```bash
npm run lint
npm run typecheck
npm run test
npm run build:web
npm run test:e2e
```

---

## Vercel & GitHub Deployment

- **GitHub Repository**: `https://github.com/nisharinfo25-ns/Indiabizz-Ecommerce` (`main` branch)
- **Vercel Root Directory**: `apps/web`
- **Required Vercel Env Vars**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_SURFACE=all`
- **Cron Jobs**: None required (100% event-driven APIs). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
