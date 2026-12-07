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
