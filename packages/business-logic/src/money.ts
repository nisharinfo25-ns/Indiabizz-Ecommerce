import { Coupon } from '@indiabizz/shared-types';

/**
 * Converts a rupee numeric/string input into exact integer paise without floating drift.
 */
export function rupeesToPaise(rupees: number | string): number {
  const str = String(rupees).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw new Error(`Invalid rupee amount: ${str}`);
  }
  const [whole, frac = ''] = str.split('.');
  const paddedFrac = (frac + '00').slice(0, 2);
  return Number(whole) * 100 + Number(paddedFrac);
}

export function paiseToRupeesString(paise: number): string {
  const safe = Math.trunc(paise);
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${rem}`;
}

export function formatINR(paise: number): string {
  const safe = Math.trunc(paise);
  const rupees = safe / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: safe % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function calculateDiscountPercent(mrpPaise: number, sellingPricePaise: number): number {
  if (mrpPaise <= 0 || sellingPricePaise >= mrpPaise) return 0;
  return Math.round(((mrpPaise - sellingPricePaise) * 100) / mrpPaise);
}

export interface PricingLineInput {
  selling_price_paise: number;
  gst_rate_bps: number;
  quantity: number;
}

export interface CartTotalsResult {
  subtotalPaise: number;
  discountPaise: number;
  shippingPaise: number;
  taxPaise: number;
  totalPaise: number;
}

export function calculateCartTotals(
  items: PricingLineInput[],
  options: {
    defaultShippingPaise: number;
    freeShippingThresholdPaise: number;
    coupon?: Pick<
      Coupon,
      'discount_type' | 'discount_value' | 'min_order_paise' | 'max_discount_paise'
    > | null;
  }
): CartTotalsResult {
  let subtotalPaise = 0;
  let taxPaise = 0;

  for (const item of items) {
    const qty = Math.trunc(item.quantity);
    if (qty <= 0) continue;
    const lineTotal = Math.trunc(item.selling_price_paise) * qty;
    const lineTax = Math.trunc((lineTotal * Math.trunc(item.gst_rate_bps)) / 10000);
    subtotalPaise += lineTotal;
    taxPaise += lineTax;
  }

  let discountPaise = 0;
  if (options.coupon && subtotalPaise >= options.coupon.min_order_paise) {
    if (options.coupon.discount_type === 'PERCENTAGE') {
      discountPaise = Math.trunc((subtotalPaise * options.coupon.discount_value) / 100);
      if (
        options.coupon.max_discount_paise !== null &&
        options.coupon.max_discount_paise !== undefined
      ) {
        discountPaise = Math.min(discountPaise, options.coupon.max_discount_paise);
      }
    } else {
      discountPaise = Math.min(subtotalPaise, Math.trunc(options.coupon.discount_value));
    }
  }

  const discountedSubtotal = Math.max(0, subtotalPaise - discountPaise);
  const shippingPaise =
    options.freeShippingThresholdPaise > 0 && discountedSubtotal >= options.freeShippingThresholdPaise
      ? 0
      : Math.max(0, Math.trunc(options.defaultShippingPaise));

  const totalPaise = Math.max(0, discountedSubtotal + shippingPaise + taxPaise);

  return {
    subtotalPaise,
    discountPaise,
    shippingPaise,
    taxPaise,
    totalPaise,
  };
}
