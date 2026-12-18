-- 0009_checkout_profile_safety.sql
-- Ensures checkout does not fail when a logged-in auth user is missing a profile/cart row
-- (e.g. trigger not applied on older environments). Also keeps order placement atomic.

CREATE OR REPLACE FUNCTION public.ensure_customer_profile(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_full_name text;
  v_phone text;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
  END IF;

  SELECT email,
         COALESCE(raw_user_meta_data ->> 'full_name', ''),
         NULLIF(raw_user_meta_data ->> 'phone', '')
  INTO v_email, v_full_name, v_phone
  FROM auth.users
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, phone)
  VALUES (p_user_id, COALESCE(v_email, ''), COALESCE(v_full_name, ''), v_phone)
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = CASE WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name ELSE public.profiles.full_name END,
        phone = COALESCE(public.profiles.phone, EXCLUDED.phone),
        updated_at = now();

  INSERT INTO public.user_roles (user_id, role, is_active)
  VALUES (p_user_id, 'customer', true)
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.carts (user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_customer_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_customer_profile(uuid) TO authenticated;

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

  PERFORM public.ensure_customer_profile(v_user_id);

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
    p_shipping_address, NULLIF(trim(COALESCE(p_customer_notes, '')), '')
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

