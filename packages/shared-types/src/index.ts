export const INDIABIZZ_BRAND = {
  name: 'INDIABIZZ',
  developer: 'Code & Construct',
  tagline: 'Build. Innovate. Deliver.',
  timezone: 'Asia/Kolkata',
  currency: 'INR',
} as const;

export const INDIABIZZ_COLORS = {
  mainBg: '#000000',
  secondaryBg: '#0D0D0D',
  cardBg: '#141414',
  primaryGold: '#D4AF37',
  lightGold: '#F5D77A',
  primaryText: '#FFFFFF',
  secondaryText: '#A3A3A3',
  border: '#262626',
  success: '#22C55E',
  error: '#EF4444',
  warning: '#F59E0B',
  info: '#3B82F6',
} as const;

export const APP_ROLES = ['customer', 'seller_admin'] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const ORDER_STATUSES = [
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
  'DELIVERY_INVESTIGATION',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type PaymentState =
  | 'NOT_INITIATED'
  | 'AWAITING_PAYMENT'
  | 'UNDER_VERIFICATION'
  | 'ADDITIONAL_VERIFICATION_REQUIRED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'LATE_PAYMENT_INVESTIGATION';

export type FulfillmentState =
  | 'PENDING_ACCEPTANCE'
  | 'ACCEPTED'
  | 'READY_TO_DISPATCH'
  | 'DISPATCHED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'REJECTED';

export type DeliveryVerificationState =
  | 'NOT_STARTED'
  | 'PENDING_REVIEW'
  | 'ADDITIONAL_VERIFICATION_REQUIRED'
  | 'VERIFIED'
  | 'INVESTIGATION';

export type InterfaceSource = 'customer_web' | 'seller_web' | 'seller_mobile' | 'system';

export type PaymentDecision = 'VERIFIED' | 'NEED_MORE_VERIFICATION' | 'REJECTED';

export type DeliveryDecision = 'VERIFIED' | 'NEED_MORE_VERIFICATION' | 'MANUAL_DELIVERED' | 'INVESTIGATION';

export const COURIER_COMPANIES = [
  'ST Courier',
  'DTDC',
  'Delhivery',
  'The Professional Couriers',
  'India Post',
  'Other',
] as const;

export const PAYMENT_MORE_VERIFICATION_REASONS = [
  'Payment not received',
  'Amount mismatch',
  'Invalid transaction reference',
  'Duplicate transaction reference',
  'Unclear screenshot',
  'Suspicious payment information',
  'Other reason',
] as const;

export type PaymentWarningFlag =
  | 'DUPLICATE_UTR'
  | 'AMOUNT_MISMATCH'
  | 'MISSING_INFORMATION'
  | 'PREVIOUSLY_VERIFIED_UTR'
  | 'REUSED_SCREENSHOT_HASH'
  | 'INVALID_SUBMISSION_DETAILS'
  | 'LATE_PAYMENT_REPORT';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Address {
  id: string;
  user_id: string;
  label: string;
  recipient_name: string;
  mobile_number: string;
  alternate_mobile_number?: string | null;
  email: string;
  door_number: string;
  street: string;
  area: string;
  landmark: string | null;
  city: string;
  district?: string;
  state: string;
  pincode: string;
  address_type?: 'Home' | 'Work' | 'Other';
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductImage {
  id: string;
  product_id: string;
  variant_id: string | null;
  storage_path: string;
  public_url: string;
  thumbnail_url: string | null;
  alt_text: string;
  sort_order: number;
  is_primary: boolean;
  created_at: string;
}

export interface InventoryRecord {
  variant_id: string;
  physical_stock: number;
  reserved_stock: number;
  available_stock: number;
  sold_quantity?: number;
  damaged_stock?: number;
  low_stock_threshold: number;
  updated_at: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  sku: string;
  colour: string | null;
  size: string | null;
  attributes: Record<string, string>;
  mrp_paise: number;
  selling_price_paise: number;
  is_active: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  inventory?: InventoryRecord | null;
}

export interface Product {
  id: string;
  category_id: string;
  subcategory_id: string | null;
  name: string;
  slug: string;
  brand: string;
  short_description?: string;
  description: string;
  specifications: Record<string, string>;
  gst_rate_bps: number;
  hsn_code: string;
  warranty_details: string;
  weight_grams?: number;
  shipping_charge_paise?: number;
  is_featured: boolean;
  is_new_arrival: boolean;
  is_trending?: boolean;
  is_best_seller: boolean;
  is_special_offer: boolean;
  is_active: boolean;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  category?: Category | null;
  subcategory?: Category | null;
  variants?: ProductVariant[];
  images?: ProductImage[];
}

export interface ShippingAddressSnapshot {
  recipient_name: string;
  mobile_number: string;
  email: string;
  door_number: string;
  street: string;
  area: string;
  landmark?: string | null;
  city: string;
  state: string;
  pincode: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  variant_id: string;
  product_name: string;
  brand: string;
  sku: string;
  colour: string | null;
  size: string | null;
  variant_attributes: Record<string, string>;
  image_url: string | null;
  hsn_code: string;
  gst_rate_bps: number;
  quantity: number;
  mrp_paise: number;
  unit_price_paise: number;
  line_tax_paise: number;
  line_total_paise: number;
  created_at: string;
}

export interface OrderStatusHistory {
  id: string;
  order_id: string;
  previous_status: OrderStatus | null;
  new_status: OrderStatus;
  changed_by: string | null;
  actor_role: string;
  source_interface: InterfaceSource;
  reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  customer_id: string;
  idempotency_key: string;
  status: OrderStatus;
  payment_status: PaymentState;
  fulfillment_status: FulfillmentState;
  delivery_verification_status: DeliveryVerificationState;
  subtotal_paise: number;
  discount_paise: number;
  shipping_paise: number;
  tax_paise: number;
  total_paise: number;
  coupon_code: string | null;
  coupon_snapshot: Record<string, unknown> | null;
  shipping_address_snapshot: ShippingAddressSnapshot;
  customer_notes: string | null;
  rejection_reason: string | null;
  cancellation_reason: string | null;
  accepted_at: string | null;
  accepted_by: string | null;
  payment_verified_at: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
  order_items?: OrderItem[];
  order_status_history?: OrderStatusHistory[];
  payment_requests?: PaymentRequest[];
  payment_submissions?: PaymentSubmission[];
  payment_verifications?: PaymentVerification[];
  shipments?: Shipment[];
  delivery_confirmations?: DeliveryConfirmation[];
  delivery_verifications?: DeliveryVerification[];
  customer_profile?: Profile | null;
}

export interface PaymentRequest {
  id: string;
  order_id: string;
  expected_amount_paise: number;
  upi_id_snapshot: string;
  account_holder_snapshot: string;
  qr_url_snapshot: string | null;
  instructions_snapshot: string;
  upi_intent_uri: string;
  initiated_by: string;
  source_interface: InterfaceSource;
  status: 'ACTIVE' | 'SUBMITTED' | 'VERIFIED' | 'EXPIRED' | 'CANCELLED';
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentSubmission {
  id: string;
  payment_request_id: string;
  order_id: string;
  customer_id: string;
  submission_sequence: number;
  expected_amount_paise: number;
  paid_amount_paise: number;
  payer_name: string;
  utr_number: string;
  payment_app: string;
  payment_date: string;
  payment_time: string;
  screenshot_path: string;
  screenshot_sha256: string;
  remarks: string;
  is_late_payment: boolean;
  warning_flags: PaymentWarningFlag[];
  review_status: 'PENDING' | 'VERIFIED' | 'NEED_MORE_VERIFICATION' | 'REJECTED';
  created_at: string;
  signed_screenshot_url?: string | null;
}

export interface PaymentVerification {
  id: string;
  order_id: string;
  submission_id: string;
  decision: PaymentDecision;
  verified_utr: string | null;
  verified_amount_paise: number | null;
  bank_credit_confirmed: boolean;
  reason: string;
  seller_id: string;
  source_interface: InterfaceSource;
  created_at: string;
}

export interface Shipment {
  id: string;
  order_id: string;
  courier_company: string;
  custom_courier_name: string | null;
  awb_number: string;
  dispatch_date: string;
  expected_delivery_date: string | null;
  tracking_url: string | null;
  courier_receipt_path: string | null;
  remarks: string;
  dispatched_by: string;
  source_interface: InterfaceSource;
  created_at: string;
  updated_at: string;
  signed_receipt_url?: string | null;
}

export interface DeliveryConfirmationImage {
  id: string;
  delivery_confirmation_id: string;
  order_id: string;
  storage_path: string;
  sort_order: number;
  created_at: string;
  signed_url?: string | null;
}

export interface DeliveryConfirmation {
  id: string;
  order_id: string;
  customer_id: string;
  submission_sequence: number;
  received_date: string;
  remarks: string;
  confirmed_receipt: boolean;
  review_status: 'PENDING' | 'VERIFIED' | 'NEED_MORE_VERIFICATION';
  created_at: string;
  delivery_confirmation_images?: DeliveryConfirmationImage[];
}

export interface DeliveryVerification {
  id: string;
  order_id: string;
  delivery_confirmation_id: string | null;
  decision: DeliveryDecision;
  verification_source: string;
  confirmed_delivery_date: string | null;
  supporting_evidence_path: string | null;
  reason_or_remarks: string;
  seller_id: string;
  source_interface: InterfaceSource;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  recipient_user_id: string | null;
  recipient_role: AppRole;
  order_id: string | null;
  event_type: string;
  title: string;
  body: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface Coupon {
  id: string;
  code: string;
  description: string;
  discount_type: 'PERCENTAGE' | 'FLAT_PAISE';
  discount_value: number;
  min_order_paise: number;
  max_discount_paise: number | null;
  usage_limit: number | null;
  per_user_limit: number;
  used_count: number;
  starts_at: string;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  image_url: string;
  cta_label: string;
  target_url: string;
  display_order: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoreSettings {
  id: number;
  business_name: string;
  developer_credit: string;
  logo_url: string | null;
  business_address: string;
  contact_phone: string;
  support_email: string;
  gstin: string;
  default_shipping_paise: number;
  free_shipping_threshold_paise: number;
  courier_options: string[];
  privacy_policy: string;
  terms_and_conditions: string;
  shipping_policy: string;
  cancellation_refund_policy: string;
  support_info: string;
  updated_by: string | null;
  updated_at: string;
}

export interface PaymentSettings {
  id: number;
  upi_id: string;
  account_holder_name: string;
  upi_qr_storage_path: string | null;
  upi_qr_url: string | null;
  payment_instructions: string;
  payment_validity_hours: number;
  updated_by: string | null;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  source_interface: InterfaceSource;
  details: Record<string, unknown>;
  created_at: string;
}

export interface SellerDashboardMetrics {
  total_orders: number;
  new_orders: number;
  accepted_orders: number;
  awaiting_payment: number;
  payment_verification_pending: number;
  additional_payment_verification_required: number;
  ready_to_dispatch: number;
  dispatched_orders: number;
  delivery_verification_pending: number;
  additional_delivery_verification_required: number;
  delivered_orders: number;
  rejected_orders: number;
  cancelled_orders?: number;
  delivered_order_value_paise: number;
  verified_sales_paise: number;
  today_verified_revenue_paise?: number;
  monthly_verified_revenue_paise?: number;
  total_customers: number;
  total_categories?: number;
  total_products: number;
  active_products?: number;
  low_stock_products: number;
  out_of_stock_products?: number;
}

export interface BulkImportJob {
  id: string;
  seller_id: string;
  file_name: string;
  import_mode: 'CREATE_ONLY' | 'UPDATE_BY_SKU' | 'CREATE_AND_UPDATE';
  publish_mode: 'DRAFT' | 'PUBLISH';
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'COMPLETED_WITH_ERRORS' | 'FAILED';
  total_records: number;
  valid_records: number;
  invalid_records: number;
  processed_records: number;
  succeeded_records: number;
  failed_records: number;
  images_matched: number;
  images_missing: number;
  error_summary: Array<{ row: number; sku: string; message: string }>;
  created_at: string;
  updated_at: string;
}

export interface CustomerSummary {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  created_at: string;
  total_orders: number;
  verified_purchase_paise: number;
}

export interface SalesReportData {
  summary: {
    total_orders: number;
    verified_payments_count: number;
    verified_sales_paise: number;
    pending_payments_count: number;
    dispatched_count: number;
    delivered_count: number;
    delivered_order_value_paise: number;
  };
  daily: Array<{
    day: string;
    verified_orders_count: number;
    verified_sales_paise: number;
  }>;
  by_category: Array<{
    category_name: string;
    units_sold: number;
    revenue_paise: number;
  }>;
  by_product: Array<{
    product_id: string;
    product_name: string;
    sku: string;
    units_sold: number;
    revenue_paise: number;
  }>;
}
