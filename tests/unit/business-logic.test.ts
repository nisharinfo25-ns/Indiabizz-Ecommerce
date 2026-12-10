import { describe, expect, it } from 'vitest';
import {
  assertValidOrderTransition,
  buildUpiAppDeepLinks,
  buildUpiIntentUri,
  calculateCartTotals,
  calculateDiscountPercent,
  canTransitionOrder,
  evaluatePaymentSubmissionWarnings,
  formatINR,
  isSafeImageArchivePath,
  matchBulkImagesForRow,
  paiseToRupeesString,
  parseProductCsv,
  rupeesToPaise,
  sanitizeInternalRedirect,
  validateBulkListingRows,
} from '../../packages/business-logic/src';
import { validateImageMagicBytes } from '../../packages/validation/src';

describe('Order State Machine', () => {
  it('permits valid lifecycle transitions', () => {
    expect(canTransitionOrder('ORDER_PLACED', 'ORDER_ACCEPTED')).toBe(true);
    expect(canTransitionOrder('ORDER_ACCEPTED', 'AWAITING_PAYMENT')).toBe(true);
    expect(canTransitionOrder('AWAITING_PAYMENT', 'PAYMENT_UNDER_VERIFICATION')).toBe(true);
    expect(canTransitionOrder('PAYMENT_UNDER_VERIFICATION', 'READY_TO_DISPATCH')).toBe(true);
    expect(canTransitionOrder('READY_TO_DISPATCH', 'DISPATCHED')).toBe(true);
    expect(canTransitionOrder('DISPATCHED', 'DELIVERY_VERIFICATION_PENDING')).toBe(true);
    expect(canTransitionOrder('DELIVERY_VERIFICATION_PENDING', 'DELIVERED')).toBe(true);
  });

  it('blocks illegal jumps such as unpaid dispatch or delivered reversal', () => {
    expect(canTransitionOrder('ORDER_PLACED', 'DISPATCHED')).toBe(false);
    expect(canTransitionOrder('AWAITING_PAYMENT', 'DISPATCHED')).toBe(false);
    expect(canTransitionOrder('DELIVERED', 'ORDER_CANCELLED')).toBe(false);
    expect(() => assertValidOrderTransition('ORDER_PLACED', 'DELIVERED')).toThrow();
  });
});

describe('Exact Integer Paise Money Math', () => {
  it('converts rupees to exact integer paise without floating-point drift', () => {
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise(100)).toBe(10000);
    expect(paiseToRupeesString(1999)).toBe('19.99');
    expect(formatINR(125000)).toContain('1,250');
    expect(calculateDiscountPercent(100000, 75000)).toBe(25);
  });

  it('computes subtotal, percentage coupon with cap, shipping, and GST accurately', () => {
    const totals = calculateCartTotals(
      [{ selling_price_paise: 50000, gst_rate_bps: 1800, quantity: 2 }],
      {
        defaultShippingPaise: 5000,
        freeShippingThresholdPaise: 150000,
        coupon: {
          discount_type: 'PERCENTAGE',
          discount_value: 20,
          min_order_paise: 50000,
          max_discount_paise: 15000,
        },
      }
    );

    expect(totals.subtotalPaise).toBe(100000);
    expect(totals.discountPaise).toBe(15000); // capped at Rs 150
    expect(totals.shippingPaise).toBe(5000); // 85000 < 150000
    expect(totals.taxPaise).toBe(18000); // 18% of 100000
    expect(totals.totalPaise).toBe(108000);
  });
});

describe('UPI Intent & Suspicious Payment Warnings', () => {
  it('builds valid UPI URI and app deep links', () => {
    const uri = buildUpiIntentUri({
      upiId: 'indiabizz@sbi',
      accountHolderName: 'INDIABIZZ',
      orderNumber: 'IBZ-20261206-ABC123',
      amountPaise: 249950,
    });
    expect(uri.startsWith('upi://pay?')).toBe(true);
    expect(uri).toContain('pa=indiabizz%40sbi');
    expect(uri).toContain('am=2499.50');
    expect(uri).toContain('cu=INR');

    const links = buildUpiAppDeepLinks(uri);
    expect(links.gpay.startsWith('tez://upi/pay?')).toBe(true);
    expect(links.phonepe.startsWith('phonepe://pay?')).toBe(true);
    expect(links.paytm.startsWith('paytmmp://pay?')).toBe(true);
    expect(links.bhim.startsWith('bhim://upi/pay?')).toBe(true);
  });

  it('flags duplicate UTR, amount mismatch, previously verified UTR, and reused hash', () => {
    const flags = evaluatePaymentSubmissionWarnings({
      expectedAmountPaise: 10000,
      paidAmountPaise: 9000,
      utrNumber: 'UTR999888777',
      screenshotSha256: 'a'.repeat(64),
      existingUtrs: ['UTR999888777'],
      verifiedUtrs: ['UTR999888777'],
      existingHashes: ['a'.repeat(64)],
      isLatePayment: true,
    });

    expect(flags).toContain('AMOUNT_MISMATCH');
    expect(flags).toContain('DUPLICATE_UTR');
    expect(flags).toContain('PREVIOUSLY_VERIFIED_UTR');
    expect(flags).toContain('REUSED_SCREENSHOT_HASH');
    expect(flags).toContain('LATE_PAYMENT_REPORT');
  });
});

