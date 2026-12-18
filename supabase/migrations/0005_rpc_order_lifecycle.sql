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

