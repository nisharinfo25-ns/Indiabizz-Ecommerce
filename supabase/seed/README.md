# Database Seed & Provisioning Policy

INDIABIZZ does **not** insert mock orders, fake customers, or placeholder products into production.

1. Apply all SQL migrations in `supabase/migrations/` in numeric order (`0001` through `0006`).
2. Provision the authorized single-vendor seller administrator securely via `scripts/provision-seller.mjs` using environment variables (`INITIAL_SELLER_EMAIL`, `INITIAL_SELLER_PASSWORD`, `SUPABASE_SERVICE_ROLE_KEY`).
3. Log in to `seller.indiabizz.in` and enroll TOTP MFA immediately, then configure Store Settings, UPI Payment Settings, Categories, and Products.
4. For isolated performance testing in a separate staging database only, use `scripts/synthetic-load-test.mjs` (10,000 products / 50,000 orders / 10,000 customers).
