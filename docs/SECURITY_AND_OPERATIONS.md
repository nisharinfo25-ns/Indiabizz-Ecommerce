# INDIABIZZ Security, Performance & Operations Report

## 1. Security Architecture Summary

| Control | Implementation |
|---|---|
| **Row Level Security (RLS)** | Enabled on all 31 PostgreSQL tables (`0003_rls_policies.sql`). Customers access strictly their own profile, addresses, carts, orders, proofs, and notifications. |
| **Role Isolation** | `handle_new_user()` trigger assigns `'customer'` only. `user_roles` has no client write policies; seller accounts are provisioned strictly via service-role script (`scripts/provision-seller.mjs`). |
| **Seller MFA Enforcement** | TOTP MFA enrollment & challenge supported on Seller Web & Android. Updating `payment_settings` enforces `aal2` at both API (`requireSellerAuth(true)`) and DB (`is_seller_aal2_if_mfa_enrolled()`) levels. |
| **Service-Role Key Protection** | `SUPABASE_SERVICE_ROLE_KEY` is never imported in browser components or `apps/seller-mobile`. Verified by automated static test in `tests/integration/security-and-schema.test.ts`. |
| **Private Storage Buckets** | `payment-proofs`, `delivery-proofs`, `courier-receipts`, `private-invoices`, and `private-reports` are private buckets accessed strictly via authenticated short-lived signed URLs (`300s`). |
| **Upload Content Validation** | `/api/uploads/private` and `/api/uploads/public` validate file size (`<= 5MB`) and real JPEG/PNG/WEBP magic bytes (`validateImageMagicBytes`), computing server-side SHA-256 hashes. |
| **Idempotency & Concurrency** | `place_order` enforces `UNIQUE (customer_id, idempotency_key)`. `accept_order` & `verify_payment_and_commit_stock` acquire deterministic `FOR UPDATE` row locks on `orders` and `inventory` so stock is reserved on accept and committed **exactly once** on verified payment. |
| **Duplicate UTR Protection** | Partial unique index `idx_unique_verified_utr` prevents verifying the same UTR across multiple orders; `submit_payment_proof` flags `DUPLICATE_UTR`, `PREVIOUSLY_VERIFIED_UTR`, `AMOUNT_MISMATCH`, `REUSED_SCREENSHOT_HASH`, and `LATE_PAYMENT_REPORT` as warnings. |
| **Android Credential Security** | Expo `expo-secure-store` (Android Keystore-backed encrypted storage) persists Supabase auth sessions on device. |

## 2. Performance Design

- Server-side pagination (`range(from, to)`) across product catalog, order lists, and audit logs.
- Database SQL aggregation RPCs (`get_seller_dashboard_metrics`, `get_sales_report`) ensure dashboard counts and revenue never hit Supabase's 1,000-row REST limit.
- Trigram GIN index (`idx_products_search_trgm`) accelerates keyword searches across 10,000+ products.
- Client-side JPEG compression before upload preserves UTR readability while cutting bandwidth.
- React Native `@shopify/flash-list` virtualizes large mobile lists smoothly.
- Synthetic benchmark script provided at `scripts/synthetic-load-test.mjs` for staging validation against 10,000 products / 50,000 orders / 10,000 customers.
