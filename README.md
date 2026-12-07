# INDIABIZZ — Production B2C E-Commerce Ecosystem

**Developed by Code & Construct** | *Build. Innovate. Deliver.*

INDIABIZZ is a complete, independent, single-vendor B2C multi-category e-commerce ecosystem built on a unified Supabase PostgreSQL backend with three synchronized interfaces:

1. **Customer Shopping Website** (`apps/web/customer`, default `/` route)
2. **Seller Web Administration Portal** (`apps/web/seller`, `/seller/login` & `/seller/dashboard` — works directly on the default Vercel URL or an optional seller subdomain)
3. **Seller Android Mobile Application** (`apps/seller-mobile`, package `com.codeandconstruct.indiabizz.seller`)

---

## Monorepo Architecture

```text
indiabizz-ecommerce/
├── apps/
│   ├── web/
│   │   ├── customer/            # Customer-facing React modules
│   │   ├── seller/              # Seller admin React modules
│   │   └── src/app/             # Next.js App Router + API routes + hostname middleware
│   └── seller-mobile/           # Expo React Native Android Seller App (APK / AAB)
├── packages/
│   ├── shared-types/            # Strict TypeScript interfaces, enums, theme palette
│   ├── validation/              # Zod schemas & magic-byte image validation
│   ├── business-logic/          # State machine, paise math, UPI links, IST formatting, CSV parser
│   └── api-client/              # Typed Supabase & RPC client shared by web & Android
├── supabase/
│   ├── migrations/              # Ordered SQL migrations (31 tables, RLS, storage, atomic RPCs)
│   ├── functions/               # Supabase Edge Functions (expiry & cleanup)
│   └── seed/                    # Initial seller provisioning notes (no mock data in production)
├── tests/
│   ├── unit/                    # Vitest unit tests
│   ├── integration/             # Static schema & security verification tests
│   ├── e2e/                     # Playwright E2E web tests
│   └── mobile/                  # Maestro Android E2E test flow
├── assets/branding/             # Official Black & Gold logo assets derived from logo.jpeg
├── releases/                    # Target output directory for INDIABIZZ-Seller.apk & .aab
├── docs/                        # Deployment, DNS, Android signing, security & backup guides
├── scripts/                     # Provisioning & synthetic load-test scripts
├── .env.example
└── README.md
```

---

## Official Branding & Color System

The primary identity uses the exact supplied `logo.jpeg` across all web headers, footers, favicons, seller portal, Android splash/launcher icons, invoices, and PDF reports.

- Main background: `#080808`
- Secondary background: `#111111`
- Card background: `#181818`
- Primary gold: `#D4AF37`
- Light gold: `#F5D77A`
- Primary text: `#FFFFFF`
- Secondary text: `#A3A3A3`
- Border: `#292929`
- Success `#22C55E` | Error `#EF4444` | Warning `#F59E0B` | Info `#3B82F6`

---

## Strict Business & Compliance Rules

- **No payment gateways** (no Razorpay, Stripe, etc.) and **no Cash on Delivery (COD)**.
- **No automated return module** (customer support & documented manual adjustments only).
- **No third-party courier tracking APIs or scraping** (manual AWB & official courier link).
- **Seller-controlled flow**: Customer places order without payment &rarr; Seller accepts (stock reserved atomically) &rarr; Seller initiates UPI request &rarr; Customer pays & uploads screenshot/UTR &rarr; Seller verifies actual bank credit (stock committed once) &rarr; Seller dispatches manually &rarr; Customer uploads 1–5 received-product photos &rarr; Seller verifies delivery.

---

## Local Development Setup

1. **Install dependencies** (Node >= 20, npm >= 10):
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env.local`, `apps/web/.env.local`, and `apps/seller-mobile/.env`, filling in your dedicated Supabase project keys.
3. **Apply Supabase SQL migrations** in order (`0001` through `0006` in `supabase/migrations/`, or run `supabase/ALL_MIGRATIONS_COMBINED.sql` once in Supabase SQL Editor).
4. **Provision the initial Seller Admin account**:
   ```bash
   INITIAL_SELLER_EMAIL=admin@yourdomain.in INITIAL_SELLER_PASSWORD="StrongPassword123!" \
   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
   node scripts/provision-seller.mjs
   ```
5. **Verify dummy order workflow end-to-end & clean up test data**:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... \
   node scripts/verify-dummy-orders.mjs
   ```
6. **Build shared packages & run web app**:
   ```bash
   npm run build:packages
   npm run dev:web
   ```
7. **Run Seller Android App locally**:
   ```bash
   npm run dev:mobile
   ```

---

## Testing & Verification Commands

```bash
npm run test:unit          # Vitest unit tests (state machine, paise math, UPI, CSV, magic bytes)
npm run test:integration   # Schema, RLS, bucket, and secret-isolation verification
npm run typecheck          # TypeScript strict check across workspaces
npm run build:web          # Production Next.js web build
npm run test:e2e           # Playwright E2E tests
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [docs/SECURITY_AND_OPERATIONS.md](docs/SECURITY_AND_OPERATIONS.md) for full production deployment, Android APK/AAB signing, backup, and security details.
