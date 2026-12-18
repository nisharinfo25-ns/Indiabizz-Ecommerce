-- === 0001_extensions_and_types.sql ===
-- ============================================================================
-- INDIABIZZ E-COMMERCE ECOSYSTEM - 0001: Extensions & Enum Types
-- Developed by Code & Construct
-- Dedicated independent database schema (do not merge with external apps).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- User roles (strictly enforced; customers cannot self-promote to seller_admin)
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('customer', 'seller_admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Strict Server-Controlled Order Status State Machine
DO $$ BEGIN
  CREATE TYPE public.order_status AS ENUM (
    'ORDER_PLACED',
    'ORDER_ACCEPTED',
    'AWAITING_PAYMENT',
    'PAYMENT_UNDER_VERIFICATION',
    'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED',
    'PAYMENT_VERIFIED',
    'READY_TO_DISPATCH',
    'DISPATCHED',
    'DELIVERY_VERIFICATION_PENDING',
    'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED',
    'DELIVERED',
    'ORDER_REJECTED',
    'ORDER_CANCELLED',
    'PAYMENT_EXPIRED',
    'DELIVERY_INVESTIGATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_state AS ENUM (
    'NOT_INITIATED',
    'AWAITING_PAYMENT',
    'UNDER_VERIFICATION',
    'ADDITIONAL_VERIFICATION_REQUIRED',
    'VERIFIED',
    'REJECTED',
    'EXPIRED',
    'LATE_PAYMENT_INVESTIGATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.fulfillment_state AS ENUM (
    'PENDING_ACCEPTANCE',
    'ACCEPTED',
    'READY_TO_DISPATCH',
    'DISPATCHED',
    'DELIVERED',
    'CANCELLED',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.delivery_verification_state AS ENUM (
    'NOT_STARTED',
    'PENDING_REVIEW',
    'ADDITIONAL_VERIFICATION_REQUIRED',
    'VERIFIED',
    'INVESTIGATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.reservation_status AS ENUM (
    'ACTIVE',
    'COMMITTED',
    'RELEASED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.inventory_movement_type AS ENUM (
    'INITIAL',
    'ADJUST_IN',
    'ADJUST_OUT',
    'RESERVE',
    'COMMIT',
    'RELEASE'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.interface_source AS ENUM (
    'customer_web',
    'seller_web',
    'seller_mobile',
    'system'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_decision AS ENUM (
    'VERIFIED',
    'NEED_MORE_VERIFICATION',
    'REJECTED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.delivery_decision AS ENUM (
    'VERIFIED',
    'NEED_MORE_VERIFICATION',
    'MANUAL_DELIVERED',
    'INVESTIGATION'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.coupon_discount_type AS ENUM (
    'PERCENTAGE',
    'FLAT_PAISE'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- === 0002_core_tables.sql ===
-- ============================================================================
-- INDIABIZZ E-COMMERCE ECOSYSTEM - 0002: Core Normalized Tables
-- All monetary columns are stored as integer/bigint PAISE (>= 0).
-- Never use floating-point types for financial calculations.
-- ============================================================================

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  phone text,
  avatar_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles (lower(email));

-- 2. user_roles
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'customer',
  is_active boolean NOT NULL DEFAULT true,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles (user_id);

-- 3. addresses
CREATE TABLE IF NOT EXISTS public.addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Home',
  recipient_name text NOT NULL,
  mobile_number text NOT NULL,
  email text NOT NULL,
  door_number text NOT NULL,
  street text NOT NULL,
  area text NOT NULL,
  landmark text,
  city text NOT NULL,
  state text NOT NULL,
  pincode text NOT NULL CHECK (pincode ~ '^[0-9]{6}$'),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON public.addresses (user_id);

-- 4. categories (unlimited configurable categories & subcategories)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  image_url text,
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_categories_parent ON public.categories (parent_id);
CREATE INDEX IF NOT EXISTS idx_categories_active_order ON public.categories (is_active, display_order);

-- 5. products
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  subcategory_id uuid REFERENCES public.categories(id) ON DELETE RESTRICT,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  brand text NOT NULL,
  description text NOT NULL DEFAULT '',
  specifications jsonb NOT NULL DEFAULT '{}'::jsonb,
  gst_rate_bps integer NOT NULL DEFAULT 0 CHECK (gst_rate_bps >= 0 AND gst_rate_bps <= 5000),
  hsn_code text NOT NULL DEFAULT '',
  warranty_details text NOT NULL DEFAULT '',
  is_featured boolean NOT NULL DEFAULT false,
  is_new_arrival boolean NOT NULL DEFAULT false,
  is_best_seller boolean NOT NULL DEFAULT false,
  is_special_offer boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category_id) WHERE is_archived = false;
CREATE INDEX IF NOT EXISTS idx_products_subcategory ON public.products (subcategory_id) WHERE is_archived = false;
CREATE INDEX IF NOT EXISTS idx_products_active_flags ON public.products (is_active, is_archived, is_featured, is_new_arrival, is_best_seller, is_special_offer);
CREATE INDEX IF NOT EXISTS idx_products_brand ON public.products (lower(brand));
CREATE INDEX IF NOT EXISTS idx_products_search_trgm ON public.products USING gin ((name || ' ' || brand || ' ' || description) gin_trgm_ops);

-- 6. product_variants (every sellable variant has a unique SKU)
CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku text NOT NULL UNIQUE,
  colour text,
  size text,
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  mrp_paise bigint NOT NULL CHECK (mrp_paise > 0),
  selling_price_paise bigint NOT NULL CHECK (selling_price_paise > 0 AND selling_price_paise <= mrp_paise),
  is_active boolean NOT NULL DEFAULT true,
  is_archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_variants_product ON public.product_variants (product_id);
CREATE INDEX IF NOT EXISTS idx_variants_price ON public.product_variants (selling_price_paise) WHERE is_active = true AND is_archived = false;

-- 7. product_images
CREATE TABLE IF NOT EXISTS public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  storage_path text NOT NULL,
  public_url text NOT NULL,
  thumbnail_url text,
  alt_text text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_product_images_product_sort ON public.product_images (product_id, sort_order);

-- 8. inventory (strict non-negative stock & generated available_stock)
CREATE TABLE IF NOT EXISTS public.inventory (
  variant_id uuid PRIMARY KEY REFERENCES public.product_variants(id) ON DELETE CASCADE,
  physical_stock integer NOT NULL DEFAULT 0 CHECK (physical_stock >= 0),
  reserved_stock integer NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
  available_stock integer GENERATED ALWAYS AS (physical_stock - reserved_stock) STORED,
  low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_reserved_le_physical CHECK (reserved_stock <= physical_stock)
);
CREATE INDEX IF NOT EXISTS idx_inventory_low_stock ON public.inventory (available_stock, low_stock_threshold);

-- 9. carts & 10. cart_items
CREATE TABLE IF NOT EXISTS public.carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  coupon_code text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0 AND quantity <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cart_id, variant_id)
);
CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON public.cart_items (cart_id);

-- 11. wishlists
CREATE TABLE IF NOT EXISTS public.wishlists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_wishlists_user ON public.wishlists (user_id);

-- 12. coupons & 13. coupon_redemptions
CREATE TABLE IF NOT EXISTS public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  discount_type public.coupon_discount_type NOT NULL,
  discount_value integer NOT NULL CHECK (discount_value > 0),
  min_order_paise bigint NOT NULL DEFAULT 0 CHECK (min_order_paise >= 0),
  max_discount_paise bigint CHECK (max_discount_paise IS NULL OR max_discount_paise > 0),
  usage_limit integer CHECK (usage_limit IS NULL OR usage_limit > 0),
  per_user_limit integer NOT NULL DEFAULT 1 CHECK (per_user_limit > 0),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_percentage_range CHECK (discount_type <> 'PERCENTAGE' OR (discount_value >= 1 AND discount_value <= 90))
);

-- 14. orders (server-validated totals & immutable shipping/coupon snapshots)
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  status public.order_status NOT NULL DEFAULT 'ORDER_PLACED',
  payment_status public.payment_state NOT NULL DEFAULT 'NOT_INITIATED',
  fulfillment_status public.fulfillment_state NOT NULL DEFAULT 'PENDING_ACCEPTANCE',
  delivery_verification_status public.delivery_verification_state NOT NULL DEFAULT 'NOT_STARTED',
  subtotal_paise bigint NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise bigint NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  shipping_paise bigint NOT NULL DEFAULT 0 CHECK (shipping_paise >= 0),
  tax_paise bigint NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise bigint NOT NULL CHECK (total_paise >= 0),
  coupon_code text,
  coupon_snapshot jsonb,
  shipping_address_snapshot jsonb NOT NULL,
  customer_notes text,
  rejection_reason text,
  cancellation_reason text,
  accepted_at timestamptz,
  accepted_by uuid REFERENCES public.profiles(id),
  payment_verified_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_orders_customer_created ON public.orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON public.orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_created_desc ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON public.orders (payment_status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  discount_paise bigint NOT NULL CHECK (discount_paise >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_user_coupon ON public.coupon_redemptions (user_id, coupon_id);

-- 15. order_items (immutable product/price/variant snapshot; protects historical orders)
CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  product_name text NOT NULL,
  brand text NOT NULL,
  sku text NOT NULL,
  colour text,
  size text,
  variant_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  image_url text,
  hsn_code text NOT NULL DEFAULT '',
  gst_rate_bps integer NOT NULL DEFAULT 0,
  quantity integer NOT NULL CHECK (quantity > 0),
  mrp_paise bigint NOT NULL CHECK (mrp_paise > 0),
  unit_price_paise bigint NOT NULL CHECK (unit_price_paise > 0),
  line_tax_paise bigint NOT NULL DEFAULT 0 CHECK (line_tax_paise >= 0),
  line_total_paise bigint NOT NULL CHECK (line_total_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON public.order_items (product_id);

-- 16. order_status_history (audit trail of every transition)
CREATE TABLE IF NOT EXISTS public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  previous_status public.order_status,
  new_status public.order_status NOT NULL,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL,
  source_interface public.interface_source NOT NULL,
  reason text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_order_history_order ON public.order_status_history (order_id, created_at ASC);

-- 17. inventory_reservations & 18. inventory_movements
CREATE TABLE IF NOT EXISTS public.inventory_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  status public.reservation_status NOT NULL DEFAULT 'ACTIVE',
  reserved_at timestamptz NOT NULL DEFAULT now(),
  committed_at timestamptz,
  released_at timestamptz,
  UNIQUE (order_id, variant_id)
);
CREATE INDEX IF NOT EXISTS idx_inv_res_order ON public.inventory_reservations (order_id);
CREATE INDEX IF NOT EXISTS idx_inv_res_variant_active ON public.inventory_reservations (variant_id) WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  movement_type public.inventory_movement_type NOT NULL,
  quantity_delta integer NOT NULL,
  physical_after integer NOT NULL CHECK (physical_after >= 0),
  reserved_after integer NOT NULL CHECK (reserved_after >= 0),
  reason text NOT NULL DEFAULT '',
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  source_interface public.interface_source NOT NULL DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_movements_variant ON public.inventory_movements (variant_id, created_at DESC);

-- 19. store_settings & 20. payment_settings (single-vendor configuration)
CREATE TABLE IF NOT EXISTS public.store_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  business_name text NOT NULL DEFAULT 'INDIABIZZ',
  developer_credit text NOT NULL DEFAULT 'Code & Construct',
  logo_url text,
  business_address text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  support_email text NOT NULL DEFAULT '',
  gstin text NOT NULL DEFAULT '',
  default_shipping_paise bigint NOT NULL DEFAULT 0 CHECK (default_shipping_paise >= 0),
  free_shipping_threshold_paise bigint NOT NULL DEFAULT 0 CHECK (free_shipping_threshold_paise >= 0),
  courier_options jsonb NOT NULL DEFAULT '["ST Courier","DTDC","Delhivery","The Professional Couriers","India Post","Other"]'::jsonb,
  privacy_policy text NOT NULL DEFAULT '',
  terms_and_conditions text NOT NULL DEFAULT '',
  shipping_policy text NOT NULL DEFAULT '',
  cancellation_refund_policy text NOT NULL DEFAULT '',
  support_info text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  upi_id text NOT NULL DEFAULT '',
  account_holder_name text NOT NULL DEFAULT 'INDIABIZZ',
  upi_qr_storage_path text,
  upi_qr_url text,
  payment_instructions text NOT NULL DEFAULT 'Pay exact order amount via any UPI app and upload the transaction screenshot with UTR reference.',
  payment_validity_hours integer NOT NULL DEFAULT 24 CHECK (payment_validity_hours >= 1 AND payment_validity_hours <= 168),
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 21. payment_requests (seller-initiated UPI payment request with snapshot)
CREATE TABLE IF NOT EXISTS public.payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  expected_amount_paise bigint NOT NULL CHECK (expected_amount_paise > 0),
  upi_id_snapshot text NOT NULL,
  account_holder_snapshot text NOT NULL,
  qr_url_snapshot text,
  instructions_snapshot text NOT NULL,
  upi_intent_uri text NOT NULL,
  initiated_by uuid NOT NULL REFERENCES public.profiles(id),
  source_interface public.interface_source NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUBMITTED', 'VERIFIED', 'EXPIRED', 'CANCELLED')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payment_requests_order ON public.payment_requests (order_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_payment_req_per_order ON public.payment_requests (order_id) WHERE status IN ('ACTIVE', 'SUBMITTED');

-- 22. payment_submissions (customer proofs; all historical proofs preserved)
CREATE TABLE IF NOT EXISTS public.payment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id uuid NOT NULL REFERENCES public.payment_requests(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  submission_sequence integer NOT NULL DEFAULT 1,
  expected_amount_paise bigint NOT NULL CHECK (expected_amount_paise > 0),
  paid_amount_paise bigint NOT NULL CHECK (paid_amount_paise > 0),
  payer_name text NOT NULL,
  utr_number text NOT NULL,
  payment_app text NOT NULL,
  payment_date date NOT NULL,
  payment_time text NOT NULL,
  screenshot_path text NOT NULL,
  screenshot_sha256 text NOT NULL,
  remarks text NOT NULL DEFAULT '',
  is_late_payment boolean NOT NULL DEFAULT false,
  warning_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  review_status text NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'VERIFIED', 'NEED_MORE_VERIFICATION', 'REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payment_submissions_order ON public.payment_submissions (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_submissions_utr ON public.payment_submissions (upper(trim(utr_number)));
CREATE INDEX IF NOT EXISTS idx_payment_submissions_hash ON public.payment_submissions (screenshot_sha256);

-- 23. payment_verifications (seller verification log; prevents duplicate verified UTRs)
CREATE TABLE IF NOT EXISTS public.payment_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  submission_id uuid NOT NULL REFERENCES public.payment_submissions(id) ON DELETE RESTRICT,
  decision public.payment_decision NOT NULL,
  verified_utr text,
  verified_amount_paise bigint CHECK (verified_amount_paise IS NULL OR verified_amount_paise > 0),
  bank_credit_confirmed boolean NOT NULL DEFAULT false,
  reason text NOT NULL DEFAULT '',
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  source_interface public.interface_source NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_verified_requires_bank_confirm CHECK (
    decision <> 'VERIFIED' OR (bank_credit_confirmed = true AND verified_utr IS NOT NULL AND verified_amount_paise IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_payment_verifications_order ON public.payment_verifications (order_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_verified_utr ON public.payment_verifications (upper(trim(verified_utr))) WHERE decision = 'VERIFIED';
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_verified_payment_per_order ON public.payment_verifications (order_id) WHERE decision = 'VERIFIED';

-- 24. shipments (manual courier dispatch)
CREATE TABLE IF NOT EXISTS public.shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  courier_company text NOT NULL,
  custom_courier_name text,
  awb_number text NOT NULL,
  dispatch_date date NOT NULL,
  expected_delivery_date date,
  tracking_url text,
  courier_receipt_path text,
  remarks text NOT NULL DEFAULT '',
  dispatched_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  source_interface public.interface_source NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_shipments_awb ON public.shipments (awb_number);

-- 25. delivery_confirmations & 26. delivery_confirmation_images
CREATE TABLE IF NOT EXISTS public.delivery_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  submission_sequence integer NOT NULL DEFAULT 1,
  received_date date NOT NULL,
  remarks text NOT NULL DEFAULT '',
  confirmed_receipt boolean NOT NULL DEFAULT true CHECK (confirmed_receipt = true),
  review_status text NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'VERIFIED', 'NEED_MORE_VERIFICATION')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_delivery_confirmations_order ON public.delivery_confirmations (order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.delivery_confirmation_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_confirmation_id uuid NOT NULL REFERENCES public.delivery_confirmations(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_delivery_conf_images_conf ON public.delivery_confirmation_images (delivery_confirmation_id);

-- 27. delivery_verifications
CREATE TABLE IF NOT EXISTS public.delivery_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  delivery_confirmation_id uuid REFERENCES public.delivery_confirmations(id) ON DELETE SET NULL,
  decision public.delivery_decision NOT NULL,
  verification_source text NOT NULL DEFAULT 'CUSTOMER_CONFIRMATION',
  confirmed_delivery_date date,
  supporting_evidence_path text,
  reason_or_remarks text NOT NULL DEFAULT '',
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  source_interface public.interface_source NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_delivery_verifications_order ON public.delivery_verifications (order_id, created_at DESC);

-- 28. notifications & 29. notification_devices
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_role public.app_role NOT NULL,
  order_id uuid REFERENCES public.orders(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications (recipient_user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_role_unread ON public.notifications (recipient_role, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('android', 'web')),
  device_token text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, device_token)
);

-- 30. banners (configurable homepage promotional banners)
CREATE TABLE IF NOT EXISTS public.banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  image_url text NOT NULL,
  cta_label text NOT NULL DEFAULT 'Shop Now',
  target_url text NOT NULL DEFAULT '/products',
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_banners_active_order ON public.banners (is_active, display_order);

-- 31. audit_logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  source_interface public.interface_source NOT NULL DEFAULT 'system',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);

-- Seed singleton settings rows safely
INSERT INTO public.store_settings (id, business_name, developer_credit)
VALUES (1, 'INDIABIZZ', 'Code & Construct')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.payment_settings (id, account_holder_name, payment_validity_hours)
VALUES (1, 'INDIABIZZ', 24)
ON CONFLICT (id) DO NOTHING;


-- === 0003_rls_policies.sql ===
-- ============================================================================
-- INDIABIZZ E-COMMERCE ECOSYSTEM - 0003: Row Level Security (RLS) Policies
-- Zero client-side trust: strict database-level RBAC and tenant isolation.
-- ============================================================================

-- Security helper functions
CREATE OR REPLACE FUNCTION public.is_active_seller()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'seller_admin'
      AND ur.is_active = true
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_seller_aal2_if_mfa_enrolled()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT CASE
    WHEN NOT public.is_active_seller() THEN false
    WHEN EXISTS (
      SELECT 1 FROM auth.mfa_factors f
      WHERE f.user_id = auth.uid() AND f.status = 'verified'
    ) THEN COALESCE((auth.jwt() ->> 'aal') = 'aal2', false)
    ELSE true
  END;
$$;

-- Enable RLS on ALL 31 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_confirmation_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. profiles
CREATE POLICY "profiles_select_own_or_seller" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.is_active_seller());
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND is_active = (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid()));
CREATE POLICY "profiles_seller_manage" ON public.profiles
  FOR UPDATE USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

-- 2. user_roles (NEVER allow users to insert/update/delete roles)
CREATE POLICY "user_roles_select_own_or_seller" ON public.user_roles
  FOR SELECT USING (user_id = auth.uid() OR public.is_active_seller());

-- 3. addresses
CREATE POLICY "addresses_own_all" ON public.addresses
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "addresses_seller_select" ON public.addresses
  FOR SELECT USING (public.is_active_seller());

-- 4-8. Catalog & Inventory (Public read for active catalog; seller full write)
CREATE POLICY "categories_public_read" ON public.categories
  FOR SELECT USING (is_active = true OR public.is_active_seller());
CREATE POLICY "categories_seller_write" ON public.categories
  FOR ALL USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

CREATE POLICY "products_public_read" ON public.products
  FOR SELECT USING ((is_active = true AND is_archived = false) OR public.is_active_seller());
CREATE POLICY "products_seller_write" ON public.products
  FOR ALL USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

CREATE POLICY "variants_public_read" ON public.product_variants
  FOR SELECT USING ((is_active = true AND is_archived = false) OR public.is_active_seller());
CREATE POLICY "variants_seller_write" ON public.product_variants
  FOR ALL USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

CREATE POLICY "product_images_public_read" ON public.product_images
  FOR SELECT USING (true);
CREATE POLICY "product_images_seller_write" ON public.product_images
  FOR ALL USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

CREATE POLICY "inventory_public_read" ON public.inventory
  FOR SELECT USING (true);
CREATE POLICY "inventory_seller_write" ON public.inventory
  FOR ALL USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

CREATE POLICY "inv_res_seller_select" ON public.inventory_reservations
  FOR SELECT USING (public.is_active_seller());
CREATE POLICY "inv_movements_seller_select" ON public.inventory_movements
  FOR SELECT USING (public.is_active_seller());

-- 9-11. carts, cart_items, wishlists
CREATE POLICY "carts_own_all" ON public.carts
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "cart_items_own_all" ON public.cart_items
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = auth.uid())
  );

CREATE POLICY "wishlists_own_all" ON public.wishlists
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- 12-13. coupons & redemptions
CREATE POLICY "coupons_seller_all" ON public.coupons
  FOR ALL USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());
CREATE POLICY "coupon_redemptions_select" ON public.coupon_redemptions
  FOR SELECT USING (user_id = auth.uid() OR public.is_active_seller());

-- 14-16. orders, order_items, order_status_history (Read only for customer/seller; mutations via RPCs)
CREATE POLICY "orders_select_own_or_seller" ON public.orders
  FOR SELECT USING (customer_id = auth.uid() OR public.is_active_seller());

CREATE POLICY "order_items_select_own_or_seller" ON public.order_items
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.customer_id = auth.uid() OR public.is_active_seller()))
  );

