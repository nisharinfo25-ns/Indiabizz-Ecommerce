const ERROR_MESSAGES: Record<string, string> = {
  AUTHENTICATION_REQUIRED: 'Please sign in to continue.',
  UNAUTHORIZED_SELLER: 'Seller administrator access is required.',
  MFA_VERIFICATION_REQUIRED: 'Multi-factor authentication (TOTP) verification is required for this sensitive action.',
  FORBIDDEN: 'You are not authorized to access this resource.',
  ORDER_NOT_FOUND: 'Order not found.',
  EMPTY_ORDER_ITEMS: 'Your cart is empty.',
  INVALID_SHIPPING_ADDRESS: 'Please enter a complete and valid Indian delivery address.',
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
};

export function toUserFriendlyError(err: unknown): { message: string; status: number } {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'object' &&
          err !== null &&
          'message' in err &&
          typeof (err as { message: unknown }).message === 'string'
        ? (err as { message: string }).message
        : String(err);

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

  // Never leak raw SQL or internal stack traces to end users
  console.error('[INDIABIZZ API Error]', raw);
  return { message: 'Unable to complete this request. Please verify your inputs and try again.', status: 400 };
}
