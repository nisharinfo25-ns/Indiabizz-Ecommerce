import { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import {
  AuditLog,
  Banner,
  BulkImportJob,
  Category,
  Coupon,
  CustomerSummary,
  DeliveryConfirmation,
  DeliveryDecision,
  InterfaceSource,
  NotificationItem,
  Order,
  OrderStatus,
  PaymentDecision,
  PaymentRequest,
  PaymentSettings,
  PaymentSubmission,
  Product,
  Profile,
  SalesReportData,
  SellerDashboardMetrics,
  Shipment,
  StoreSettings,
} from '@indiabizz/shared-types';

export interface ProductQueryParams {
  page?: number;
  pageSize?: number;
  categoryId?: string;
  subcategoryId?: string;
  brand?: string;
  search?: string;
  colour?: string;
  size?: string;
  discountOnly?: boolean;
  inStockOnly?: boolean;
  minPricePaise?: number;
  maxPricePaise?: number;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'name_asc' | 'popular' | 'bestsellers' | 'discount_desc';
  featuredOnly?: boolean;
  newArrivalsOnly?: boolean;
  trendingOnly?: boolean;
  bestSellersOnly?: boolean;
  specialOffersOnly?: boolean;
  includeInactive?: boolean;
}

export interface OrderQueryParams {
  page?: number;
  pageSize?: number;
  status?: OrderStatus | OrderStatus[];
  search?: string;
}

export class IndiabizzApiClient {
  constructor(private readonly supabase: SupabaseClient) {}

  get raw(): SupabaseClient {
    return this.supabase;
  }

  // --- Auth & Role Verification ---
  async getCurrentUserWithRole(): Promise<{
    userId: string | null;
    email: string | null;
    profile: Profile | null;
    isSeller: boolean;
    isCustomer: boolean;
  }> {
    const {
      data: { user },
    } = await this.supabase.auth.getUser();
    if (!user) {
      return { userId: null, email: null, profile: null, isSeller: false, isCustomer: false };
    }

    const [{ data: profile }, { data: roles }] = await Promise.all([
      this.supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      this.supabase.from('user_roles').select('role, is_active').eq('user_id', user.id),
    ]);

    const activeRoles = (roles ?? []).filter((r) => r.is_active).map((r) => r.role);
    return {
      userId: user.id,
      email: user.email ?? null,
      profile: (profile as Profile | null) ?? null,
      isSeller: Boolean(profile?.is_active && activeRoles.includes('seller_admin')),
      isCustomer: Boolean(profile?.is_active && activeRoles.includes('customer')),
    };
  }

  // --- Catalog ---
  async listCategories(includeInactive = false): Promise<Category[]> {
    let q = this.supabase.from('categories').select('*').order('display_order', { ascending: true }).order('name');
    if (!includeInactive) q = q.eq('is_active', true);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as Category[];
  }

  async listProducts(params: ProductQueryParams = {}): Promise<{ items: Product[]; total: number }> {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(60, Math.max(1, params.pageSize ?? 20));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let q = this.supabase
      .from('products')
      .select(
        `
        *,
        category:categories!products_category_id_fkey(*),
        variants:product_variants(*, inventory(*)),
        images:product_images(*)
      `,
        { count: 'exact' }
      )
      .eq('is_archived', false);

    if (!params.includeInactive) q = q.eq('is_active', true);
    if (params.categoryId) q = q.eq('category_id', params.categoryId);
    if (params.subcategoryId) q = q.eq('subcategory_id', params.subcategoryId);
    if (params.brand) q = q.ilike('brand', params.brand);
    if (params.featuredOnly) q = q.eq('is_featured', true);
    if (params.newArrivalsOnly) q = q.eq('is_new_arrival', true);
    if (params.trendingOnly) q = q.eq('is_trending', true);
    if (params.bestSellersOnly || params.sort === 'bestsellers') q = q.eq('is_best_seller', true);
    if (params.specialOffersOnly) q = q.eq('is_special_offer', true);
    if (params.search?.trim()) {
      const s = params.search.trim();
      q = q.or(`name.ilike.%${s}%,brand.ilike.%${s}%,description.ilike.%${s}%`);
    }

    if (params.sort === 'name_asc') {
      q = q.order('name', { ascending: true });
    } else if (params.sort === 'popular') {
      q = q.order('is_featured', { ascending: false }).order('created_at', { ascending: false });
    } else {
      q = q.order('created_at', { ascending: false });
    }

    const { data, count, error } = await q.range(from, to);
    if (error) throw error;

    let items = (data ?? []) as Product[];
    if (params.colour?.trim()) {
      const col = params.colour.trim().toLowerCase();
      items = items.filter((p) => (p.variants ?? []).some((v) => v.colour?.toLowerCase().includes(col)));
    }
    if (params.size?.trim()) {
      const sz = params.size.trim().toLowerCase();
      items = items.filter((p) => (p.variants ?? []).some((v) => v.size?.toLowerCase() === sz));
    }
    if (params.discountOnly) {
      items = items.filter((p) => (p.variants ?? []).some((v) => v.selling_price_paise < v.mrp_paise));
    }
    if (params.inStockOnly) {
      items = items.filter((p) =>
        (p.variants ?? []).some((v) => v.is_active && !v.is_archived && (v.inventory?.available_stock ?? 0) > 0)
      );
    }
    if (params.minPricePaise !== undefined) {
      items = items.filter((p) =>
        (p.variants ?? []).some((v) => v.selling_price_paise >= params.minPricePaise!)
      );
    }
    if (params.maxPricePaise !== undefined) {
      items = items.filter((p) =>
        (p.variants ?? []).some((v) => v.selling_price_paise <= params.maxPricePaise!)
      );
    }
    if (params.sort === 'price_asc') {
      items.sort((a, b) => {
        const minA = Math.min(...(a.variants ?? []).map((v) => v.selling_price_paise), Number.MAX_SAFE_INTEGER);
        const minB = Math.min(...(b.variants ?? []).map((v) => v.selling_price_paise), Number.MAX_SAFE_INTEGER);
        return minA - minB;
      });
    } else if (params.sort === 'price_desc') {
      items.sort((a, b) => {
        const minA = Math.min(...(a.variants ?? []).map((v) => v.selling_price_paise), 0);
        const minB = Math.min(...(b.variants ?? []).map((v) => v.selling_price_paise), 0);
        return minB - minA;
      });
    } else if (params.sort === 'discount_desc') {
      const disc = (p: Product) => {
        const v = (p.variants ?? []).filter((x) => x.is_active && !x.is_archived);
        if (v.length === 0) return 0;
        return Math.max(...v.map((x) => (x.mrp_paise > 0 ? ((x.mrp_paise - x.selling_price_paise) / x.mrp_paise) * 100 : 0)));
      };
      items.sort((a, b) => disc(b) - disc(a) || +new Date(b.created_at) - +new Date(a.created_at));
    }

    return { items, total: count ?? items.length };
  }

  async getProductBySlug(slug: string): Promise<Product | null> {
    const { data, error } = await this.supabase
      .from('products')
      .select(
        `
        *,
        category:categories!products_category_id_fkey(*),
        variants:product_variants(*, inventory(*)),
        images:product_images(*)
      `
      )
      .eq('slug', slug)
      .eq('is_archived', false)
      .maybeSingle();
    if (error) throw error;
    return (data as Product | null) ?? null;
  }

  // --- Orders & Lifecycle ---
  async placeOrder(params: {
    idempotencyKey: string;
    items: Array<{ variant_id: string; quantity: number }>;
    shippingAddress: Record<string, unknown>;
    couponCode?: string | null;
    customerNotes?: string | null;
    clearCart?: boolean;
  }): Promise<Order> {
    const { data, error } = await this.supabase.rpc('place_order', {
      p_idempotency_key: params.idempotencyKey,
      p_items: params.items,
      p_shipping_address: params.shippingAddress,
      p_coupon_code: params.couponCode ?? null,
      p_customer_notes: params.customerNotes ?? null,
      p_clear_cart: params.clearCart ?? true,
    });
    if (error) throw error;
    return data as Order;
  }

  async listOrders(params: OrderQueryParams = {}): Promise<{ items: Order[]; total: number }> {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 25));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let q = this.supabase
      .from('orders')
      .select(
        `
        *,
        order_items(*),
        customer_profile:profiles!orders_customer_id_fkey(id, full_name, email, phone)
      `,
        { count: 'exact' }
      )
      .order('created_at', { ascending: false });

    if (params.status) {
      if (Array.isArray(params.status)) q = q.in('status', params.status);
      else q = q.eq('status', params.status);
    }
    if (params.search?.trim()) {
      q = q.ilike('order_number', `%${params.search.trim()}%`);
    }

    const { data, count, error } = await q.range(from, to);
    if (error) throw error;
    return { items: (data ?? []) as Order[], total: count ?? 0 };
  }

  async getOrderDetail(orderId: string): Promise<Order | null> {
    const { data, error } = await this.supabase
      .from('orders')
      .select(
        `
        *,
        customer_profile:profiles!orders_customer_id_fkey(id, full_name, email, phone),
        order_items(*),
        order_status_history(*),
        payment_requests(*),
        payment_submissions(*),
        payment_verifications(*),
        shipments(*),
        delivery_confirmations(*, delivery_confirmation_images(*)),
        delivery_verifications(*)
      `
      )
      .eq('id', orderId)
      .maybeSingle();
    if (error) throw error;
    return (data as Order | null) ?? null;
  }

  async acceptOrder(orderId: string, source: InterfaceSource): Promise<Order> {
    const { data, error } = await this.supabase.rpc('accept_order', {
      p_order_id: orderId,
      p_source_interface: source,
    });
    if (error) throw error;
    return data as Order;
  }

  async rejectOrder(orderId: string, reason: string, source: InterfaceSource): Promise<Order> {
    const { data, error } = await this.supabase.rpc('reject_order', {
      p_order_id: orderId,
      p_reason: reason,
      p_source_interface: source,
    });
    if (error) throw error;
    return data as Order;
  }

  async cancelOrder(orderId: string, reason: string, source: InterfaceSource): Promise<Order> {
    const { data, error } = await this.supabase.rpc('cancel_order', {
      p_order_id: orderId,
      p_reason: reason,
      p_source_interface: source,
    });
    if (error) throw error;
    return data as Order;
  }

  async initiatePayment(
    orderId: string,
    validityHours: number | null,
    source: InterfaceSource
  ): Promise<PaymentRequest> {
    const { data, error } = await this.supabase.rpc('initiate_payment', {
      p_order_id: orderId,
      p_validity_hours: validityHours,
      p_source_interface: source,
    });
    if (error) throw error;
    return data as PaymentRequest;
  }

  async submitPaymentProof(input: {
    orderId: string;
    paidAmountPaise: number;
    payerName: string;
    utrNumber: string;
    paymentApp: string;
    paymentDate: string;
    paymentTime: string;
    screenshotPath: string;
    screenshotSha256: string;
    remarks: string;
  }): Promise<PaymentSubmission> {
    const { data, error } = await this.supabase.rpc('submit_payment_proof', {
      p_order_id: input.orderId,
      p_paid_amount_paise: input.paidAmountPaise,
      p_payer_name: input.payerName,
      p_utr_number: input.utrNumber,
      p_payment_app: input.paymentApp,
      p_payment_date: input.paymentDate,
      p_payment_time: input.paymentTime,
      p_screenshot_path: input.screenshotPath,
      p_screenshot_sha256: input.screenshotSha256,
      p_remarks: input.remarks,
    });
    if (error) throw error;
    return data as PaymentSubmission;
  }

  async verifyPaymentAndCommitStock(input: {
    orderId: string;
    submissionId: string;
    bankCreditConfirmed: boolean;
    verifiedUtr: string;
    verifiedAmountPaise: number;
    source: InterfaceSource;
  }): Promise<Order> {
    const { data, error } = await this.supabase.rpc('verify_payment_and_commit_stock', {
      p_order_id: input.orderId,
      p_submission_id: input.submissionId,
      p_bank_credit_confirmed: input.bankCreditConfirmed,
      p_verified_utr: input.verifiedUtr,
      p_verified_amount_paise: input.verifiedAmountPaise,
      p_source_interface: input.source,
    });
    if (error) throw error;
    return data as Order;
  }

  async reviewPaymentIssue(input: {
    orderId: string;
    submissionId: string;
    decision: Exclude<PaymentDecision, 'VERIFIED'>;
    reason: string;
    source: InterfaceSource;
  }): Promise<Order> {
    const { data, error } = await this.supabase.rpc('review_payment_proof_issue', {
      p_order_id: input.orderId,
      p_submission_id: input.submissionId,
      p_decision: input.decision,
      p_reason: input.reason,
      p_source_interface: input.source,
    });
    if (error) throw error;
    return data as Order;
  }

  async dispatchOrder(input: {
    orderId: string;
    courierCompany: string;
    customCourierName?: string | null;
    awbNumber: string;
    dispatchDate: string;
    expectedDeliveryDate?: string | null;
    trackingUrl?: string | null;
    courierReceiptPath?: string | null;
    remarks?: string;
    source: InterfaceSource;
  }): Promise<Shipment> {
    const { data, error } = await this.supabase.rpc('dispatch_order', {
      p_order_id: input.orderId,
      p_courier_company: input.courierCompany,
      p_custom_courier_name: input.customCourierName ?? null,
      p_awb_number: input.awbNumber,
      p_dispatch_date: input.dispatchDate,
      p_expected_delivery_date: input.expectedDeliveryDate || null,
      p_tracking_url: input.trackingUrl || null,
      p_courier_receipt_path: input.courierReceiptPath || null,
      p_remarks: input.remarks ?? '',
      p_source_interface: input.source,
    });
    if (error) throw error;
    return data as Shipment;
  }

  async submitDeliveryConfirmation(input: {
    orderId: string;
    receivedDate: string;
    remarks: string;
    imagePaths: string[];
  }): Promise<DeliveryConfirmation> {
    const { data, error } = await this.supabase.rpc('submit_delivery_confirmation', {
      p_order_id: input.orderId,
      p_received_date: input.receivedDate,
      p_remarks: input.remarks,
      p_image_paths: input.imagePaths,
    });
    if (error) throw error;
    return data as DeliveryConfirmation;
  }

  async verifyDelivery(input: {
    orderId: string;
    decision: DeliveryDecision;
    deliveryConfirmationId?: string | null;
    verificationSource?: string;
    confirmedDeliveryDate?: string | null;
    supportingEvidencePath?: string | null;
    reasonOrRemarks?: string;
    source: InterfaceSource;
  }): Promise<Order> {
    const { data, error } = await this.supabase.rpc('verify_delivery', {
      p_order_id: input.orderId,
      p_decision: input.decision,
      p_delivery_confirmation_id: input.deliveryConfirmationId ?? null,
      p_verification_source: input.verificationSource ?? 'CUSTOMER_CONFIRMATION',
      p_confirmed_delivery_date: input.confirmedDeliveryDate ?? null,
      p_supporting_evidence_path: input.supportingEvidencePath ?? null,
      p_reason_or_remarks: input.reasonOrRemarks ?? '',
      p_source_interface: input.source,
    });
    if (error) throw error;
    return data as Order;
  }

  // --- Inventory ---
  async adjustInventory(
    variantId: string,
    delta: number,
    reason: string,
    source: InterfaceSource
  ) {
    const { data, error } = await this.supabase.rpc('adjust_inventory', {
      p_variant_id: variantId,
      p_delta: delta,
      p_reason: reason,
      p_source_interface: source,
    });
    if (error) throw error;
    return data;
  }

  // --- Metrics & Reports ---
  async getSellerDashboardMetrics(startIso?: string, endIso?: string): Promise<SellerDashboardMetrics> {
    const { data, error } = await this.supabase.rpc('get_seller_dashboard_metrics', {
      p_start: startIso ?? null,
      p_end: endIso ?? null,
    });
    if (error) throw error;
    return data as SellerDashboardMetrics;
  }

  async getSalesReport(startIso: string, endIso: string): Promise<SalesReportData> {
    const { data, error } = await this.supabase.rpc('get_sales_report', {
      p_start: startIso,
      p_end: endIso,
    });
    if (error) throw error;
    return data as SalesReportData;
  }

  // --- Settings, Banners, Coupons, Notifications, Audit ---
  async getStoreSettings(): Promise<StoreSettings | null> {
    const { data, error } = await this.supabase.from('store_settings').select('*').eq('id', 1).maybeSingle();
    if (error) throw error;
    return (data as StoreSettings | null) ?? null;
  }

  async getPaymentSettings(): Promise<PaymentSettings | null> {
    const { data, error } = await this.supabase.from('payment_settings').select('*').eq('id', 1).maybeSingle();
    if (error) throw error;
    return (data as PaymentSettings | null) ?? null;
  }

  async listBanners(includeInactive = false): Promise<Banner[]> {
    let q = this.supabase.from('banners').select('*').order('display_order', { ascending: true });
    if (!includeInactive) q = q.eq('is_active', true);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as Banner[];
  }

  async listCoupons(): Promise<Coupon[]> {
    const { data, error } = await this.supabase.from('coupons').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as Coupon[];
  }

  async listNotifications(limit = 50): Promise<NotificationItem[]> {
    const { data, error } = await this.supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []) as NotificationItem[];
  }

  async markNotificationRead(notificationId: string): Promise<void> {
    const { error } = await this.supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId);
    if (error) throw error;
  }

  async markAllNotificationsRead(role: 'customer' | 'seller_admin', userId?: string): Promise<void> {
    let q = this.supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('recipient_role', role)
      .eq('is_read', false);
    if (role === 'customer' && userId) q = q.eq('recipient_user_id', userId);
    const { error } = await q;
    if (error) throw error;
  }

  async listAuditLogs(page = 1, pageSize = 40): Promise<{ items: AuditLog[]; total: number }> {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, count, error } = await this.supabase
      .from('audit_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw error;
    return { items: (data ?? []) as AuditLog[], total: count ?? 0 };
  }

  async listBulkImportJobs(limit = 30): Promise<BulkImportJob[]> {
    const { data, error } = await this.supabase
      .from('bulk_import_jobs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data ?? []) as BulkImportJob[];
  }

  async getSellerCustomersSummary(): Promise<CustomerSummary[]> {
    const { data, error } = await this.supabase.rpc('get_seller_customers_summary');
    if (error) throw error;
    return (data ?? []) as CustomerSummary[];
  }

  // --- Signed URLs for Private Buckets ---
  async createSignedUrl(bucket: string, path: string, expiresInSeconds = 300): Promise<string | null> {
    const { data, error } = await this.supabase.storage.from(bucket).createSignedUrl(path, expiresInSeconds);
    if (error) return null;
    return data?.signedUrl ?? null;
  }

  // --- Selective Realtime Subscription ---
  subscribeOrdersAndNotifications(
    channelName: string,
    onChange: (table: string) => void
  ): () => void {
    const channel: RealtimeChannel = this.supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => onChange('orders'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () =>
        onChange('notifications')
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payment_submissions' }, () =>
        onChange('payment_submissions')
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_confirmations' }, () =>
        onChange('delivery_confirmations')
      )
      .subscribe();

    return () => {
      void this.supabase.removeChannel(channel);
    };
  }
}