CREATE POLICY "order_history_select_own_or_seller" ON public.order_status_history
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.customer_id = auth.uid() OR public.is_active_seller()))
  );

-- 17-19. payment_requests, payment_submissions, payment_verifications
CREATE POLICY "payment_requests_select_own_or_seller" ON public.payment_requests
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.customer_id = auth.uid() OR public.is_active_seller()))
  );

CREATE POLICY "payment_submissions_select_own_or_seller" ON public.payment_submissions
  FOR SELECT USING (customer_id = auth.uid() OR public.is_active_seller());

CREATE POLICY "payment_verifications_select_own_or_seller" ON public.payment_verifications
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.customer_id = auth.uid() OR public.is_active_seller()))
  );

-- 20-23. shipments, delivery_confirmations, delivery_confirmation_images, delivery_verifications
CREATE POLICY "shipments_select_own_or_seller" ON public.shipments
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.customer_id = auth.uid() OR public.is_active_seller()))
  );

CREATE POLICY "delivery_confirmations_select_own_or_seller" ON public.delivery_confirmations
  FOR SELECT USING (customer_id = auth.uid() OR public.is_active_seller());

CREATE POLICY "delivery_conf_images_select_own_or_seller" ON public.delivery_confirmation_images
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.customer_id = auth.uid() OR public.is_active_seller()))
  );

CREATE POLICY "delivery_verifications_select_own_or_seller" ON public.delivery_verifications
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.customer_id = auth.uid() OR public.is_active_seller()))
  );

-- 24-25. notifications & notification_devices
CREATE POLICY "notifications_select_own_or_seller" ON public.notifications
  FOR SELECT USING (
    (recipient_role = 'customer' AND recipient_user_id = auth.uid())
    OR (recipient_role = 'seller_admin' AND public.is_active_seller())
  );

CREATE POLICY "notifications_update_read" ON public.notifications
  FOR UPDATE USING (
    (recipient_role = 'customer' AND recipient_user_id = auth.uid())
    OR (recipient_role = 'seller_admin' AND public.is_active_seller())
  )
  WITH CHECK (
    (recipient_role = 'customer' AND recipient_user_id = auth.uid())
    OR (recipient_role = 'seller_admin' AND public.is_active_seller())
  );

CREATE POLICY "notification_devices_own_all" ON public.notification_devices
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- 26. banners
CREATE POLICY "banners_public_read" ON public.banners
  FOR SELECT USING (is_active = true OR public.is_active_seller());
CREATE POLICY "banners_seller_write" ON public.banners
  FOR ALL USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

-- 27. store_settings
CREATE POLICY "store_settings_public_read" ON public.store_settings
  FOR SELECT USING (true);
CREATE POLICY "store_settings_seller_write" ON public.store_settings
  FOR UPDATE USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

-- 28. payment_settings (strictly seller-only; requires MFA aal2 when enrolled)
CREATE POLICY "payment_settings_seller_select" ON public.payment_settings
  FOR SELECT USING (public.is_active_seller());
CREATE POLICY "payment_settings_seller_update" ON public.payment_settings
  FOR UPDATE USING (public.is_seller_aal2_if_mfa_enrolled())
  WITH CHECK (public.is_seller_aal2_if_mfa_enrolled());

-- 29. audit_logs (seller read-only; inserts via server/RPC)
CREATE POLICY "audit_logs_seller_select" ON public.audit_logs
  FOR SELECT USING (public.is_active_seller());


