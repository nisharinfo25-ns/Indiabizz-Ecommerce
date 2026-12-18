const ERROR_MESSAGES: Record<string, string> = {
  AUTHENTICATION_REQUIRED: 'Please sign in to continue.',
  UNAUTHORIZED_SELLER: 'Seller administrator access is required.',
  MFA_VERIFICATION_REQUIRED: 'Multi-factor authentication (TOTP) verification is required for this sensitive action.',
  FORBIDDEN: 'You are not authorized to access this resource.',
  ORDER_NOT_FOUND: 'Order not found.',
  EMPTY_ORDER_ITEMS: 'Your cart is empty.',
  INVALID_SHIPPING_ADDRESS: 'Please enter a complete and valid delivery address (including 6-digit PIN code).',
  INVALID_ITEM_QUANTITY: 'One or more item quantities are invalid. Please review your cart and try again.',
  INVALID_IDEMPOTENCY_KEY: 'Unable to start checkout session. Please refresh and try again.',
  PRODUCT_UNAVAILABLE: 'One or more selected products are currently unavailable.',
  INVALID_OR_EXPIRED_COUPON: 'This coupon code is invalid or has expired.',
  COUPON_MIN_ORDER_NOT_MET: 'Order subtotal does not meet the coupon minimum amount.',
  COUPON_USAGE_LIMIT_REACHED: 'This coupon has reached its maximum usage limit.',
  COUPON_USER_LIMIT_REACHED: 'You have already used this coupon the maximum number of times.',
  UPI_SETTINGS_NOT_CONFIGURED: 'Please configure Business UPI ID in Seller Payment Settings first.',
  BANK_CREDIT_CONFIRMATION_REQUIRED: 'You must confirm actual bank credit before verifying payment.',
  ORDER_NOT_PAYMENT_VERIFIED_FOR_DISPATCH: 'Only payment-verified orders in Ready to Dispatch status can be dispatched.',
  DELIVERY_PHOTOS_1_TO_5_REQUIRED: 'Please upload between 1 and 5 received-product photographs.',
  MANUAL_DELIVERY_FIELDS_REQUIRED: 'Verification source, confirmed delivery date, and remarks are required.',
  CANNOT_REDUCE_BELOW_RESERVED_OR_ZERO: 'Stock cannot be reduced below reserved units or zero.',
  PAYMENT_ALREADY_VERIFIED: 'Payment for this order has already been verified.',
  PROFILE_NOT_FOUND: 'Your account profile is not ready yet. Please sign out and sign in again, then retry.',
};

export function toUserFriendlyError(err: unknown): { message: string; status: number } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' &&
          err !== null &&
          'message' in err &&
          typeof (err as { message: unknown }).message === 'string'
        ? (err as { message: string }).message
        : String(err);
  const rawWithCode = code ? `${raw} [pgcode:${code}]` : raw;

  if (raw.startsWith('INSUFFICIENT_STOCK:')) {
    const sku = raw.split(':')[1] || '';
    return { message: `Insufficient available stock for SKU ${sku}.`, status: 409 };
  }

  for (const [code, msg] of Object.entries(ERROR_MESSAGES)) {
    if (raw.includes(code)) {
      const status =
        code === 'AUTHENTICATION_REQUIRED'
          ? 401
          : code === 'UNAUTHORIZED_SELLER' || code === 'FORBIDDEN' || code === 'MFA_VERIFICATION_REQUIRED'
            ? 403
            : code === 'ORDER_NOT_FOUND'
              ? 404
              : 400;
      return { message: msg, status };
    }
  }

  if (raw.includes('idx_unique_verified_utr')) {
    return {
      message: 'This UTR / transaction reference has already been verified on another order.',
      status: 409,
    };
  }

  if (raw.includes('orders_customer_id_fkey') || raw.includes('profiles') && raw.includes('foreign key')) {
    return { message: 'Your account profile is not ready yet. Please sign out and sign in again, then retry checkout.', status: 400 };
  }
  if (raw.toLowerCase().includes('row-level security') || raw.toLowerCase().includes('permission denied')) {
    return { message: 'You do not have permission to complete this action. Please sign in again and retry.', status: 403 };
  }
  if (raw.toLowerCase().includes('invalid input syntax for type uuid')) {
    return { message: 'Some order details were invalid. Please refresh and try again.', status: 400 };
  }
  if (code === '55000' || raw.toLowerCase().includes('is not assigned yet') || rawWithCode.includes('55000')) {
    return { message: 'Checkout service needs a database update (coupon fix migration pending). Please apply the latest Supabase migration and retry.', status: 500 };
  }
  if (raw.toLowerCase().includes('null value in column')) {
    return { message: 'Some required order details were missing. Please review your details and try again.', status: 400 };
  }
  if (raw.includes('order_number_seq') || (raw.toLowerCase().includes('relation') && raw.toLowerCase().includes('does not exist'))) {
    return { message: 'Order setup is incomplete on the server (database migration missing). Please apply the latest Supabase migrations and try again.', status: 500 };
  }
  if (raw.toLowerCase().includes('column') && raw.toLowerCase().includes('does not exist')) {
    return { message: 'Order setup is incomplete on the server (database schema update missing). Please apply the latest Supabase migrations and try again.', status: 500 };
  }
  if (raw.toLowerCase().includes('function') && raw.toLowerCase().includes('does not exist')) {
    return { message: 'Order service is not fully configured on the server (database function missing). Please apply the latest Supabase migrations and try again.', status: 500 };
  }

  // Never leak raw SQL or internal stack traces to end users
  console.error('[INDIABIZZ API Error]', rawWithCode);
  return { message: 'Unable to place the order right now. Please verify your details and try again. If this continues, contact support with request ID.', status: 400 };
}