describe('Security & Input Validation', () => {
  it('rejects open redirects', () => {
    expect(sanitizeInternalRedirect('https://evil.com')).toBe('/');
    expect(sanitizeInternalRedirect('//evil.com')).toBe('/');
    expect(sanitizeInternalRedirect('/orders/123')).toBe('/orders/123');
  });

  it('validates real JPEG/PNG/WEBP magic bytes and rejects non-images', () => {
    expect(validateImageMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toEqual({
      valid: true,
      detectedMime: 'image/jpeg',
    });
    expect(validateImageMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toEqual({
      valid: true,
      detectedMime: 'image/png',
    });
    // MZ executable spoofed as .jpg
    expect(validateImageMagicBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0, 0, 0, 0, 0, 0, 0, 0])).valid).toBe(false);
  });

  it('validates bulk CSV products and detects duplicate SKUs or invalid pricing', () => {
    const csv = [
      'sku,name,brand,category_slug,subcategory_slug,colour,size,mrp_rupees,selling_price_rupees,stock,gst_percent,hsn_code,warranty,description',
      'SKU-1,Gold Watch,Indiabizz,watches,,Black,Free,5000,3999,15,18,9102,1 Year,Luxury watch',
      'SKU-1,Dup Watch,Indiabizz,watches,,Black,Free,5000,3999,10,18,9102,1 Year,Dup',
    ].join('\n');

    const res = parseProductCsv(csv);
    expect(res.rows.length).toBe(1);
    expect(res.errors.length).toBe(1);
    expect(res.errors[0]?.message).toContain('Duplicate SKU');
  });
});

describe('Bulk Product Listing, 1,000-Row Performance & ZIP Image Matching', () => {
  it('validates 1,000 product rows rapidly and flags duplicate SKUs & invalid pricing', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({
      SKU: `IND${String(i + 1).padStart(4, '0')}`,
      Product_Name: `Product ${i + 1}`,
      Brand: 'INDIABIZZ',
      Category: i % 2 === 0 ? 'Watches' : 'Electronics',
      Subcategory: '',
      MRP: 2000,
      Selling_Price: 1499,
      Stock: 25,
    }));
    // Inject one duplicate SKU and one invalid price (selling > MRP)
    rows.push({
      SKU: 'IND0001',
      Product_Name: 'Dup Product',
      Brand: 'INDIABIZZ',
      Category: 'Watches',
      Subcategory: '',
      MRP: 2000,
      Selling_Price: 1499,
      Stock: 5,
    });
    rows.push({
      SKU: 'IND9999',
      Product_Name: 'Bad Price',
      Brand: 'INDIABIZZ',
      Category: 'Watches',
      Subcategory: '',
      MRP: 1000,
      Selling_Price: 1500,
      Stock: 5,
    });

    const t0 = performance.now();
    const res = validateBulkListingRows(rows);
    const elapsedMs = performance.now() - t0;

    expect(res.validRows.length).toBe(1000);
    expect(res.errors.length).toBe(2);
    expect(res.duplicateSkus).toEqual(['IND0001']);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it('matches SKU-named images and rejects unsafe ZIP paths (zip-slip)', () => {
    expect(isSafeImageArchivePath('../../etc/passwd.jpg').safe).toBe(false);
    expect(isSafeImageArchivePath('__MACOSX/._IND001.jpg').safe).toBe(false);
    expect(isSafeImageArchivePath('images/IND001.jpg')).toEqual({ safe: true, basename: 'IND001.jpg' });

    const matched = matchBulkImagesForRow(
      { sku: 'IND001', variantSku: 'IND001', mainImage: '', additionalImages: [] },
      ['IND001.jpg', 'IND001_1.jpg', 'IND001_2.jpg', 'IND002.jpg']
    );
    expect(matched.mainMatch).toBe('IND001.jpg');
    expect(matched.additionalMatches).toEqual(['IND001_1.jpg', 'IND001_2.jpg']);
  });
});
