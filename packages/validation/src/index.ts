import { z } from 'zod';
import { COURIER_COMPANIES } from '@indiabizz/shared-types';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Validates actual file magic bytes (not just filename/MIME header) for JPEG, PNG, and WEBP.
 */
export function validateImageMagicBytes(bytes: Uint8Array): { valid: boolean; detectedMime: string | null } {
  if (bytes.length < 12) return { valid: false, detectedMime: null };

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, detectedMime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { valid: true, detectedMime: 'image/png' };
  }

  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, detectedMime: 'image/webp' };
  }

  return { valid: false, detectedMime: null };
}

export const registerCustomerSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Valid email is required'),
  phone: z.string().trim().regex(/^[6-9][0-9]{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const addressSchema = z.object({
  label: z.string().trim().min(1).max(40).default('Home'),
  recipient_name: z.string().trim().min(2, 'Recipient name is required').max(120),
  mobile_number: z.string().trim().regex(/^[6-9][0-9]{9}$/, 'Valid 10-digit Indian mobile number required'),
  alternate_mobile_number: z.string().trim().regex(/^[6-9][0-9]{9}$/, 'Valid 10-digit mobile number required').optional().nullable().or(z.literal('')),
  email: z.string().trim().email('Valid email is required'),
  door_number: z.string().trim().min(1, 'Door / flat number is required').max(60),
  street: z.string().trim().min(2, 'Street is required').max(160),
  area: z.string().trim().min(2, 'Area / locality is required').max(160),
  landmark: z.string().trim().max(160).optional().nullable(),
  city: z.string().trim().min(2, 'City is required').max(100),
  district: z.string().trim().max(100).optional().default(''),
  state: z.string().trim().min(2, 'State is required').max(100),
  pincode: z.string().trim().regex(/^[0-9]{6}$/, 'Enter a valid 6-digit Indian PIN code'),
  address_type: z.enum(['Home', 'Work', 'Other']).optional().default('Home'),
  is_default: z.boolean().optional().default(false),
});

export const bulkListingRowSchema = z
  .object({
    SKU: z.string().trim().min(2, 'SKU is required').max(64),
    Product_Name: z.string().trim().min(2, 'Product Name is required').max(200),
    Brand: z.string().trim().min(1, 'Brand is required').max(100),
    Category: z.string().trim().min(2, 'Category is required').max(120),
    Subcategory: z.string().trim().optional().default(''),
    Short_Description: z.string().trim().max(500).optional().default(''),
    Description: z.string().trim().max(5000).optional().default(''),
    MRP: z.coerce.number().positive('MRP must be > 0'),
    Selling_Price: z.coerce.number().positive('Selling price must be > 0'),
    Stock: z.coerce.number().int().min(0, 'Stock cannot be negative'),
    Colour: z.string().trim().optional().default(''),
    Size: z.string().trim().optional().default(''),
    Variant_SKU: z.string().trim().optional().default(''),
    Weight: z.coerce.number().min(0).optional().default(0),
    Shipping_Charge: z.coerce.number().min(0).optional().default(0),
    Main_Image: z.string().trim().optional().default(''),
    Additional_Images: z.string().trim().optional().default(''),
    Specifications: z.string().trim().optional().default(''),
    Product_Status: z.string().trim().optional().default('Published'),
    Featured: z.string().trim().optional().default('false'),
  })
  .refine((r) => r.Selling_Price <= r.MRP, {
    message: 'Selling Price cannot exceed MRP',
    path: ['Selling_Price'],
  });

export const checkoutOrderSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(100),
  items: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(100),
      })
    )
    .min(1, 'At least one item is required'),
  shippingAddress: addressSchema.omit({ label: true, is_default: true }),
  couponCode: z.string().trim().max(40).optional().nullable(),
  customerNotes: z.string().trim().max(500).optional().nullable(),
  clearCart: z.boolean().optional().default(true),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(120).regex(/^[a-z0-9-]+$/),
  parent_id: z.string().uuid().optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  image_url: z.string().trim().url().optional().nullable().or(z.literal('')),
  display_order: z.number().int().min(0).default(0),
  is_active: z.boolean().default(true),
});

