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
