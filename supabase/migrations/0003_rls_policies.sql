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