export const variantInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    sku: z.string().trim().min(2, 'SKU is required').max(64),
    colour: z.string().trim().max(60).optional().nullable(),
    size: z.string().trim().max(40).optional().nullable(),
    attributes: z.record(z.string()).default({}),
    mrp_paise: z.number().int().positive(),
    selling_price_paise: z.number().int().positive(),
    physical_stock: z.number().int().min(0).optional(),
    low_stock_threshold: z.number().int().min(0).default(5),
    is_active: z.boolean().default(true),
  })
  .refine((v) => v.selling_price_paise <= v.mrp_paise, {
    message: 'Selling price cannot exceed MRP',
    path: ['selling_price_paise'],
  });

export const productInputSchema = z.object({
  category_id: z.string().uuid(),
  subcategory_id: z.string().uuid().optional().nullable(),
  name: z.string().trim().min(2).max(200),
  slug: z.string().trim().min(2).max(220).regex(/^[a-z0-9-]+$/),
  brand: z.string().trim().min(1).max(100),
  description: z.string().trim().max(5000).default(''),
  specifications: z.record(z.string()).default({}),
  gst_rate_bps: z.number().int().min(0).max(5000).default(0),
  hsn_code: z.string().trim().max(20).default(''),
  warranty_details: z.string().trim().max(500).default(''),
  is_featured: z.boolean().default(false),
  is_new_arrival: z.boolean().default(false),
  is_best_seller: z.boolean().default(false),
  is_special_offer: z.boolean().default(false),
  is_active: z.boolean().default(true),
  variants: z.array(variantInputSchema).min(1, 'At least one variant with unique SKU is required'),
});

export const csvProductRowSchema = z.object({
  sku: z.string().trim().min(2).max(64),
  name: z.string().trim().min(2).max(200),
  brand: z.string().trim().min(1).max(100),
  category_slug: z.string().trim().min(2).max(120),
  subcategory_slug: z.string().trim().optional().default(''),
  colour: z.string().trim().optional().default(''),
  size: z.string().trim().optional().default(''),
  mrp_rupees: z.coerce.number().positive(),
  selling_price_rupees: z.coerce.number().positive(),
  stock: z.coerce.number().int().min(0),
  gst_percent: z.coerce.number().min(0).max(50).default(0),
  hsn_code: z.string().trim().optional().default(''),
  warranty: z.string().trim().optional().default(''),
  description: z.string().trim().optional().default(''),
});

export const paymentSettingsSchema = z.object({
  upi_id: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/, 'Enter a valid UPI ID (e.g. business@bank)'),
  account_holder_name: z.string().trim().min(2).max(120),
  payment_instructions: z.string().trim().min(5).max(1000),
  payment_validity_hours: z.number().int().min(1).max(168),
});

export const submitPaymentProofSchema = z.object({
  orderId: z.string().uuid(),
  paidAmountPaise: z.number().int().positive('Paid amount must be greater than zero'),
  payerName: z.string().trim().min(2, 'Payer name is required').max(120),
  utrNumber: z
    .string()
    .trim()
    .min(6, 'Valid UTR / Transaction ID is required')
    .max(50)
    .regex(/^[a-zA-Z0-9-]+$/, 'UTR must contain only letters, numbers, or hyphens'),
  paymentApp: z.enum(['Google Pay', 'PhonePe', 'Paytm', 'BHIM', 'Amazon Pay', 'Other UPI App']),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid payment date required'),
  paymentTime: z.string().trim().min(3, 'Payment time is required').max(20),
  screenshotPath: z.string().trim().min(5, 'Payment screenshot is required'),
  screenshotSha256: z.string().trim().length(64),
  remarks: z.string().trim().max(500).default(''),
});

export const verifyPaymentSchema = z.object({
  orderId: z.string().uuid(),
  submissionId: z.string().uuid(),
  bankCreditConfirmed: z.literal(true, {
    errorMap: () => ({ message: 'You must confirm actual bank credit before approving payment.' }),
  }),
  verifiedUtr: z.string().trim().min(6).max(50),
  verifiedAmountPaise: z.number().int().positive(),
});

export const paymentIssueReviewSchema = z.object({
  orderId: z.string().uuid(),
  submissionId: z.string().uuid(),
  decision: z.enum(['NEED_MORE_VERIFICATION', 'REJECTED']),
  reason: z.string().trim().min(3, 'Reason is required').max(500),
});