-- === 0004_storage_buckets.sql ===
-- ============================================================================
-- INDIABIZZ E-COMMERCE ECOSYSTEM - 0004: Storage Buckets & Policies
-- Public marketing assets vs Private customer/seller proof & document buckets
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('product-images', 'product-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('category-images', 'category-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('banners', 'banners', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('brand-assets', 'brand-assets', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('payment-proofs', 'payment-proofs', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('delivery-proofs', 'delivery-proofs', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('courier-receipts', 'courier-receipts', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('private-invoices', 'private-invoices', false, 10485760, ARRAY['application/pdf']),
  ('private-reports', 'private-reports', false, 15728640, ARRAY['application/pdf', 'text/csv'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public buckets: anyone can read; only active seller_admin can upload/update/delete
CREATE POLICY "public_marketing_read" ON storage.objects
  FOR SELECT USING (bucket_id IN ('product-images', 'category-images', 'banners', 'brand-assets'));

CREATE POLICY "public_marketing_seller_write" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id IN ('product-images', 'category-images', 'banners', 'brand-assets')
    AND public.is_active_seller()
  );

CREATE POLICY "public_marketing_seller_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id IN ('product-images', 'category-images', 'banners', 'brand-assets')
    AND public.is_active_seller()
  );

CREATE POLICY "public_marketing_seller_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id IN ('product-images', 'category-images', 'banners', 'brand-assets')
    AND public.is_active_seller()
  );

-- Private proof buckets: customer uploads into folder "<auth.uid()>/..." and reads only own files;
-- active seller_admin can read all private files and write courier-receipts / invoices / reports.
CREATE POLICY "private_customer_proof_upload" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id IN ('payment-proofs', 'delivery-proofs')
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "private_customer_proof_read" ON storage.objects
  FOR SELECT USING (
    bucket_id IN ('payment-proofs', 'delivery-proofs')
    AND (
      public.is_active_seller()
      OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::text)
    )
  );

CREATE POLICY "private_seller_docs_all" ON storage.objects
  FOR ALL USING (
    bucket_id IN ('courier-receipts', 'private-invoices', 'private-reports')
    AND public.is_active_seller()
  )
  WITH CHECK (
    bucket_id IN ('courier-receipts', 'private-invoices', 'private-reports')
    AND public.is_active_seller()
  );


-- === 0005_rpc_order_lifecycle.sql ===
-- ============================================================================
-- INDIABIZZ E-COMMERCE ECOSYSTEM - 0005: Atomic RPCs & Order State Machine
-- Every critical transition, reservation, commitment, and aggregation runs here.
-- ============================================================================

-- Internal helper: release active inventory reservations for an order
CREATE OR REPLACE FUNCTION public._release_order_reservations(
  p_order_id uuid,
  p_actor_id uuid,
  p_reason text,
  p_source public.interface_source
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res RECORD;
  v_inv RECORD;
BEGIN
  FOR v_res IN
    SELECT id, variant_id, quantity
    FROM public.inventory_reservations
    WHERE order_id = p_order_id AND status = 'ACTIVE'
    ORDER BY variant_id
    FOR UPDATE
  LOOP
    SELECT physical_stock, reserved_stock
    INTO v_inv
    FROM public.inventory
    WHERE variant_id = v_res.variant_id
    FOR UPDATE;

    UPDATE public.inventory
    SET reserved_stock = GREATEST(0, reserved_stock - v_res.quantity),
        updated_at = now()
    WHERE variant_id = v_res.variant_id;

    UPDATE public.inventory_reservations
    SET status = 'RELEASED',
        released_at = now()
    WHERE id = v_res.id;

    INSERT INTO public.inventory_movements (
      variant_id, order_id, movement_type, quantity_delta,
      physical_after, reserved_after, reason, actor_id, source_interface
    ) VALUES (
      v_res.variant_id, p_order_id, 'RELEASE', v_res.quantity,
      v_inv.physical_stock, GREATEST(0, v_inv.reserved_stock - v_res.quantity),
      p_reason, p_actor_id, p_source
    );
  END LOOP;
END;
$$;

-- 1. Place Order (Customer Checkout, NO payment collected here)
CREATE OR REPLACE FUNCTION public.place_order(
  p_idempotency_key text,
  p_items jsonb,
  p_shipping_address jsonb,
  p_coupon_code text DEFAULT NULL,
  p_customer_notes text DEFAULT NULL,
  p_clear_cart boolean DEFAULT true
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing public.orders;
  v_order public.orders;
  v_item jsonb;
  v_variant RECORD;
  v_qty integer;
  v_subtotal_paise bigint := 0;
  v_tax_paise bigint := 0;
  v_discount_paise bigint := 0;
  v_shipping_paise bigint := 0;
  v_total_paise bigint := 0;
  v_line_total bigint;
  v_line_tax bigint;
  v_coupon public.coupons%ROWTYPE;
  v_user_redemptions integer;
  v_store RECORD;
  v_order_number text;
  v_primary_img text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY';
  END IF;

  -- Idempotency check
  SELECT * INTO v_existing
  FROM public.orders
  WHERE customer_id = v_user_id AND idempotency_key = trim(p_idempotency_key);
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'EMPTY_ORDER_ITEMS';
  END IF;

  -- Validate shipping fields
  IF COALESCE(trim(p_shipping_address->>'recipient_name'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'mobile_number'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'door_number'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'street'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'city'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'state'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'pincode'), '') !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'INVALID_SHIPPING_ADDRESS';
  END IF;

  -- First pass: compute server-verified subtotal & tax from DB prices
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::integer;
    IF v_qty IS NULL OR v_qty <= 0 OR v_qty > 100 THEN
      RAISE EXCEPTION 'INVALID_ITEM_QUANTITY';
    END IF;

    SELECT
      pv.id AS variant_id, pv.product_id, pv.sku, pv.colour, pv.size, pv.attributes,
      pv.mrp_paise, pv.selling_price_paise, pv.is_active AS v_active, pv.is_archived AS v_archived,
      p.name AS product_name, p.brand, p.gst_rate_bps, p.hsn_code, p.is_active AS p_active, p.is_archived AS p_archived,
      inv.available_stock
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    JOIN public.inventory inv ON inv.variant_id = pv.id
    WHERE pv.id = (v_item->>'variant_id')::uuid;

    IF NOT FOUND OR NOT v_variant.v_active OR v_variant.v_archived OR NOT v_variant.p_active OR v_variant.p_archived THEN
      RAISE EXCEPTION 'PRODUCT_UNAVAILABLE';
    END IF;

    IF v_variant.available_stock < v_qty THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%', v_variant.sku;
    END IF;

    v_line_total := v_variant.selling_price_paise * v_qty;
    v_line_tax := (v_line_total * v_variant.gst_rate_bps) / 10000;
    v_subtotal_paise := v_subtotal_paise + v_line_total;
    v_tax_paise := v_tax_paise + v_line_tax;
  END LOOP;

  -- Coupon validation
  IF p_coupon_code IS NOT NULL AND trim(p_coupon_code) <> '' THEN
    SELECT * INTO v_coupon
    FROM public.coupons
    WHERE upper(code) = upper(trim(p_coupon_code))
      AND is_active = true
      AND starts_at <= now()
      AND (expires_at IS NULL OR expires_at >= now())
    FOR UPDATE;

    IF NOT FOUND OR v_coupon.id IS NULL THEN
      RAISE EXCEPTION 'INVALID_OR_EXPIRED_COUPON';
    END IF;

    IF v_subtotal_paise < v_coupon.min_order_paise THEN
      RAISE EXCEPTION 'COUPON_MIN_ORDER_NOT_MET';
    END IF;

    IF v_coupon.usage_limit IS NOT NULL AND v_coupon.used_count >= v_coupon.usage_limit THEN
      RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED';
    END IF;

    SELECT COUNT(*) INTO v_user_redemptions
    FROM public.coupon_redemptions
    WHERE coupon_id = v_coupon.id AND user_id = v_user_id;

    IF v_user_redemptions >= v_coupon.per_user_limit THEN
      RAISE EXCEPTION 'COUPON_USER_LIMIT_REACHED';
    END IF;

    IF v_coupon.discount_type = 'PERCENTAGE' THEN
      v_discount_paise := (v_subtotal_paise * v_coupon.discount_value) / 100;
      IF v_coupon.max_discount_paise IS NOT NULL AND v_discount_paise > v_coupon.max_discount_paise THEN
        v_discount_paise := v_coupon.max_discount_paise;
      END IF;
    ELSE
      v_discount_paise := LEAST(v_subtotal_paise, v_coupon.discount_value::bigint);
    END IF;
  END IF;

  -- Store shipping settings
  SELECT * INTO v_store FROM public.store_settings WHERE id = 1;
  IF v_store.free_shipping_threshold_paise > 0 AND (v_subtotal_paise - v_discount_paise) >= v_store.free_shipping_threshold_paise THEN
    v_shipping_paise := 0;
  ELSE
    v_shipping_paise := COALESCE(v_store.default_shipping_paise, 0);
  END IF;

  v_total_paise := GREATEST(0, v_subtotal_paise - v_discount_paise + v_shipping_paise + v_tax_paise);
  v_order_number := 'IBZ-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDD') || '-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));

  INSERT INTO public.orders (
    order_number, customer_id, idempotency_key,
    status, payment_status, fulfillment_status, delivery_verification_status,
    subtotal_paise, discount_paise, shipping_paise, tax_paise, total_paise,
    coupon_code, coupon_snapshot, shipping_address_snapshot, customer_notes
  ) VALUES (
    v_order_number, v_user_id, trim(p_idempotency_key),
    'ORDER_PLACED', 'NOT_INITIATED', 'PENDING_ACCEPTANCE', 'NOT_STARTED',
    v_subtotal_paise, v_discount_paise, v_shipping_paise, v_tax_paise, v_total_paise,
    CASE WHEN v_coupon.id IS NOT NULL THEN v_coupon.code ELSE NULL END,
    CASE WHEN v_coupon.id IS NOT NULL THEN to_jsonb(v_coupon) ELSE NULL END,
    p_shipping_address, p_customer_notes
  ) RETURNING * INTO v_order;

  -- Insert immutable order items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::integer;
    SELECT
      pv.id AS variant_id, pv.product_id, pv.sku, pv.colour, pv.size, pv.attributes,
      pv.mrp_paise, pv.selling_price_paise, p.name AS product_name, p.brand, p.gst_rate_bps, p.hsn_code
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = (v_item->>'variant_id')::uuid;

    SELECT public_url INTO v_primary_img
    FROM public.product_images
    WHERE product_id = v_variant.product_id
    ORDER BY is_primary DESC, sort_order ASC
    LIMIT 1;

    v_line_total := v_variant.selling_price_paise * v_qty;
    v_line_tax := (v_line_total * v_variant.gst_rate_bps) / 10000;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_name, brand, sku,
      colour, size, variant_attributes, image_url, hsn_code, gst_rate_bps,
      quantity, mrp_paise, unit_price_paise, line_tax_paise, line_total_paise
    ) VALUES (
      v_order.id, v_variant.product_id, v_variant.variant_id, v_variant.product_name, v_variant.brand, v_variant.sku,
      v_variant.colour, v_variant.size, v_variant.attributes, v_primary_img, v_variant.hsn_code, v_variant.gst_rate_bps,
      v_qty, v_variant.mrp_paise, v_variant.selling_price_paise, v_line_tax, v_line_total
    );
  END LOOP;

  -- Record coupon redemption
  IF v_coupon.id IS NOT NULL THEN
    INSERT INTO public.coupon_redemptions (coupon_id, order_id, user_id, discount_paise)
    VALUES (v_coupon.id, v_order.id, v_user_id, v_discount_paise);

    UPDATE public.coupons
    SET used_count = used_count + 1, updated_at = now()
    WHERE id = v_coupon.id;
  END IF;

  -- Clear user's cart if requested
  IF p_clear_cart THEN
    DELETE FROM public.cart_items ci
    USING public.carts c
    WHERE ci.cart_id = c.id AND c.user_id = v_user_id;
    UPDATE public.carts SET coupon_code = NULL, updated_at = now() WHERE user_id = v_user_id;
  END IF;

  -- History & notifications
  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES (v_order.id, NULL, 'ORDER_PLACED', v_user_id, 'customer', 'customer_web', 'Order placed by customer');

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES
    (v_user_id, 'customer', v_order.id, 'ORDER_PLACED', 'Order Placed: ' || v_order.order_number, 'Your order has been placed. Payment will be requested after seller confirmation.'),
    (NULL, 'seller_admin', v_order.id, 'NEW_ORDER', 'New Order Received: ' || v_order.order_number, 'A customer placed a new order awaiting acceptance.');

  RETURN v_order;
END;
$$;

-- 2. Accept Order (Seller reserves stock atomically)
CREATE OR REPLACE FUNCTION public.accept_order(
  p_order_id uuid,
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_order public.orders;
  v_item RECORD;
  v_inv RECORD;
BEGIN
  IF NOT public.is_active_seller() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_SELLER';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF v_order.status <> 'ORDER_PLACED' THEN
    RAISE EXCEPTION 'INVALID_TRANSITION_FROM_%', v_order.status;
  END IF;

  -- Deterministic lock order by variant_id to prevent deadlocks
  FOR v_item IN
    SELECT oi.variant_id, oi.sku, SUM(oi.quantity)::integer AS qty
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id
    GROUP BY oi.variant_id, oi.sku
    ORDER BY oi.variant_id
  LOOP
    SELECT physical_stock, reserved_stock, available_stock
    INTO v_inv
    FROM public.inventory
    WHERE variant_id = v_item.variant_id
    FOR UPDATE;

    IF NOT FOUND OR v_inv.available_stock < v_item.qty THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%', v_item.sku;
    END IF;

    UPDATE public.inventory
    SET reserved_stock = reserved_stock + v_item.qty,
        updated_at = now()
    WHERE variant_id = v_item.variant_id;

    INSERT INTO public.inventory_reservations (order_id, variant_id, quantity, status)
    VALUES (p_order_id, v_item.variant_id, v_item.qty, 'ACTIVE');

    INSERT INTO public.inventory_movements (
      variant_id, order_id, movement_type, quantity_delta,
      physical_after, reserved_after, reason, actor_id, source_interface
    ) VALUES (
      v_item.variant_id, p_order_id, 'RESERVE', -v_item.qty,
      v_inv.physical_stock, v_inv.reserved_stock + v_item.qty,
      'Reserved on seller order acceptance', v_seller_id, p_source_interface
    );
  END LOOP;

  UPDATE public.orders
  SET status = 'ORDER_ACCEPTED',
      fulfillment_status = 'ACCEPTED',
      accepted_at = now(),
      accepted_by = v_seller_id,
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES (p_order_id, 'ORDER_PLACED', 'ORDER_ACCEPTED', v_seller_id, 'seller_admin', p_source_interface, 'Order accepted and inventory reserved');

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface)
  VALUES (v_seller_id, 'seller_admin', 'ACCEPT_ORDER', 'order', p_order_id::text, p_source_interface);

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES (v_order.customer_id, 'customer', p_order_id, 'ORDER_ACCEPTED', 'Order Accepted: ' || v_order.order_number, 'Seller accepted your order and will initiate payment shortly.');

  RETURN v_order;
END;
$$;

-- 3. Reject Order (Seller rejects with mandatory reason; releases any active reservations)
CREATE OR REPLACE FUNCTION public.reject_order(
  p_order_id uuid,
  p_reason text,
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_order public.orders;
  v_prev public.order_status;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;
  IF COALESCE(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'REJECTION_REASON_REQUIRED'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;

  IF v_order.status NOT IN ('ORDER_PLACED', 'ORDER_ACCEPTED', 'AWAITING_PAYMENT', 'PAYMENT_EXPIRED') THEN
    RAISE EXCEPTION 'CANNOT_REJECT_IN_STATUS_%', v_order.status;
  END IF;

  v_prev := v_order.status;
  PERFORM public._release_order_reservations(p_order_id, v_seller_id, 'Released on order rejection: ' || trim(p_reason), p_source_interface);

  UPDATE public.payment_requests
  SET status = 'CANCELLED', updated_at = now()
  WHERE order_id = p_order_id AND status = 'ACTIVE';

  UPDATE public.orders
  SET status = 'ORDER_REJECTED',
      fulfillment_status = 'REJECTED',
      rejection_reason = trim(p_reason),
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES (p_order_id, v_prev, 'ORDER_REJECTED', v_seller_id, 'seller_admin', p_source_interface, trim(p_reason));

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface, details)
  VALUES (v_seller_id, 'seller_admin', 'REJECT_ORDER', 'order', p_order_id::text, p_source_interface, jsonb_build_object('reason', trim(p_reason)));

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES (v_order.customer_id, 'customer', p_order_id, 'ORDER_REJECTED', 'Order Rejected: ' || v_order.order_number, 'Reason: ' || trim(p_reason));

  RETURN v_order;
END;
$$;

-- 4. Cancel Order (Customer or Seller before verification/dispatch)
CREATE OR REPLACE FUNCTION public.cancel_order(
  p_order_id uuid,
  p_reason text,
  p_source_interface public.interface_source DEFAULT 'customer_web'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_is_seller boolean := public.is_active_seller();
  v_order public.orders;
  v_prev public.order_status;
BEGIN
  IF v_actor_id IS NULL THEN RAISE EXCEPTION 'AUTHENTICATION_REQUIRED'; END IF;
  IF COALESCE(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'CANCELLATION_REASON_REQUIRED'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;

  IF NOT v_is_seller AND v_order.customer_id <> v_actor_id THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF v_is_seller THEN
    IF v_order.status NOT IN ('ORDER_PLACED', 'ORDER_ACCEPTED', 'AWAITING_PAYMENT', 'PAYMENT_EXPIRED', 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED') THEN
      RAISE EXCEPTION 'CANNOT_CANCEL_IN_STATUS_%', v_order.status;
    END IF;
  ELSE
    IF v_order.status NOT IN ('ORDER_PLACED', 'ORDER_ACCEPTED', 'AWAITING_PAYMENT') THEN
      RAISE EXCEPTION 'CUSTOMER_CANNOT_CANCEL_IN_STATUS_%', v_order.status;
    END IF;
  END IF;

  v_prev := v_order.status;
  PERFORM public._release_order_reservations(p_order_id, v_actor_id, 'Released on cancellation: ' || trim(p_reason), p_source_interface);

  UPDATE public.payment_requests
  SET status = 'CANCELLED', updated_at = now()
  WHERE order_id = p_order_id AND status IN ('ACTIVE', 'SUBMITTED');

  UPDATE public.orders
  SET status = 'ORDER_CANCELLED',
      fulfillment_status = 'CANCELLED',
      cancellation_reason = trim(p_reason),
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES (p_order_id, v_prev, 'ORDER_CANCELLED', v_actor_id, CASE WHEN v_is_seller THEN 'seller_admin' ELSE 'customer' END, p_source_interface, trim(p_reason));

  RETURN v_order;
END;
$$;

-- 5. Initiate Manual UPI Payment (Seller only)
CREATE OR REPLACE FUNCTION public.initiate_payment(
  p_order_id uuid,
  p_validity_hours integer DEFAULT NULL,
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.payment_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_order public.orders;
  v_ps public.payment_settings;
  v_hours integer;
  v_amount_rupees text;
  v_upi_uri text;
  v_req public.payment_requests;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF v_order.status <> 'ORDER_ACCEPTED' THEN
    RAISE EXCEPTION 'ORDER_MUST_BE_ACCEPTED_FIRST';
  END IF;

  SELECT * INTO v_ps FROM public.payment_settings WHERE id = 1;
  IF COALESCE(trim(v_ps.upi_id), '') = '' THEN
    RAISE EXCEPTION 'UPI_SETTINGS_NOT_CONFIGURED';
  END IF;

  v_hours := COALESCE(p_validity_hours, v_ps.payment_validity_hours, 24);
  IF v_hours < 1 OR v_hours > 168 THEN
    RAISE EXCEPTION 'INVALID_VALIDITY_HOURS';
  END IF;

  v_amount_rupees := to_char(v_order.total_paise::numeric / 100.0, 'FM999999990.00');
  v_upi_uri := 'upi://pay?pa=' || trim(v_ps.upi_id)
    || '&pn=' || replace(trim(v_ps.account_holder_name), ' ', '%20')
    || '&tr=' || v_order.order_number
    || '&tn=' || replace('Order ' || v_order.order_number, ' ', '%20')
    || '&am=' || v_amount_rupees
    || '&cu=INR';

  INSERT INTO public.payment_requests (
    order_id, expected_amount_paise, upi_id_snapshot, account_holder_snapshot,
    qr_url_snapshot, instructions_snapshot, upi_intent_uri, initiated_by,
    source_interface, status, expires_at
  ) VALUES (
    p_order_id, v_order.total_paise, v_ps.upi_id, v_ps.account_holder_name,
    v_ps.upi_qr_url, v_ps.payment_instructions, v_upi_uri, v_seller_id,
    p_source_interface, 'ACTIVE', now() + (v_hours || ' hours')::interval
  ) RETURNING * INTO v_req;

  UPDATE public.orders
  SET status = 'AWAITING_PAYMENT',
      payment_status = 'AWAITING_PAYMENT',
      updated_at = now()
  WHERE id = p_order_id;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES (p_order_id, 'ORDER_ACCEPTED', 'AWAITING_PAYMENT', v_seller_id, 'seller_admin', p_source_interface, 'Seller initiated UPI payment request');

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface, details)
  VALUES (v_seller_id, 'seller_admin', 'INITIATE_PAYMENT', 'order', p_order_id::text, p_source_interface, jsonb_build_object('payment_request_id', v_req.id, 'expires_at', v_req.expires_at));

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES (v_order.customer_id, 'customer', p_order_id, 'PAYMENT_REQUESTED', 'Payment Requested: ' || v_order.order_number, 'Seller has requested UPI payment of Rs. ' || v_amount_rupees || '. Please pay and upload proof.');

  RETURN v_req;
END;
$$;

-- 6. Submit Customer Payment Proof (preserves all previous submissions + computes suspicious flags)
CREATE OR REPLACE FUNCTION public.submit_payment_proof(
  p_order_id uuid,
  p_paid_amount_paise bigint,
  p_payer_name text,
  p_utr_number text,
  p_payment_app text,
  p_payment_date date,
  p_payment_time text,
  p_screenshot_path text,
  p_screenshot_sha256 text,
  p_remarks text DEFAULT ''
)
RETURNS public.payment_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id uuid := auth.uid();
  v_order public.orders;
  v_req public.payment_requests;
  v_prev_status public.order_status;
  v_seq integer;
  v_flags jsonb := '[]'::jsonb;
  v_is_late boolean := false;
  v_sub public.payment_submissions;
  v_norm_utr text := upper(trim(p_utr_number));
BEGIN
  IF v_customer_id IS NULL THEN RAISE EXCEPTION 'AUTHENTICATION_REQUIRED'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF v_order.customer_id <> v_customer_id THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;

  IF v_order.status NOT IN ('AWAITING_PAYMENT', 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED', 'PAYMENT_EXPIRED') THEN
    RAISE EXCEPTION 'INVALID_STATUS_FOR_PAYMENT_PROOF_%', v_order.status;
  END IF;

  SELECT * INTO v_req
  FROM public.payment_requests
  WHERE order_id = p_order_id
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'NO_PAYMENT_REQUEST_FOUND'; END IF;

  v_prev_status := v_order.status;
  IF v_prev_status = 'PAYMENT_EXPIRED' OR v_req.expires_at < now() THEN
    v_is_late := true;
    v_flags := v_flags || '["LATE_PAYMENT_REPORT"]'::jsonb;
  END IF;

  IF p_paid_amount_paise <> v_req.expected_amount_paise THEN
    v_flags := v_flags || '["AMOUNT_MISMATCH"]'::jsonb;
  END IF;

  IF EXISTS (SELECT 1 FROM public.payment_verifications WHERE upper(trim(verified_utr)) = v_norm_utr AND decision = 'VERIFIED') THEN
    v_flags := v_flags || '["PREVIOUSLY_VERIFIED_UTR"]'::jsonb;
  END IF;

  IF EXISTS (SELECT 1 FROM public.payment_submissions WHERE upper(trim(utr_number)) = v_norm_utr AND order_id <> p_order_id) THEN
    v_flags := v_flags || '["DUPLICATE_UTR"]'::jsonb;
  END IF;

  IF EXISTS (SELECT 1 FROM public.payment_submissions WHERE screenshot_sha256 = p_screenshot_sha256 AND order_id <> p_order_id) THEN
    v_flags := v_flags || '["REUSED_SCREENSHOT_HASH"]'::jsonb;
  END IF;

  SELECT COALESCE(MAX(submission_sequence), 0) + 1 INTO v_seq
  FROM public.payment_submissions
  WHERE order_id = p_order_id;

  INSERT INTO public.payment_submissions (
    payment_request_id, order_id, customer_id, submission_sequence,
    expected_amount_paise, paid_amount_paise, payer_name, utr_number,
    payment_app, payment_date, payment_time, screenshot_path, screenshot_sha256,
    remarks, is_late_payment, warning_flags, review_status
  ) VALUES (
    v_req.id, p_order_id, v_customer_id, v_seq,
    v_req.expected_amount_paise, p_paid_amount_paise, trim(p_payer_name), v_norm_utr,
    trim(p_payment_app), p_payment_date, trim(p_payment_time), p_screenshot_path, p_screenshot_sha256,
    COALESCE(p_remarks, ''), v_is_late, v_flags, 'PENDING'
  ) RETURNING * INTO v_sub;

  UPDATE public.payment_requests
  SET status = 'SUBMITTED', updated_at = now()
  WHERE id = v_req.id AND status IN ('ACTIVE', 'EXPIRED');

  UPDATE public.orders
  SET status = 'PAYMENT_UNDER_VERIFICATION',
      payment_status = CASE WHEN v_is_late THEN 'LATE_PAYMENT_INVESTIGATION'::public.payment_state ELSE 'UNDER_VERIFICATION'::public.payment_state END,
      updated_at = now()
  WHERE id = p_order_id;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason, metadata)
  VALUES (
    p_order_id, v_prev_status, 'PAYMENT_UNDER_VERIFICATION', v_customer_id, 'customer', 'customer_web',
    CASE WHEN v_seq > 1 THEN 'Additional payment proof submitted' ELSE 'Payment proof submitted' END,
    jsonb_build_object('submission_id', v_sub.id, 'warning_flags', v_flags, 'is_late_payment', v_is_late)
  );

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES
    (v_customer_id, 'customer', p_order_id, 'PAYMENT_PROOF_SUBMITTED', 'Payment Proof Submitted: ' || v_order.order_number, 'Your payment proof is under seller verification.'),
    (NULL, 'seller_admin', p_order_id, CASE WHEN v_seq > 1 THEN 'ADDITIONAL_PAYMENT_PROOF' ELSE 'PAYMENT_PROOF_RECEIVED' END,
     'Payment Verification Needed: ' || v_order.order_number, 'UTR ' || v_norm_utr || ' submitted for verification.');

  RETURN v_sub;
END;
$$;

-- 7. Seller Action 1: Verify Payment & Commit Reserved Stock Atomically (Exactly Once)
CREATE OR REPLACE FUNCTION public.verify_payment_and_commit_stock(
  p_order_id uuid,
  p_submission_id uuid,
  p_bank_credit_confirmed boolean,
  p_verified_utr text,
  p_verified_amount_paise bigint,
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_order public.orders;
  v_sub public.payment_submissions;
  v_res RECORD;
  v_inv RECORD;
  v_prev public.order_status;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;
  IF NOT p_bank_credit_confirmed THEN RAISE EXCEPTION 'BANK_CREDIT_CONFIRMATION_REQUIRED'; END IF;
  IF COALESCE(trim(p_verified_utr), '') = '' THEN RAISE EXCEPTION 'VERIFIED_UTR_REQUIRED'; END IF;
  IF p_verified_amount_paise IS NULL OR p_verified_amount_paise <= 0 THEN RAISE EXCEPTION 'INVALID_VERIFIED_AMOUNT'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;

  IF v_order.status NOT IN ('PAYMENT_UNDER_VERIFICATION', 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED') THEN
    RAISE EXCEPTION 'INVALID_STATUS_FOR_PAYMENT_VERIFICATION_%', v_order.status;
  END IF;

  IF EXISTS (SELECT 1 FROM public.payment_verifications WHERE order_id = p_order_id AND decision = 'VERIFIED') THEN
    RAISE EXCEPTION 'PAYMENT_ALREADY_VERIFIED';
  END IF;

  SELECT * INTO v_sub FROM public.payment_submissions WHERE id = p_submission_id AND order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUBMISSION_NOT_FOUND'; END IF;

  v_prev := v_order.status;

  INSERT INTO public.payment_verifications (
    order_id, submission_id, decision, verified_utr, verified_amount_paise,
    bank_credit_confirmed, reason, seller_id, source_interface
  ) VALUES (
    p_order_id, p_submission_id, 'VERIFIED', upper(trim(p_verified_utr)), p_verified_amount_paise,
    true, 'Seller confirmed actual bank credit', v_seller_id, p_source_interface
  );

  UPDATE public.payment_submissions
  SET review_status = 'VERIFIED'
  WHERE id = p_submission_id;

  UPDATE public.payment_requests
  SET status = 'VERIFIED', updated_at = now()
  WHERE id = v_sub.payment_request_id;

  -- Commit reserved stock EXACTLY ONCE (or reserve+commit if order was previously expired)
  FOR v_res IN
    SELECT id, variant_id, quantity
    FROM public.inventory_reservations
    WHERE order_id = p_order_id AND status = 'ACTIVE'
    ORDER BY variant_id
    FOR UPDATE
  LOOP
    SELECT physical_stock, reserved_stock
    INTO v_inv
    FROM public.inventory
    WHERE variant_id = v_res.variant_id
    FOR UPDATE;

    IF v_inv.physical_stock < v_res.quantity OR v_inv.reserved_stock < v_res.quantity THEN
      RAISE EXCEPTION 'INVENTORY_COMMIT_CONSTRAINT_FAILED';
    END IF;

    UPDATE public.inventory
    SET physical_stock = physical_stock - v_res.quantity,
        reserved_stock = reserved_stock - v_res.quantity,
        updated_at = now()
    WHERE variant_id = v_res.variant_id;

    UPDATE public.inventory_reservations
    SET status = 'COMMITTED',
        committed_at = now()
    WHERE id = v_res.id;

    INSERT INTO public.inventory_movements (
      variant_id, order_id, movement_type, quantity_delta,
      physical_after, reserved_after, reason, actor_id, source_interface
    ) VALUES (
      v_res.variant_id, p_order_id, 'COMMIT', -v_res.quantity,
      v_inv.physical_stock - v_res.quantity, v_inv.reserved_stock - v_res.quantity,
      'Committed on payment verification', v_seller_id, p_source_interface
    );
  END LOOP;

  UPDATE public.orders
  SET status = 'READY_TO_DISPATCH',
      payment_status = 'VERIFIED',
      fulfillment_status = 'READY_TO_DISPATCH',
      payment_verified_at = now(),
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES
    (p_order_id, v_prev, 'PAYMENT_VERIFIED', v_seller_id, 'seller_admin', p_source_interface, 'Payment verified (UTR: ' || upper(trim(p_verified_utr)) || ')'),
    (p_order_id, 'PAYMENT_VERIFIED', 'READY_TO_DISPATCH', v_seller_id, 'seller_admin', p_source_interface, 'Moved to Ready to Dispatch');

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface, details)
  VALUES (v_seller_id, 'seller_admin', 'VERIFY_PAYMENT', 'order', p_order_id::text, p_source_interface,
    jsonb_build_object('verified_utr', upper(trim(p_verified_utr)), 'verified_amount_paise', p_verified_amount_paise));

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES (v_order.customer_id, 'customer', p_order_id, 'PAYMENT_VERIFIED', 'Payment Verified: ' || v_order.order_number, 'Your payment is verified and your order is ready to dispatch.');

  RETURN v_order;
END;
$$;

-- 8. Seller Action 2 & 3: Request More Verification or Reject Payment Proof
CREATE OR REPLACE FUNCTION public.review_payment_proof_issue(
  p_order_id uuid,
  p_submission_id uuid,
  p_decision public.payment_decision,
  p_reason text,
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_order public.orders;
  v_prev public.order_status;
  v_next public.order_status;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;
  IF p_decision = 'VERIFIED' THEN RAISE EXCEPTION 'USE_VERIFY_PAYMENT_RPC'; END IF;
  IF COALESCE(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF v_order.status NOT IN ('PAYMENT_UNDER_VERIFICATION', 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED') THEN
    RAISE EXCEPTION 'INVALID_STATUS_FOR_PAYMENT_REVIEW_%', v_order.status;
  END IF;

  v_prev := v_order.status;

  INSERT INTO public.payment_verifications (
    order_id, submission_id, decision, bank_credit_confirmed, reason, seller_id, source_interface
  ) VALUES (
    p_order_id, p_submission_id, p_decision, false, trim(p_reason), v_seller_id, p_source_interface
  );

  IF p_decision = 'NEED_MORE_VERIFICATION' THEN
    v_next := 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED';
    UPDATE public.payment_submissions SET review_status = 'NEED_MORE_VERIFICATION' WHERE id = p_submission_id;
    UPDATE public.orders
    SET status = v_next, payment_status = 'ADDITIONAL_VERIFICATION_REQUIRED', updated_at = now()
    WHERE id = p_order_id RETURNING * INTO v_order;
  ELSE
    -- REJECTED proof only: allow resubmission without auto-cancelling unresolved order
    v_next := 'AWAITING_PAYMENT';
    UPDATE public.payment_submissions SET review_status = 'REJECTED' WHERE id = p_submission_id;
    UPDATE public.payment_requests SET status = 'ACTIVE', updated_at = now()
    WHERE order_id = p_order_id AND status = 'SUBMITTED';
    UPDATE public.orders
    SET status = v_next, payment_status = 'REJECTED', updated_at = now()
    WHERE id = p_order_id RETURNING * INTO v_order;
  END IF;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES (p_order_id, v_prev, v_next, v_seller_id, 'seller_admin', p_source_interface, trim(p_reason));

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface, details)
  VALUES (v_seller_id, 'seller_admin', p_decision::text, 'order', p_order_id::text, p_source_interface, jsonb_build_object('reason', trim(p_reason)));

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES (
    v_order.customer_id, 'customer', p_order_id,
    CASE WHEN p_decision = 'NEED_MORE_VERIFICATION' THEN 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED' ELSE 'PAYMENT_PROOF_REJECTED' END,
    'Action Needed on Payment: ' || v_order.order_number,
    trim(p_reason)
  );

  RETURN v_order;
END;
$$;

-- 9. Manual Courier Dispatch (Strict gate: READY_TO_DISPATCH + PAYMENT VERIFIED only)
CREATE OR REPLACE FUNCTION public.dispatch_order(
  p_order_id uuid,
  p_courier_company text,
  p_custom_courier_name text,
  p_awb_number text,
  p_dispatch_date date,
  p_expected_delivery_date date DEFAULT NULL,
  p_tracking_url text DEFAULT NULL,
  p_courier_receipt_path text DEFAULT NULL,
  p_remarks text DEFAULT '',
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.shipments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_order public.orders;
  v_shipment public.shipments;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;
  IF COALESCE(trim(p_courier_company), '') = '' THEN RAISE EXCEPTION 'COURIER_REQUIRED'; END IF;
  IF COALESCE(trim(p_awb_number), '') = '' THEN RAISE EXCEPTION 'AWB_REQUIRED'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;

  IF v_order.status <> 'READY_TO_DISPATCH' OR v_order.payment_status <> 'VERIFIED' THEN
    RAISE EXCEPTION 'ORDER_NOT_PAYMENT_VERIFIED_FOR_DISPATCH';
  END IF;

  INSERT INTO public.shipments (
    order_id, courier_company, custom_courier_name, awb_number,
    dispatch_date, expected_delivery_date, tracking_url, courier_receipt_path,
    remarks, dispatched_by, source_interface
  ) VALUES (
    p_order_id, trim(p_courier_company), NULLIF(trim(p_custom_courier_name), ''), trim(p_awb_number),
    p_dispatch_date, p_expected_delivery_date, NULLIF(trim(p_tracking_url), ''), NULLIF(trim(p_courier_receipt_path), ''),
    COALESCE(p_remarks, ''), v_seller_id, p_source_interface
  ) RETURNING * INTO v_shipment;

  UPDATE public.orders
  SET status = 'DISPATCHED',
      fulfillment_status = 'DISPATCHED',
      dispatched_at = now(),
      updated_at = now()
  WHERE id = p_order_id;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason, metadata)
  VALUES (
    p_order_id, 'READY_TO_DISPATCH', 'DISPATCHED', v_seller_id, 'seller_admin', p_source_interface,
    'Dispatched via ' || trim(p_courier_company) || ' (AWB: ' || trim(p_awb_number) || ')',
    jsonb_build_object('awb_number', trim(p_awb_number), 'courier_company', trim(p_courier_company))
  );

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface, details)
  VALUES (v_seller_id, 'seller_admin', 'DISPATCH_ORDER', 'order', p_order_id::text, p_source_interface, jsonb_build_object('awb_number', trim(p_awb_number)));

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES (
    v_order.customer_id, 'customer', p_order_id, 'ORDER_DISPATCHED',
    'Order Dispatched: ' || v_order.order_number,
    'Shipped via ' || COALESCE(NULLIF(trim(p_custom_courier_name), ''), trim(p_courier_company)) || '. AWB: ' || trim(p_awb_number)
  );

  RETURN v_shipment;
END;
$$;

-- 10. Customer Delivery Confirmation (1-5 photos, no waiver language, never auto-delivered)
CREATE OR REPLACE FUNCTION public.submit_delivery_confirmation(
  p_order_id uuid,
  p_received_date date,
  p_remarks text,
  p_image_paths text[]
)
RETURNS public.delivery_confirmations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer_id uuid := auth.uid();
  v_order public.orders;
  v_prev public.order_status;
  v_seq integer;
  v_conf public.delivery_confirmations;
  v_img text;
  v_idx integer := 0;
BEGIN
  IF v_customer_id IS NULL THEN RAISE EXCEPTION 'AUTHENTICATION_REQUIRED'; END IF;
  IF p_image_paths IS NULL OR array_length(p_image_paths, 1) < 1 OR array_length(p_image_paths, 1) > 5 THEN
    RAISE EXCEPTION 'DELIVERY_PHOTOS_1_TO_5_REQUIRED';
  END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF v_order.customer_id <> v_customer_id THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF v_order.status NOT IN ('DISPATCHED', 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED') THEN
    RAISE EXCEPTION 'INVALID_STATUS_FOR_DELIVERY_CONFIRMATION_%', v_order.status;
  END IF;

  v_prev := v_order.status;
  SELECT COALESCE(MAX(submission_sequence), 0) + 1 INTO v_seq
  FROM public.delivery_confirmations
  WHERE order_id = p_order_id;

  INSERT INTO public.delivery_confirmations (
    order_id, customer_id, submission_sequence, received_date, remarks, confirmed_receipt, review_status
  ) VALUES (
    p_order_id, v_customer_id, v_seq, p_received_date, COALESCE(p_remarks, ''), true, 'PENDING'
  ) RETURNING * INTO v_conf;

  FOREACH v_img IN ARRAY p_image_paths
  LOOP
    INSERT INTO public.delivery_confirmation_images (delivery_confirmation_id, order_id, storage_path, sort_order)
    VALUES (v_conf.id, p_order_id, v_img, v_idx);
    v_idx := v_idx + 1;
  END LOOP;

  UPDATE public.orders
  SET status = 'DELIVERY_VERIFICATION_PENDING',
      delivery_verification_status = 'PENDING_REVIEW',
      updated_at = now()
  WHERE id = p_order_id;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES (p_order_id, v_prev, 'DELIVERY_VERIFICATION_PENDING', v_customer_id, 'customer', 'customer_web', 'Customer submitted delivery confirmation & photos');

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES
    (v_customer_id, 'customer', p_order_id, 'DELIVERY_PROOF_SUBMITTED', 'Delivery Proof Submitted: ' || v_order.order_number, 'Seller will review your received product photos.'),
    (NULL, 'seller_admin', p_order_id, 'DELIVERY_CONFIRMATION_RECEIVED', 'Delivery Verification Needed: ' || v_order.order_number, 'Customer uploaded received-product photos for review.');

  RETURN v_conf;
END;
$$;

-- 11. Seller Delivery Verification (Verify, Need More, Manual Delivered, Investigation)
CREATE OR REPLACE FUNCTION public.verify_delivery(
  p_order_id uuid,
  p_decision public.delivery_decision,
  p_delivery_confirmation_id uuid DEFAULT NULL,
  p_verification_source text DEFAULT 'CUSTOMER_CONFIRMATION',
  p_confirmed_delivery_date date DEFAULT NULL,
  p_supporting_evidence_path text DEFAULT NULL,
  p_reason_or_remarks text DEFAULT '',
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_order public.orders;
  v_prev public.order_status;
  v_next public.order_status;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;

  v_prev := v_order.status;

  IF p_decision = 'VERIFIED' THEN
    IF v_order.status <> 'DELIVERY_VERIFICATION_PENDING' THEN
      RAISE EXCEPTION 'INVALID_STATUS_FOR_DELIVERY_VERIFY_%', v_order.status;
    END IF;
    v_next := 'DELIVERED';
    IF p_delivery_confirmation_id IS NOT NULL THEN
      UPDATE public.delivery_confirmations SET review_status = 'VERIFIED' WHERE id = p_delivery_confirmation_id;
    END IF;
  ELSIF p_decision = 'MANUAL_DELIVERED' THEN
    IF v_order.status NOT IN ('DISPATCHED', 'DELIVERY_VERIFICATION_PENDING', 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED', 'DELIVERY_INVESTIGATION') THEN
      RAISE EXCEPTION 'INVALID_STATUS_FOR_MANUAL_DELIVERY_%', v_order.status;
    END IF;
    IF COALESCE(trim(p_verification_source), '') = '' OR p_confirmed_delivery_date IS NULL OR COALESCE(trim(p_reason_or_remarks), '') = '' THEN
      RAISE EXCEPTION 'MANUAL_DELIVERY_FIELDS_REQUIRED';
    END IF;
    v_next := 'DELIVERED';
  ELSIF p_decision = 'NEED_MORE_VERIFICATION' THEN
    IF v_order.status <> 'DELIVERY_VERIFICATION_PENDING' THEN
      RAISE EXCEPTION 'INVALID_STATUS_FOR_MORE_DELIVERY_VERIFY_%', v_order.status;
    END IF;
    IF COALESCE(trim(p_reason_or_remarks), '') = '' THEN
      RAISE EXCEPTION 'REASON_REQUIRED';
    END IF;
    v_next := 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED';
    IF p_delivery_confirmation_id IS NOT NULL THEN
      UPDATE public.delivery_confirmations SET review_status = 'NEED_MORE_VERIFICATION' WHERE id = p_delivery_confirmation_id;
    END IF;
  ELSE
    -- INVESTIGATION
    IF COALESCE(trim(p_reason_or_remarks), '') = '' THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
    v_next := 'DELIVERY_INVESTIGATION';
  END IF;

  INSERT INTO public.delivery_verifications (
    order_id, delivery_confirmation_id, decision, verification_source,
    confirmed_delivery_date, supporting_evidence_path, reason_or_remarks,
    seller_id, source_interface
  ) VALUES (
    p_order_id, p_delivery_confirmation_id, p_decision, COALESCE(NULLIF(trim(p_verification_source), ''), 'CUSTOMER_CONFIRMATION'),
    COALESCE(p_confirmed_delivery_date, CURRENT_DATE), p_supporting_evidence_path, COALESCE(trim(p_reason_or_remarks), ''),
    v_seller_id, p_source_interface
  );

  UPDATE public.orders
  SET status = v_next,
      fulfillment_status = CASE WHEN v_next = 'DELIVERED' THEN 'DELIVERED'::public.fulfillment_state ELSE fulfillment_status END,
      delivery_verification_status = CASE
        WHEN v_next = 'DELIVERED' THEN 'VERIFIED'::public.delivery_verification_state
        WHEN v_next = 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED' THEN 'ADDITIONAL_VERIFICATION_REQUIRED'::public.delivery_verification_state
        ELSE 'INVESTIGATION'::public.delivery_verification_state
      END,
      delivered_at = CASE WHEN v_next = 'DELIVERED' THEN COALESCE(p_confirmed_delivery_date::timestamptz, now()) ELSE delivered_at END,
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES (p_order_id, v_prev, v_next, v_seller_id, 'seller_admin', p_source_interface, COALESCE(NULLIF(trim(p_reason_or_remarks), ''), p_decision::text));

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface, details)
  VALUES (v_seller_id, 'seller_admin', 'DELIVERY_' || p_decision::text, 'order', p_order_id::text, p_source_interface, jsonb_build_object('source', p_verification_source));

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES (
    v_order.customer_id, 'customer', p_order_id,
    CASE WHEN v_next = 'DELIVERED' THEN 'ORDER_DELIVERED'
         WHEN v_next = 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED' THEN 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED'
         ELSE 'DELIVERY_INVESTIGATION' END,
    CASE WHEN v_next = 'DELIVERED' THEN 'Order Delivered: ' || v_order.order_number
         ELSE 'Delivery Update: ' || v_order.order_number END,
    CASE WHEN v_next = 'DELIVERED' THEN 'Your order delivery has been verified. Thank you for shopping with INDIABIZZ.'
         ELSE COALESCE(NULLIF(trim(p_reason_or_remarks), ''), 'Please check your order details.') END
  );

  RETURN v_order;
END;
$$;

-- 12. Adjust Inventory (Seller manual adjustment with strict non-negative & reservation checks)
CREATE OR REPLACE FUNCTION public.adjust_inventory(
  p_variant_id uuid,
  p_delta integer,
  p_reason text,
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.inventory
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_inv public.inventory;
  v_new_physical integer;
  v_sku text;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;
  IF p_delta = 0 THEN RAISE EXCEPTION 'ZERO_DELTA'; END IF;
  IF COALESCE(trim(p_reason), '') = '' THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;

  SELECT * INTO v_inv FROM public.inventory WHERE variant_id = p_variant_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVENTORY_NOT_FOUND'; END IF;

  v_new_physical := v_inv.physical_stock + p_delta;
  IF v_new_physical < 0 OR v_new_physical < v_inv.reserved_stock THEN
    RAISE EXCEPTION 'CANNOT_REDUCE_BELOW_RESERVED_OR_ZERO';
  END IF;

  UPDATE public.inventory
  SET physical_stock = v_new_physical, updated_at = now()
  WHERE variant_id = p_variant_id
  RETURNING * INTO v_inv;

  INSERT INTO public.inventory_movements (
    variant_id, order_id, movement_type, quantity_delta,
    physical_after, reserved_after, reason, actor_id, source_interface
  ) VALUES (
    p_variant_id, NULL, CASE WHEN p_delta > 0 THEN 'ADJUST_IN'::public.inventory_movement_type ELSE 'ADJUST_OUT'::public.inventory_movement_type END,
    p_delta, v_inv.physical_stock, v_inv.reserved_stock, trim(p_reason), v_seller_id, p_source_interface
  );

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface, details)
  VALUES (v_seller_id, 'seller_admin', 'ADJUST_INVENTORY', 'variant', p_variant_id::text, p_source_interface, jsonb_build_object('delta', p_delta, 'reason', trim(p_reason)));

  IF v_inv.available_stock <= v_inv.low_stock_threshold THEN
    SELECT sku INTO v_sku FROM public.product_variants WHERE id = p_variant_id;
    INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
    VALUES (NULL, 'seller_admin', NULL, 'LOW_STOCK_ALERT', 'Low Stock Alert: ' || COALESCE(v_sku, p_variant_id::text), 'Available stock is now ' || v_inv.available_stock || ' units.');
  END IF;

  RETURN v_inv;
END;
$$;

-- 13. Safe Event-Driven Payment Expiry RPC (NEVER expires orders with submitted payment proof)
CREATE OR REPLACE FUNCTION public.expire_unpaid_requests()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req RECORD;
  v_count integer := 0;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_active_seller() THEN
    RAISE EXCEPTION 'UNAUTHORIZED_SELLER';
  END IF;

  FOR v_req IN
    SELECT pr.id, pr.order_id
    FROM public.payment_requests pr
    JOIN public.orders o ON o.id = pr.order_id
    WHERE pr.status = 'ACTIVE'
      AND pr.expires_at < now()
      AND o.status = 'AWAITING_PAYMENT'
      AND NOT EXISTS (
        SELECT 1 FROM public.payment_submissions ps
        WHERE ps.order_id = o.id AND ps.review_status IN ('PENDING', 'VERIFIED', 'NEED_MORE_VERIFICATION')
      )
    FOR UPDATE OF pr, o
  LOOP
    UPDATE public.payment_requests SET status = 'EXPIRED', updated_at = now() WHERE id = v_req.id;
    PERFORM public._release_order_reservations(v_req.order_id, NULL, 'Released due to unpaid payment request expiry', 'system');

    UPDATE public.orders
    SET status = 'PAYMENT_EXPIRED', payment_status = 'EXPIRED', updated_at = now()
    WHERE id = v_req.order_id;

    INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
    VALUES (v_req.order_id, 'AWAITING_PAYMENT', 'PAYMENT_EXPIRED', NULL, 'system', 'system', 'Payment request expired without submitted payment proof');

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 14. Server-Aggregated Seller Dashboard Metrics (No 1,000-row limit!)
CREATE OR REPLACE FUNCTION public.get_seller_dashboard_metrics(
  p_start timestamptz DEFAULT NULL,
  p_end timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start timestamptz := COALESCE(p_start, '-infinity'::timestamptz);
  v_end timestamptz := COALESCE(p_end, 'infinity'::timestamptz);
  v_result jsonb;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;

  SELECT jsonb_build_object(
    'total_orders', COUNT(*) FILTER (WHERE created_at BETWEEN v_start AND v_end),
    'new_orders', COUNT(*) FILTER (WHERE status = 'ORDER_PLACED' AND created_at BETWEEN v_start AND v_end),
    'accepted_orders', COUNT(*) FILTER (WHERE status = 'ORDER_ACCEPTED' AND created_at BETWEEN v_start AND v_end),
    'awaiting_payment', COUNT(*) FILTER (WHERE status = 'AWAITING_PAYMENT' AND created_at BETWEEN v_start AND v_end),
    'payment_verification_pending', COUNT(*) FILTER (WHERE status = 'PAYMENT_UNDER_VERIFICATION' AND created_at BETWEEN v_start AND v_end),
    'additional_payment_verification_required', COUNT(*) FILTER (WHERE status = 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED' AND created_at BETWEEN v_start AND v_end),
    'ready_to_dispatch', COUNT(*) FILTER (WHERE status = 'READY_TO_DISPATCH' AND created_at BETWEEN v_start AND v_end),
    'dispatched_orders', COUNT(*) FILTER (WHERE status = 'DISPATCHED' AND created_at BETWEEN v_start AND v_end),
    'delivery_verification_pending', COUNT(*) FILTER (WHERE status = 'DELIVERY_VERIFICATION_PENDING' AND created_at BETWEEN v_start AND v_end),
    'additional_delivery_verification_required', COUNT(*) FILTER (WHERE status = 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED' AND created_at BETWEEN v_start AND v_end),
    'delivered_orders', COUNT(*) FILTER (WHERE status = 'DELIVERED' AND created_at BETWEEN v_start AND v_end),
    'rejected_orders', COUNT(*) FILTER (WHERE status = 'ORDER_REJECTED' AND created_at BETWEEN v_start AND v_end),
    'delivered_order_value_paise', COALESCE(SUM(total_paise) FILTER (WHERE status = 'DELIVERED' AND created_at BETWEEN v_start AND v_end), 0),
    'verified_sales_paise', (
      SELECT COALESCE(SUM(pv.verified_amount_paise), 0)
      FROM public.payment_verifications pv
      WHERE pv.decision = 'VERIFIED' AND pv.created_at BETWEEN v_start AND v_end
    ),
    'total_customers', (
      SELECT COUNT(*) FROM public.user_roles ur WHERE ur.role = 'customer' AND ur.is_active = true
    ),
    'total_products', (
      SELECT COUNT(*) FROM public.products p WHERE p.is_archived = false
    ),
    'low_stock_products', (
      SELECT COUNT(*) FROM public.inventory inv
      JOIN public.product_variants pv ON pv.id = inv.variant_id
      JOIN public.products p ON p.id = pv.product_id
      WHERE pv.is_active = true AND pv.is_archived = false AND p.is_archived = false
        AND inv.available_stock <= inv.low_stock_threshold
    )
  ) INTO v_result
  FROM public.orders;

  RETURN v_result;
END;
$$;

-- 15. Sales Chart & Report Aggregation (Asia/Kolkata timezone, verified payments only)
CREATE OR REPLACE FUNCTION public.get_sales_report(
  p_start timestamptz,
  p_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_daily jsonb;
  v_by_category jsonb;
  v_by_product jsonb;
  v_summary jsonb;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(d) ORDER BY d.day), '[]'::jsonb)
  INTO v_daily
  FROM (
    SELECT
      to_char(pv.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
      COUNT(DISTINCT pv.order_id) AS verified_orders_count,
      COALESCE(SUM(pv.verified_amount_paise), 0) AS verified_sales_paise
    FROM public.payment_verifications pv
    WHERE pv.decision = 'VERIFIED' AND pv.created_at BETWEEN p_start AND p_end
    GROUP BY 1
  ) d;

  SELECT COALESCE(jsonb_agg(row_to_json(c) ORDER BY c.revenue_paise DESC), '[]'::jsonb)
  INTO v_by_category
  FROM (
    SELECT
      cat.name AS category_name,
      SUM(oi.quantity) AS units_sold,
      SUM(oi.line_total_paise + oi.line_tax_paise) AS revenue_paise
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    JOIN public.products p ON p.id = oi.product_id
    JOIN public.categories cat ON cat.id = p.category_id
    WHERE o.payment_status = 'VERIFIED' AND o.payment_verified_at BETWEEN p_start AND p_end
    GROUP BY cat.name
  ) c;

  SELECT COALESCE(jsonb_agg(row_to_json(pr) ORDER BY pr.revenue_paise DESC), '[]'::jsonb)
  INTO v_by_product
  FROM (
    SELECT
      oi.product_id,
      oi.product_name,
      oi.sku,
      SUM(oi.quantity) AS units_sold,
      SUM(oi.line_total_paise + oi.line_tax_paise) AS revenue_paise
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.payment_status = 'VERIFIED' AND o.payment_verified_at BETWEEN p_start AND p_end
    GROUP BY oi.product_id, oi.product_name, oi.sku
    LIMIT 100
  ) pr;

  SELECT jsonb_build_object(
    'total_orders', COUNT(*) FILTER (WHERE created_at BETWEEN p_start AND p_end),
    'verified_payments_count', (SELECT COUNT(*) FROM public.payment_verifications pv WHERE pv.decision = 'VERIFIED' AND pv.created_at BETWEEN p_start AND p_end),
    'verified_sales_paise', (SELECT COALESCE(SUM(pv.verified_amount_paise), 0) FROM public.payment_verifications pv WHERE pv.decision = 'VERIFIED' AND pv.created_at BETWEEN p_start AND p_end),
    'pending_payments_count', COUNT(*) FILTER (WHERE status IN ('AWAITING_PAYMENT', 'PAYMENT_UNDER_VERIFICATION', 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED') AND created_at BETWEEN p_start AND v_end_or_now(p_end)),
    'dispatched_count', COUNT(*) FILTER (WHERE dispatched_at BETWEEN p_start AND p_end),
    'delivered_count', COUNT(*) FILTER (WHERE delivered_at BETWEEN p_start AND p_end),
    'delivered_order_value_paise', COALESCE(SUM(total_paise) FILTER (WHERE status = 'DELIVERED' AND delivered_at BETWEEN p_start AND p_end), 0)
  ) INTO v_summary
  FROM public.orders;

  RETURN jsonb_build_object(
    'summary', v_summary,
    'daily', v_daily,
    'by_category', v_by_category,
    'by_product', v_by_product
  );
END;
$$;


-- === 0006_realtime_and_triggers.sql ===
-- ============================================================================
-- INDIABIZZ E-COMMERCE ECOSYSTEM - 0006: Triggers, Auth Bootstrap & Realtime
-- ============================================================================

-- Helper used in report query
CREATE OR REPLACE FUNCTION public.v_end_or_now(p_end timestamptz)
RETURNS timestamptz
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT COALESCE(p_end, now());
$$;

-- Updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'user_roles', 'addresses', 'categories', 'products',
    'product_variants', 'inventory', 'carts', 'cart_items', 'coupons',
    'orders', 'payment_requests', 'shipments', 'notification_devices',
    'banners', 'store_settings', 'payment_settings'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%I;', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', t, t);
  END LOOP;
END $$;

-- Secure New User Bootstrap:
-- Always assigns role = 'customer' ONLY. Never grants 'seller_admin' from client signups!
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NEW.raw_user_meta_data ->> 'phone'
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role, is_active)
  VALUES (NEW.id, 'customer', true)
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.carts (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Enable Supabase Realtime selectively on synchronized operational tables
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.inventory;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_submissions;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.delivery_confirmations;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- === 0007_platform_enhancements.sql ===
-- ============================================================================
-- INDIABIZZ E-COMMERCE PLATFORM - 0007: Unified Platform, Bulk Import & Inventory Enhancements
-- Purely additive, safe migration (never drops existing tables or records).
-- ============================================================================

-- 1. Sequence for sequential IND-YYYY-000001 order numbers (no pgcrypto dependency)
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START WITH 1 INCREMENT BY 1;

-- 2. Additional fields on addresses
ALTER TABLE public.addresses
  ADD COLUMN IF NOT EXISTS alternate_mobile_number text,
  ADD COLUMN IF NOT EXISTS district text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS address_type text NOT NULL DEFAULT 'Home';

-- 3. Additional fields on products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS short_description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS weight_grams integer NOT NULL DEFAULT 0 CHECK (weight_grams >= 0),
  ADD COLUMN IF NOT EXISTS shipping_charge_paise bigint NOT NULL DEFAULT 0 CHECK (shipping_charge_paise >= 0),
  ADD COLUMN IF NOT EXISTS is_trending boolean NOT NULL DEFAULT false;

-- 4. Additional fields on inventory
ALTER TABLE public.inventory
  ADD COLUMN IF NOT EXISTS sold_quantity integer NOT NULL DEFAULT 0 CHECK (sold_quantity >= 0),
  ADD COLUMN IF NOT EXISTS damaged_stock integer NOT NULL DEFAULT 0 CHECK (damaged_stock >= 0);

-- 5. Additional fields on coupons & banners & store_settings & notification_devices
ALTER TABLE public.coupons
  ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL;

ALTER TABLE public.banners
  ADD COLUMN IF NOT EXISTS mobile_image_url text,
  ADD COLUMN IF NOT EXISTS target_type text NOT NULL DEFAULT 'url',
  ADD COLUMN IF NOT EXISTS target_id uuid;

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS whatsapp_number text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS default_low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (default_low_stock_threshold >= 0),
  ADD COLUMN IF NOT EXISTS social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS whatsapp_notifications_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.notification_devices
  ADD COLUMN IF NOT EXISTS endpoint text,
  ADD COLUMN IF NOT EXISTS p256dh text,
  ADD COLUMN IF NOT EXISTS auth text;

-- 6. Bulk Import Jobs & Records
CREATE TABLE IF NOT EXISTS public.bulk_import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  file_name text NOT NULL,
  import_mode text NOT NULL CHECK (import_mode IN ('CREATE_ONLY', 'UPDATE_BY_SKU', 'CREATE_AND_UPDATE')),
  publish_mode text NOT NULL DEFAULT 'PUBLISH' CHECK (publish_mode IN ('DRAFT', 'PUBLISH')),
  status text NOT NULL DEFAULT 'PROCESSING' CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED')),
  total_records integer NOT NULL DEFAULT 0,
  valid_records integer NOT NULL DEFAULT 0,
  invalid_records integer NOT NULL DEFAULT 0,
  processed_records integer NOT NULL DEFAULT 0,
  succeeded_records integer NOT NULL DEFAULT 0,
  failed_records integer NOT NULL DEFAULT 0,
  images_matched integer NOT NULL DEFAULT 0,
  images_missing integer NOT NULL DEFAULT 0,
  error_summary jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bulk_import_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES public.bulk_import_jobs(id) ON DELETE CASCADE,
  row_number integer NOT NULL,
  sku text NOT NULL,
  status text NOT NULL CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED', 'SKIPPED')),
  error_message text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bulk_import_records_job ON public.bulk_import_records (job_id, row_number);

ALTER TABLE public.bulk_import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bulk_import_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bulk_import_jobs_seller_all" ON public.bulk_import_jobs;
CREATE POLICY "bulk_import_jobs_seller_all" ON public.bulk_import_jobs
  FOR ALL USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

DROP POLICY IF EXISTS "bulk_import_records_seller_all" ON public.bulk_import_records;
CREATE POLICY "bulk_import_records_seller_all" ON public.bulk_import_records
  FOR ALL USING (public.is_active_seller()) WITH CHECK (public.is_active_seller());

-- 7. Temporary bulk import storage bucket (private, seller-only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('temp-bulk-imports', 'temp-bulk-imports', false, 52428800, ARRAY['text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "temp_bulk_imports_seller_all" ON storage.objects;
CREATE POLICY "temp_bulk_imports_seller_all" ON storage.objects
  FOR ALL USING (bucket_id = 'temp-bulk-imports' AND public.is_active_seller())
  WITH CHECK (bucket_id = 'temp-bulk-imports' AND public.is_active_seller());

-- 8. Fix place_order (remove gen_random_bytes schema dependency, generate IND-YYYY-000001)
CREATE OR REPLACE FUNCTION public.place_order(
  p_idempotency_key text,
  p_items jsonb,
  p_shipping_address jsonb,
  p_coupon_code text DEFAULT NULL,
  p_customer_notes text DEFAULT NULL,
  p_clear_cart boolean DEFAULT true
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_existing public.orders;
  v_order public.orders;
  v_item jsonb;
  v_variant RECORD;
  v_qty integer;
  v_subtotal_paise bigint := 0;
  v_tax_paise bigint := 0;
  v_discount_paise bigint := 0;
  v_shipping_paise bigint := 0;
  v_product_shipping_paise bigint := 0;
  v_total_paise bigint := 0;
  v_line_total bigint;
  v_line_tax bigint;
  v_coupon public.coupons%ROWTYPE;
  v_user_redemptions integer;
  v_store RECORD;
  v_order_number text;
  v_seq bigint;
  v_primary_img text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY';
  END IF;

  SELECT * INTO v_existing
  FROM public.orders
  WHERE customer_id = v_user_id AND idempotency_key = trim(p_idempotency_key);
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'EMPTY_ORDER_ITEMS';
  END IF;

  IF COALESCE(trim(p_shipping_address->>'recipient_name'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'mobile_number'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'door_number'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'street'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'city'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'state'), '') = ''
     OR COALESCE(trim(p_shipping_address->>'pincode'), '') !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'INVALID_SHIPPING_ADDRESS';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::integer;
    IF v_qty IS NULL OR v_qty <= 0 OR v_qty > 100 THEN
      RAISE EXCEPTION 'INVALID_ITEM_QUANTITY';
    END IF;

    SELECT
      pv.id AS variant_id, pv.product_id, pv.sku, pv.colour, pv.size, pv.attributes,
      pv.mrp_paise, pv.selling_price_paise, pv.is_active AS v_active, pv.is_archived AS v_archived,
      p.name AS product_name, p.brand, p.gst_rate_bps, p.hsn_code, p.shipping_charge_paise,
      p.is_active AS p_active, p.is_archived AS p_archived,
      inv.available_stock
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    JOIN public.inventory inv ON inv.variant_id = pv.id
    WHERE pv.id = (v_item->>'variant_id')::uuid;

    IF NOT FOUND OR NOT v_variant.v_active OR v_variant.v_archived OR NOT v_variant.p_active OR v_variant.p_archived THEN
      RAISE EXCEPTION 'PRODUCT_UNAVAILABLE';
    END IF;

    IF v_variant.available_stock < v_qty THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%', v_variant.sku;
    END IF;

    v_line_total := v_variant.selling_price_paise * v_qty;
    v_line_tax := (v_line_total * v_variant.gst_rate_bps) / 10000;
    v_subtotal_paise := v_subtotal_paise + v_line_total;
    v_tax_paise := v_tax_paise + v_line_tax;
    v_product_shipping_paise := GREATEST(v_product_shipping_paise, COALESCE(v_variant.shipping_charge_paise, 0));
  END LOOP;

  IF p_coupon_code IS NOT NULL AND trim(p_coupon_code) <> '' THEN
    SELECT * INTO v_coupon
    FROM public.coupons
    WHERE upper(code) = upper(trim(p_coupon_code))
      AND is_active = true
      AND starts_at <= now()
      AND (expires_at IS NULL OR expires_at >= now())
    FOR UPDATE;

    IF NOT FOUND OR v_coupon.id IS NULL THEN
      RAISE EXCEPTION 'INVALID_OR_EXPIRED_COUPON';
    END IF;
    IF v_subtotal_paise < v_coupon.min_order_paise THEN
      RAISE EXCEPTION 'COUPON_MIN_ORDER_NOT_MET';
    END IF;
    IF v_coupon.usage_limit IS NOT NULL AND v_coupon.used_count >= v_coupon.usage_limit THEN
      RAISE EXCEPTION 'COUPON_USAGE_LIMIT_REACHED';
    END IF;

    SELECT COUNT(*) INTO v_user_redemptions
    FROM public.coupon_redemptions
    WHERE coupon_id = v_coupon.id AND user_id = v_user_id;
    IF v_user_redemptions >= v_coupon.per_user_limit THEN
      RAISE EXCEPTION 'COUPON_USER_LIMIT_REACHED';
    END IF;

    IF v_coupon.discount_type = 'PERCENTAGE' THEN
      v_discount_paise := (v_subtotal_paise * v_coupon.discount_value) / 100;
      IF v_coupon.max_discount_paise IS NOT NULL AND v_discount_paise > v_coupon.max_discount_paise THEN
        v_discount_paise := v_coupon.max_discount_paise;
      END IF;
    ELSE
      v_discount_paise := LEAST(v_subtotal_paise, v_coupon.discount_value::bigint);
    END IF;
  END IF;

  SELECT * INTO v_store FROM public.store_settings WHERE id = 1;
  IF v_store.free_shipping_threshold_paise > 0 AND (v_subtotal_paise - v_discount_paise) >= v_store.free_shipping_threshold_paise THEN
    v_shipping_paise := 0;
  ELSE
    v_shipping_paise := GREATEST(COALESCE(v_store.default_shipping_paise, 0), v_product_shipping_paise);
  END IF;

  v_total_paise := GREATEST(0, v_subtotal_paise - v_discount_paise + v_shipping_paise + v_tax_paise);
  v_seq := nextval('public.order_number_seq');
  v_order_number := 'IND-' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || lpad(v_seq::text, 6, '0');

  INSERT INTO public.orders (
    order_number, customer_id, idempotency_key,
    status, payment_status, fulfillment_status, delivery_verification_status,
    subtotal_paise, discount_paise, shipping_paise, tax_paise, total_paise,
    coupon_code, coupon_snapshot, shipping_address_snapshot, customer_notes
  ) VALUES (
    v_order_number, v_user_id, trim(p_idempotency_key),
    'ORDER_PLACED', 'NOT_INITIATED', 'PENDING_ACCEPTANCE', 'NOT_STARTED',
    v_subtotal_paise, v_discount_paise, v_shipping_paise, v_tax_paise, v_total_paise,
    CASE WHEN v_coupon.id IS NOT NULL THEN v_coupon.code ELSE NULL END,
    CASE WHEN v_coupon.id IS NOT NULL THEN to_jsonb(v_coupon) ELSE NULL END,
    p_shipping_address, p_customer_notes
  ) RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item->>'quantity')::integer;
    SELECT
      pv.id AS variant_id, pv.product_id, pv.sku, pv.colour, pv.size, pv.attributes,
      pv.mrp_paise, pv.selling_price_paise, p.name AS product_name, p.brand, p.gst_rate_bps, p.hsn_code
    INTO v_variant
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = (v_item->>'variant_id')::uuid;

    SELECT public_url INTO v_primary_img
    FROM public.product_images
    WHERE product_id = v_variant.product_id
    ORDER BY is_primary DESC, sort_order ASC
    LIMIT 1;

    v_line_total := v_variant.selling_price_paise * v_qty;
    v_line_tax := (v_line_total * v_variant.gst_rate_bps) / 10000;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, product_name, brand, sku,
      colour, size, variant_attributes, image_url, hsn_code, gst_rate_bps,
      quantity, mrp_paise, unit_price_paise, line_tax_paise, line_total_paise
    ) VALUES (
      v_order.id, v_variant.product_id, v_variant.variant_id, v_variant.product_name, v_variant.brand, v_variant.sku,
      v_variant.colour, v_variant.size, v_variant.attributes, v_primary_img, v_variant.hsn_code, v_variant.gst_rate_bps,
      v_qty, v_variant.mrp_paise, v_variant.selling_price_paise, v_line_tax, v_line_total
    );
  END LOOP;

  IF v_coupon.id IS NOT NULL THEN
    INSERT INTO public.coupon_redemptions (coupon_id, order_id, user_id, discount_paise)
    VALUES (v_coupon.id, v_order.id, v_user_id, v_discount_paise);
    UPDATE public.coupons SET used_count = used_count + 1, updated_at = now() WHERE id = v_coupon.id;
  END IF;

  IF p_clear_cart THEN
    DELETE FROM public.cart_items ci USING public.carts c WHERE ci.cart_id = c.id AND c.user_id = v_user_id;
    UPDATE public.carts SET coupon_code = NULL, updated_at = now() WHERE user_id = v_user_id;
  END IF;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES (v_order.id, NULL, 'ORDER_PLACED', v_user_id, 'customer', 'customer_web', 'Order placed by customer');

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES
    (v_user_id, 'customer', v_order.id, 'ORDER_PLACED', 'Order Placed: ' || v_order.order_number, 'Your order has been placed successfully. Please wait for seller confirmation and payment instructions.'),
    (NULL, 'seller_admin', v_order.id, 'NEW_ORDER', 'New Order Received: ' || v_order.order_number, 'A customer placed a new order awaiting approval.');

  RETURN v_order;
END;
$$;

-- 9. Update verify_payment_and_commit_stock & dispatch_order so stock deduction finalizes on dispatch
CREATE OR REPLACE FUNCTION public.verify_payment_and_commit_stock(
  p_order_id uuid,
  p_submission_id uuid,
  p_bank_credit_confirmed boolean,
  p_verified_utr text,
  p_verified_amount_paise bigint,
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_order public.orders;
  v_sub public.payment_submissions;
  v_prev public.order_status;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;
  IF NOT p_bank_credit_confirmed THEN RAISE EXCEPTION 'BANK_CREDIT_CONFIRMATION_REQUIRED'; END IF;
  IF COALESCE(trim(p_verified_utr), '') = '' THEN RAISE EXCEPTION 'VERIFIED_UTR_REQUIRED'; END IF;
  IF p_verified_amount_paise IS NULL OR p_verified_amount_paise <= 0 THEN RAISE EXCEPTION 'INVALID_VERIFIED_AMOUNT'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF v_order.status NOT IN ('PAYMENT_UNDER_VERIFICATION', 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED') THEN
    RAISE EXCEPTION 'INVALID_STATUS_FOR_PAYMENT_VERIFICATION_%', v_order.status;
  END IF;
  IF EXISTS (SELECT 1 FROM public.payment_verifications WHERE order_id = p_order_id AND decision = 'VERIFIED') THEN
    RAISE EXCEPTION 'PAYMENT_ALREADY_VERIFIED';
  END IF;

  SELECT * INTO v_sub FROM public.payment_submissions WHERE id = p_submission_id AND order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUBMISSION_NOT_FOUND'; END IF;

  v_prev := v_order.status;

  INSERT INTO public.payment_verifications (
    order_id, submission_id, decision, verified_utr, verified_amount_paise,
    bank_credit_confirmed, reason, seller_id, source_interface
  ) VALUES (
    p_order_id, p_submission_id, 'VERIFIED', upper(trim(p_verified_utr)), p_verified_amount_paise,
    true, 'Seller confirmed actual bank credit', v_seller_id, p_source_interface
  );

  UPDATE public.payment_submissions SET review_status = 'VERIFIED' WHERE id = p_submission_id;
  UPDATE public.payment_requests SET status = 'VERIFIED', updated_at = now() WHERE id = v_sub.payment_request_id;

  UPDATE public.orders
  SET status = 'READY_TO_DISPATCH',
      payment_status = 'VERIFIED',
      fulfillment_status = 'READY_TO_DISPATCH',
      payment_verified_at = now(),
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason)
  VALUES
    (p_order_id, v_prev, 'PAYMENT_VERIFIED', v_seller_id, 'seller_admin', p_source_interface, 'Payment verified (UTR: ' || upper(trim(p_verified_utr)) || ')'),
    (p_order_id, 'PAYMENT_VERIFIED', 'READY_TO_DISPATCH', v_seller_id, 'seller_admin', p_source_interface, 'Ready to dispatch');

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface, details)
  VALUES (v_seller_id, 'seller_admin', 'VERIFY_PAYMENT', 'order', p_order_id::text, p_source_interface,
    jsonb_build_object('verified_utr', upper(trim(p_verified_utr)), 'verified_amount_paise', p_verified_amount_paise));

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES (v_order.customer_id, 'customer', p_order_id, 'PAYMENT_VERIFIED', 'Payment Verified: ' || v_order.order_number, 'Your payment is verified and your order is ready to dispatch.');

  RETURN v_order;
END;
$$;

CREATE OR REPLACE FUNCTION public.dispatch_order(
  p_order_id uuid,
  p_courier_company text,
  p_custom_courier_name text,
  p_awb_number text,
  p_dispatch_date date,
  p_expected_delivery_date date DEFAULT NULL,
  p_tracking_url text DEFAULT NULL,
  p_courier_receipt_path text DEFAULT NULL,
  p_remarks text DEFAULT '',
  p_source_interface public.interface_source DEFAULT 'seller_web'
)
RETURNS public.shipments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seller_id uuid := auth.uid();
  v_order public.orders;
  v_shipment public.shipments;
  v_res RECORD;
  v_inv RECORD;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;
  IF COALESCE(trim(p_courier_company), '') = '' THEN RAISE EXCEPTION 'COURIER_REQUIRED'; END IF;
  IF COALESCE(trim(p_awb_number), '') = '' THEN RAISE EXCEPTION 'AWB_REQUIRED'; END IF;

  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
  IF v_order.status <> 'READY_TO_DISPATCH' OR v_order.payment_status <> 'VERIFIED' THEN
    RAISE EXCEPTION 'ORDER_NOT_PAYMENT_VERIFIED_FOR_DISPATCH';
  END IF;

  -- Finalize stock deduction at dispatch (commit ACTIVE reservation exactly once)
  FOR v_res IN
    SELECT id, variant_id, quantity
    FROM public.inventory_reservations
    WHERE order_id = p_order_id AND status = 'ACTIVE'
    ORDER BY variant_id
    FOR UPDATE
  LOOP
    SELECT physical_stock, reserved_stock INTO v_inv
    FROM public.inventory WHERE variant_id = v_res.variant_id FOR UPDATE;

    IF v_inv.physical_stock < v_res.quantity OR v_inv.reserved_stock < v_res.quantity THEN
      RAISE EXCEPTION 'INVENTORY_COMMIT_CONSTRAINT_FAILED';
    END IF;

    UPDATE public.inventory
    SET physical_stock = physical_stock - v_res.quantity,
        reserved_stock = reserved_stock - v_res.quantity,
        sold_quantity = sold_quantity + v_res.quantity,
        updated_at = now()
    WHERE variant_id = v_res.variant_id;

    UPDATE public.inventory_reservations
    SET status = 'COMMITTED', committed_at = now()
    WHERE id = v_res.id;

    INSERT INTO public.inventory_movements (
      variant_id, order_id, movement_type, quantity_delta,
      physical_after, reserved_after, reason, actor_id, source_interface
    ) VALUES (
      v_res.variant_id, p_order_id, 'COMMIT', -v_res.quantity,
      v_inv.physical_stock - v_res.quantity, v_inv.reserved_stock - v_res.quantity,
      'Finalized stock deduction on courier dispatch', v_seller_id, p_source_interface
    );
  END LOOP;

  INSERT INTO public.shipments (
    order_id, courier_company, custom_courier_name, awb_number,
    dispatch_date, expected_delivery_date, tracking_url, courier_receipt_path,
    remarks, dispatched_by, source_interface
  ) VALUES (
    p_order_id, trim(p_courier_company), NULLIF(trim(p_custom_courier_name), ''), trim(p_awb_number),
    p_dispatch_date, p_expected_delivery_date, NULLIF(trim(p_tracking_url), ''), NULLIF(trim(p_courier_receipt_path), ''),
    COALESCE(p_remarks, ''), v_seller_id, p_source_interface
  ) RETURNING * INTO v_shipment;

  UPDATE public.orders
  SET status = 'DISPATCHED',
      fulfillment_status = 'DISPATCHED',
      dispatched_at = now(),
      updated_at = now()
  WHERE id = p_order_id;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, changed_by, actor_role, source_interface, reason, metadata)
  VALUES (
    p_order_id, 'READY_TO_DISPATCH', 'DISPATCHED', v_seller_id, 'seller_admin', p_source_interface,
    'Dispatched via ' || trim(p_courier_company) || ' (AWB: ' || trim(p_awb_number) || ')',
    jsonb_build_object('awb_number', trim(p_awb_number), 'courier_company', trim(p_courier_company))
  );

  INSERT INTO public.audit_logs (actor_id, actor_role, action, entity_type, entity_id, source_interface, details)
  VALUES (v_seller_id, 'seller_admin', 'DISPATCH_ORDER', 'order', p_order_id::text, p_source_interface, jsonb_build_object('awb_number', trim(p_awb_number)));

  INSERT INTO public.notifications (recipient_user_id, recipient_role, order_id, event_type, title, body)
  VALUES (
    v_order.customer_id, 'customer', p_order_id, 'ORDER_DISPATCHED',
    'Order Dispatched: ' || v_order.order_number,
    'Shipped via ' || COALESCE(NULLIF(trim(p_custom_courier_name), ''), trim(p_courier_company)) || '. AWB: ' || trim(p_awb_number)
  );

  RETURN v_shipment;
END;
$$;

-- 10. Extended Dashboard Metrics & Customer Summary RPCs
CREATE OR REPLACE FUNCTION public.get_seller_dashboard_metrics(
  p_start timestamptz DEFAULT NULL,
  p_end timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_start timestamptz := COALESCE(p_start, '-infinity'::timestamptz);
  v_end timestamptz := COALESCE(p_end, 'infinity'::timestamptz);
  v_today_start timestamptz := date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
  v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
  v_result jsonb;
BEGIN
  IF NOT public.is_active_seller() THEN RAISE EXCEPTION 'UNAUTHORIZED_SELLER'; END IF;

  SELECT jsonb_build_object(
    'total_orders', COUNT(*) FILTER (WHERE created_at BETWEEN v_start AND v_end),
    'new_orders', COUNT(*) FILTER (WHERE status = 'ORDER_PLACED' AND created_at BETWEEN v_start AND v_end),
    'accepted_orders', COUNT(*) FILTER (WHERE status = 'ORDER_ACCEPTED' AND created_at BETWEEN v_start AND v_end),
    'awaiting_payment', COUNT(*) FILTER (WHERE status = 'AWAITING_PAYMENT' AND created_at BETWEEN v_start AND v_end),
    'payment_verification_pending', COUNT(*) FILTER (WHERE status = 'PAYMENT_UNDER_VERIFICATION' AND created_at BETWEEN v_start AND v_end),
    'additional_payment_verification_required', COUNT(*) FILTER (WHERE status = 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED' AND created_at BETWEEN v_start AND v_end),
    'ready_to_dispatch', COUNT(*) FILTER (WHERE status = 'READY_TO_DISPATCH' AND created_at BETWEEN v_start AND v_end),
    'dispatched_orders', COUNT(*) FILTER (WHERE status = 'DISPATCHED' AND created_at BETWEEN v_start AND v_end),
    'delivery_verification_pending', COUNT(*) FILTER (WHERE status = 'DELIVERY_VERIFICATION_PENDING' AND created_at BETWEEN v_start AND v_end),
    'additional_delivery_verification_required', COUNT(*) FILTER (WHERE status = 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED' AND created_at BETWEEN v_start AND v_end),
    'delivered_orders', COUNT(*) FILTER (WHERE status = 'DELIVERED' AND created_at BETWEEN v_start AND v_end),
    'rejected_orders', COUNT(*) FILTER (WHERE status = 'ORDER_REJECTED' AND created_at BETWEEN v_start AND v_end),
    'cancelled_orders', COUNT(*) FILTER (WHERE status = 'ORDER_CANCELLED' AND created_at BETWEEN v_start AND v_end),
    'delivered_order_value_paise', COALESCE(SUM(total_paise) FILTER (WHERE status = 'DELIVERED' AND created_at BETWEEN v_start AND v_end), 0),
    'verified_sales_paise', (
      SELECT COALESCE(SUM(pv.verified_amount_paise), 0)
      FROM public.payment_verifications pv
      WHERE pv.decision = 'VERIFIED' AND pv.created_at BETWEEN v_start AND v_end
    ),
    'today_verified_revenue_paise', (
      SELECT COALESCE(SUM(pv.verified_amount_paise), 0)
      FROM public.payment_verifications pv
      WHERE pv.decision = 'VERIFIED' AND pv.created_at >= v_today_start
    ),
    'monthly_verified_revenue_paise', (
      SELECT COALESCE(SUM(pv.verified_amount_paise), 0)
      FROM public.payment_verifications pv
      WHERE pv.decision = 'VERIFIED' AND pv.created_at >= v_month_start
    ),
    'total_customers', (SELECT COUNT(*) FROM public.user_roles ur WHERE ur.role = 'customer' AND ur.is_active = true),
    'total_categories', (SELECT COUNT(*) FROM public.categories WHERE is_active = true),
    'total_products', (SELECT COUNT(*) FROM public.products p WHERE p.is_archived = false),
    'active_products', (SELECT COUNT(*) FROM public.products p WHERE p.is_archived = false AND p.is_active = true),
    'low_stock_products', (
      SELECT COUNT(*) FROM public.inventory inv
      JOIN public.product_variants pv ON pv.id = inv.variant_id
      JOIN public.products p ON p.id = pv.product_id
      WHERE pv.is_active = true AND pv.is_archived = false AND p.is_archived = false
        AND inv.available_stock > 0 AND inv.available_stock <= inv.low_stock_threshold
    ),
    'out_of_stock_products', (
      SELECT COUNT(*) FROM public.inventory inv
      JOIN public.product_variants pv ON pv.id = inv.variant_id
      JOIN public.products p ON p.id = pv.product_id
      WHERE pv.is_active = true AND pv.is_archived = false AND p.is_archived = false
        AND inv.available_stock <= 0
    )
  ) INTO v_result
  FROM public.orders;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_seller_customers_summary()
RETURNS TABLE (
  id uuid,
  email text,
  full_name text,
  phone text,
  created_at timestamptz,
  total_orders bigint,
  verified_purchase_paise bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    p.email,
    p.full_name,
    p.phone,
    p.created_at,
    COUNT(o.id) AS total_orders,
    COALESCE(SUM(o.total_paise) FILTER (WHERE o.payment_status = 'VERIFIED'), 0)::bigint AS verified_purchase_paise
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'customer'
  LEFT JOIN public.orders o ON o.customer_id = p.id
  WHERE public.is_active_seller()
  GROUP BY p.id, p.email, p.full_name, p.phone, p.created_at
  ORDER BY p.created_at DESC
  LIMIT 500;
$$;




-- ===== 0011_customer_support_and_performance.sql =====

-- 0011_customer_support_and_performance.sql
-- Customer support tickets/messages + basic performance indexes.
-- Non-destructive. Safe to run repeatedly where possible.

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  mobile_number text NOT NULL DEFAULT '',
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  order_number text,
  category text NOT NULL,
  subject text NOT NULL,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','CLOSED')),
  priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH')),
  attachment_path text,
  attachment_name text,
  email_delivery_status text NOT NULL DEFAULT 'PENDING' CHECK (email_delivery_status IN ('PENDING','SENT','FAILED','SKIPPED')),
  email_delivery_error text,
  email_sent_at timestamptz,
  last_reply_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_role text NOT NULL CHECK (sender_role IN ('customer','seller_admin','system')),
  sender_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  message text NOT NULL,
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_ticket_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  old_status text,
  new_status text NOT NULL,
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS public.support_ticket_seq START WITH 1 INCREMENT BY 1;

CREATE INDEX IF NOT EXISTS idx_support_tickets_created_at ON public.support_tickets (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON public.support_tickets (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON public.support_tickets (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_email ON public.support_tickets (lower(customer_email));
CREATE INDEX IF NOT EXISTS idx_support_ticket_messages_ticket ON public.support_ticket_messages (ticket_id, created_at ASC);

-- Performance indexes (safe)
CREATE INDEX IF NOT EXISTS idx_products_active_created ON public.products (is_active, is_archived, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_category_active ON public.products (category_id, is_active, is_archived);
CREATE INDEX IF NOT EXISTS idx_product_variants_product_active ON public.product_variants (product_id, is_active, is_archived);
CREATE INDEX IF NOT EXISTS idx_product_images_product_primary ON public.product_images (product_id, is_primary DESC, sort_order ASC);
CREATE INDEX IF NOT EXISTS idx_orders_customer_created2 ON public.orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON public.cart_items (cart_id);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread ON public.notifications (recipient_user_id, is_read, created_at DESC);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS support_tickets_insert_public ON public.support_tickets;
CREATE POLICY support_tickets_insert_public ON public.support_tickets
FOR INSERT TO anon, authenticated
WITH CHECK (
  (auth.uid() IS NULL AND user_id IS NULL)
  OR (auth.uid() IS NOT NULL AND user_id = auth.uid())
);

DROP POLICY IF EXISTS support_tickets_select_own_or_seller ON public.support_tickets;
CREATE POLICY support_tickets_select_own_or_seller ON public.support_tickets
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.is_active_seller());

DROP POLICY IF EXISTS support_tickets_update_seller ON public.support_tickets;
CREATE POLICY support_tickets_update_seller ON public.support_tickets
FOR UPDATE TO authenticated
USING (public.is_active_seller())
WITH CHECK (public.is_active_seller());

DROP POLICY IF EXISTS support_messages_select_own_or_seller ON public.support_ticket_messages;
CREATE POLICY support_messages_select_own_or_seller ON public.support_ticket_messages
FOR SELECT TO authenticated
USING (
  public.is_active_seller()
  OR EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.user_id = auth.uid())
);

DROP POLICY IF EXISTS support_messages_insert_own_or_seller ON public.support_ticket_messages;
CREATE POLICY support_messages_insert_own_or_seller ON public.support_ticket_messages
FOR INSERT TO authenticated
WITH CHECK (
  public.is_active_seller()
  OR (sender_role = 'customer' AND sender_user_id = auth.uid() AND EXISTS (
      SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.user_id = auth.uid()
  ))
);

DROP POLICY IF EXISTS support_status_history_select_own_or_seller ON public.support_ticket_status_history;
CREATE POLICY support_status_history_select_own_or_seller ON public.support_ticket_status_history
FOR SELECT TO authenticated
USING (
  public.is_active_seller()
  OR EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.user_id = auth.uid())
);

DROP POLICY IF EXISTS support_status_history_insert_seller ON public.support_ticket_status_history;
CREATE POLICY support_status_history_insert_seller ON public.support_ticket_status_history
FOR INSERT TO authenticated
WITH CHECK (public.is_active_seller());

-- updated_at trigger
DROP TRIGGER IF EXISTS trg_support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER trg_support_tickets_updated_at BEFORE UPDATE ON public.support_tickets
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

