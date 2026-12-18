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