export const dispatchOrderSchema = z
  .object({
    orderId: z.string().uuid(),
    courierCompany: z.enum(COURIER_COMPANIES),
    customCourierName: z.string().trim().max(100).optional().nullable(),
    awbNumber: z.string().trim().min(3, 'AWB / tracking number is required').max(80),
    dispatchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expectedDeliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
    trackingUrl: z.string().trim().url('Enter a valid http/https tracking URL').optional().nullable().or(z.literal('')),
    courierReceiptPath: z.string().trim().optional().nullable(),
    remarks: z.string().trim().max(500).default(''),
  })
  .refine((d) => d.courierCompany !== 'Other' || Boolean(d.customCourierName?.trim()), {
    message: 'Custom courier name is required when "Other" is selected',
    path: ['customCourierName'],
  });

export const submitDeliveryConfirmationSchema = z.object({
  orderId: z.string().uuid(),
  receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  remarks: z.string().trim().max(500).default(''),
  confirmedReceipt: z.literal(true, {
    errorMap: () => ({ message: 'Please confirm that you have received this order.' }),
  }),
  imagePaths: z
    .array(z.string().trim().min(5))
    .min(1, 'At least one received-product photograph is required')
    .max(5, 'Maximum 5 photographs allowed'),
});

export const verifyDeliverySchema = z
  .object({
    orderId: z.string().uuid(),
    decision: z.enum(['VERIFIED', 'NEED_MORE_VERIFICATION', 'MANUAL_DELIVERED', 'INVESTIGATION']),
    deliveryConfirmationId: z.string().uuid().optional().nullable(),
    verificationSource: z.string().trim().max(120).default('CUSTOMER_CONFIRMATION'),
    confirmedDeliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    supportingEvidencePath: z.string().trim().optional().nullable(),
    reasonOrRemarks: z.string().trim().max(500).default(''),
  })
  .refine(
    (d) =>
      d.decision !== 'MANUAL_DELIVERED' ||
      (Boolean(d.verificationSource.trim()) && Boolean(d.confirmedDeliveryDate) && Boolean(d.reasonOrRemarks.trim())),
    {
      message: 'Manual delivery confirmation requires source, confirmed delivery date, and remarks.',
      path: ['reasonOrRemarks'],
    }
  )
  .refine(
    (d) =>
      (d.decision !== 'NEED_MORE_VERIFICATION' && d.decision !== 'INVESTIGATION') ||
      Boolean(d.reasonOrRemarks.trim()),
    {
      message: 'Reason is required.',
      path: ['reasonOrRemarks'],
    }
  );

export const inventoryAdjustmentSchema = z.object({
  variantId: z.string().uuid(),
  delta: z.number().int().refine((n) => n !== 0, 'Adjustment delta cannot be zero'),
  reason: z.string().trim().min(3, 'Reason is required').max(300),
});

export const couponSchema = z.object({
  code: z.string().trim().min(3).max(32).regex(/^[A-Z0-9_-]+$/),
  description: z.string().trim().max(250).default(''),
  discount_type: z.enum(['PERCENTAGE', 'FLAT_PAISE']),
  discount_value: z.number().int().positive(),
  min_order_paise: z.number().int().min(0).default(0),
  max_discount_paise: z.number().int().positive().optional().nullable(),
  usage_limit: z.number().int().positive().optional().nullable(),
  per_user_limit: z.number().int().positive().default(1),
  starts_at: z.string().optional(),
  expires_at: z.string().optional().nullable(),
  is_active: z.boolean().default(true),
});

export const bannerSchema = z.object({
  title: z.string().trim().min(2).max(120),
  subtitle: z.string().trim().max(240).default(''),
  image_url: z.string().trim().url('Valid banner image URL required'),
  cta_label: z.string().trim().min(1).max(40).default('Shop Now'),
  target_url: z.string().trim().min(1).max(240).default('/products'),
  display_order: z.number().int().min(0).default(0),
  is_active: z.boolean().default(true),
});

export const storeSettingsSchema = z.object({
  business_name: z.string().trim().min(2).max(120),
  business_address: z.string().trim().max(500).default(''),
  contact_phone: z.string().trim().max(30).default(''),
  support_email: z.string().trim().email().or(z.literal('')).default(''),
  gstin: z.string().trim().max(30).default(''),
  default_shipping_paise: z.number().int().min(0).default(0),
  free_shipping_threshold_paise: z.number().int().min(0).default(0),
  courier_options: z.array(z.string().trim().min(1)).min(1),
  privacy_policy: z.string().default(''),
  terms_and_conditions: z.string().default(''),
  shipping_policy: z.string().default(''),
  cancellation_refund_policy: z.string().default(''),
  support_info: z.string().default(''),
});
