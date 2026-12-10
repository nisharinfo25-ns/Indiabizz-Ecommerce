import { PaymentWarningFlag } from '@indiabizz/shared-types';
import { bulkListingRowSchema, csvProductRowSchema } from '@indiabizz/validation';
import { paiseToRupeesString, rupeesToPaise } from './money';

export function formatISTDateTime(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatISTDate(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function buildUpiIntentUri(params: {
  upiId: string;
  accountHolderName: string;
  orderNumber: string;
  amountPaise: number;
}): string {
  const amount = paiseToRupeesString(params.amountPaise);
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.accountHolderName.trim(),
    tr: params.orderNumber.trim(),
    tn: `Order ${params.orderNumber.trim()}`,
    am: amount,
    cu: 'INR',
  });
  return `upi://pay?${query.toString()}`;
}

export function buildUpiAppDeepLinks(upiUri: string): {
  generic: string;
  gpay: string;
  phonepe: string;
  paytm: string;
  bhim: string;
} {
  const qs = upiUri.replace(/^upi:\/\/pay\?/, '');
  return {
    generic: upiUri,
    gpay: `tez://upi/pay?${qs}`,
    phonepe: `phonepe://pay?${qs}`,
    paytm: `paytmmp://pay?${qs}`,
    bhim: `bhim://upi/pay?${qs}`,
  };
}

export function evaluatePaymentSubmissionWarnings(input: {
  expectedAmountPaise: number;
  paidAmountPaise: number;
  utrNumber: string;
  screenshotSha256: string;
  existingUtrs: string[];
  verifiedUtrs: string[];
  existingHashes: string[];
  isLatePayment?: boolean;
}): PaymentWarningFlag[] {
  const flags: PaymentWarningFlag[] = [];
  const normUtr = input.utrNumber.trim().toUpperCase();

  if (!normUtr || normUtr.length < 6 || !input.screenshotSha256) {
    flags.push('MISSING_INFORMATION');
  }
  if (input.paidAmountPaise !== input.expectedAmountPaise) {
    flags.push('AMOUNT_MISMATCH');
  }
  if (input.verifiedUtrs.some((u) => u.trim().toUpperCase() === normUtr)) {
    flags.push('PREVIOUSLY_VERIFIED_UTR');
  }
  if (input.existingUtrs.some((u) => u.trim().toUpperCase() === normUtr)) {
    flags.push('DUPLICATE_UTR');
  }
  if (input.existingHashes.includes(input.screenshotSha256)) {
    flags.push('REUSED_SCREENSHOT_HASH');
  }
  if (input.isLatePayment) {
    flags.push('LATE_PAYMENT_REPORT');
  }

  return Array.from(new Set(flags));
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function sanitizeInternalRedirect(path: string | null | undefined, fallback = '/'): string {
  if (!path) return fallback;
  const trimmed = path.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  return trimmed;
}

export interface ParsedCsvProduct {
  sku: string;
  name: string;
  brand: string;
  category_slug: string;
  subcategory_slug: string;
  colour: string;
  size: string;
  mrp_paise: number;
  selling_price_paise: number;
  stock: number;
  gst_rate_bps: number;
  hsn_code: string;
  warranty: string;
  description: string;
}

export function parseProductCsv(csvText: string): {
  rows: ParsedCsvProduct[];
  errors: Array<{ line: number; message: string }>;
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { rows: [], errors: [{ line: 1, message: 'CSV must include header row and at least one product row.' }] };
  }

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]!).map((h) => h.toLowerCase());
  const rows: ParsedCsvProduct[] = [];
  const errors: Array<{ line: number; message: string }> = [];
  const seenSkus = new Set<string>();

  for (let idx = 1; idx < lines.length; idx++) {
    const values = splitCsvLine(lines[idx]!);
    const raw: Record<string, string> = {};
    headers.forEach((h, i) => {
      raw[h] = values[i] ?? '';
    });

    const parsed = csvProductRowSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push({
        line: idx + 1,
        message: parsed.error.issues.map((iss) => `${iss.path.join('.')}: ${iss.message}`).join('; '),
      });
      continue;
    }

    const d = parsed.data;
    if (seenSkus.has(d.sku.toUpperCase())) {
      errors.push({ line: idx + 1, message: `Duplicate SKU in CSV: ${d.sku}` });
      continue;
    }
    seenSkus.add(d.sku.toUpperCase());

    const mrpPaise = rupeesToPaise(d.mrp_rupees.toFixed(2));
    const sellingPaise = rupeesToPaise(d.selling_price_rupees.toFixed(2));
    if (sellingPaise > mrpPaise) {
      errors.push({ line: idx + 1, message: `Selling price exceeds MRP for SKU ${d.sku}` });
      continue;
    }

    rows.push({
      sku: d.sku,
      name: d.name,
      brand: d.brand,
      category_slug: d.category_slug,
      subcategory_slug: d.subcategory_slug,
      colour: d.colour,
      size: d.size,
      mrp_paise: mrpPaise,
      selling_price_paise: sellingPaise,
      stock: d.stock,
      gst_rate_bps: Math.round(d.gst_percent * 100),
      hsn_code: d.hsn_code,
      warranty: d.warranty,
      description: d.description,
    });
  }

  return { rows, errors };
}

export const BULK_TEMPLATE_COLUMNS = [
  'SKU',
  'Product_Name',
  'Brand',
  'Category',
  'Subcategory',
  'Short_Description',
  'Description',
  'MRP',
  'Selling_Price',
  'Stock',
  'Colour',
  'Size',
  'Variant_SKU',
  'Weight',
  'Shipping_Charge',
  'Main_Image',
  'Additional_Images',
  'Specifications',
  'Product_Status',
  'Featured',
] as const;

export const BULK_SAMPLE_ROWS: Array<Record<(typeof BULK_TEMPLATE_COLUMNS)[number], string | number>> = [
  {
    SKU: 'IND001',
    Product_Name: 'INDIABIZZ Sovereign Chronograph Watch',
    Brand: 'INDIABIZZ',
    Category: 'Watches',
    Subcategory: 'Analog Watches',
    Short_Description: 'Black and gold stainless steel analog chronograph watch',
    Description: 'Precision quartz chronograph with sapphire coated glass and 5ATM water resistance.',
    MRP: 4999,
    Selling_Price: 3499,
    Stock: 25,
    Colour: 'Black Gold',
    Size: '42mm',
    Variant_SKU: 'IND001-BG-42',
    Weight: 180,
    Shipping_Charge: 0,
    Main_Image: 'IND001.jpg',
    Additional_Images: 'IND001_1.jpg,IND001_2.jpg',
    Specifications: 'Movement:Quartz|Strap:Stainless Steel|Water Resistance:5ATM',
    Product_Status: 'Published',
    Featured: 'TRUE',
  },
  {
    SKU: 'IND002',
    Product_Name: 'Acoustic Pro Wireless Earbuds',
    Brand: 'INDIABIZZ Audio',
    Category: 'Electronics',
    Subcategory: 'Audio',
    Short_Description: 'Active noise cancelling wireless earbuds with matte black case',
    Description: '40-hour total playback with USB-C fast charging and crisp call clarity.',
    MRP: 2999,
    Selling_Price: 1999,
    Stock: 50,
    Colour: 'Matte Black',
    Size: 'Standard',
    Variant_SKU: 'IND002-BLK',
    Weight: 95,
    Shipping_Charge: 49,
    Main_Image: 'IND002.jpg',
    Additional_Images: 'IND002_1.jpg',
    Specifications: 'Bluetooth:5.3|Battery:40 Hours|Charging:USB-C',
    Product_Status: 'Published',
    Featured: 'FALSE',
  },
];

export interface ValidatedBulkProductRow {
  rowNumber: number;
  sku: string;
  variantSku: string;
  productName: string;
  brand: string;
  categoryName: string;
  subcategoryName: string;
  shortDescription: string;
  description: string;
  mrpPaise: number;
  sellingPricePaise: number;
  stock: number;
  colour: string;
  size: string;
  weightGrams: number;
  shippingChargePaise: number;
  mainImage: string;
  additionalImages: string[];
  specifications: Record<string, string>;
  isActive: boolean;
  isFeatured: boolean;
}

export interface BulkRowValidationError {
  rowNumber: number;
  sku: string;
  message: string;
  raw: Record<string, unknown>;
}

/**
 * Prevents zip-slip traversal and rejects non-image entries during ZIP archive extraction.
 */
export function isSafeImageArchivePath(entryName: string): { safe: boolean; basename: string } {
  const normalized = entryName.replace(/\\/g, '/').trim();
  if (!normalized || normalized.endsWith('/')) return { safe: false, basename: '' };
  if (normalized.includes('..') || normalized.startsWith('/')) return { safe: false, basename: '' };
  const basename = normalized.split('/').pop() || '';
  if (!/\.(jpe?g|png|webp)$/i.test(basename)) return { safe: false, basename: '' };
  if (basename.startsWith('._') || normalized.includes('__MACOSX')) return { safe: false, basename: '' };
  return { safe: true, basename };
}

export function validateBulkListingRows(rawRows: Array<Record<string, unknown>>): {
  validRows: ValidatedBulkProductRow[];
  errors: BulkRowValidationError[];
  duplicateSkus: string[];
} {
  const validRows: ValidatedBulkProductRow[] = [];
  const errors: BulkRowValidationError[] = [];
  const seenVariantSkus = new Set<string>();
  const duplicateSkus = new Set<string>();

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2; // 1-indexed + header row
    // Normalize flexible header casing/spaces
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      const cleanKey = k.trim().replace(/\s+/g, '_').toLowerCase();
      norm[cleanKey] = v;
    }

    const mapped = {
      SKU: String(norm['sku'] ?? ''),
      Product_Name: String(norm['product_name'] ?? ''),
      Brand: String(norm['brand'] ?? ''),
      Category: String(norm['category'] ?? norm['category_slug'] ?? ''),
      Subcategory: String(norm['subcategory'] ?? norm['subcategory_slug'] ?? ''),
      Short_Description: String(norm['short_description'] ?? ''),
      Description: String(norm['description'] ?? ''),
      MRP: norm['mrp'] ?? norm['mrp_rupees'] ?? '',
      Selling_Price: norm['selling_price'] ?? norm['selling_price_rupees'] ?? '',
      Stock: norm['stock'] ?? 0,
      Colour: String(norm['colour'] ?? norm['color'] ?? ''),
      Size: String(norm['size'] ?? ''),
      Variant_SKU: String(norm['variant_sku'] ?? ''),
      Weight: norm['weight'] ?? 0,
      Shipping_Charge: norm['shipping_charge'] ?? 0,
      Main_Image: String(norm['main_image'] ?? ''),
      Additional_Images: String(norm['additional_images'] ?? ''),
      Specifications: String(norm['specifications'] ?? ''),
      Product_Status: String(norm['product_status'] ?? 'Published'),
      Featured: String(norm['featured'] ?? 'FALSE'),
    };

    const parsed = bulkListingRowSchema.safeParse(mapped);
    if (!parsed.success) {
      errors.push({
        rowNumber,
        sku: mapped.SKU || `ROW-${rowNumber}`,
        message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        raw,
      });
      return;
    }

    const d = parsed.data;
    const effectiveSku = (d.Variant_SKU || d.SKU).trim();
    const skuKey = effectiveSku.toUpperCase();
    if (seenVariantSkus.has(skuKey)) {
      duplicateSkus.add(effectiveSku);
      errors.push({
        rowNumber,
        sku: effectiveSku,
        message: `Duplicate SKU / Variant_SKU "${effectiveSku}" in uploaded sheet`,
        raw,
      });
      return;
    }
    seenVariantSkus.add(skuKey);

    const specs: Record<string, string> = {};
    if (d.Specifications) {
      for (const pair of d.Specifications.split('|')) {
        const [sk, sv] = pair.split(':');
        if (sk?.trim() && sv?.trim()) specs[sk.trim()] = sv.trim();
      }
    }

    validRows.push({
      rowNumber,
      sku: d.SKU.trim(),
      variantSku: effectiveSku,
      productName: d.Product_Name,
      brand: d.Brand,
      categoryName: d.Category,
      subcategoryName: d.Subcategory,
      shortDescription: d.Short_Description,
      description: d.Description,
      mrpPaise: rupeesToPaise(d.MRP.toFixed(2)),
      sellingPricePaise: rupeesToPaise(d.Selling_Price.toFixed(2)),
      stock: d.Stock,
      colour: d.Colour,
      size: d.Size,
      weightGrams: Math.round(d.Weight),
      shippingChargePaise: rupeesToPaise(d.Shipping_Charge.toFixed(2)),
      mainImage: d.Main_Image.trim(),
      additionalImages: d.Additional_Images
        ? d.Additional_Images.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
      specifications: specs,
      isActive: !['draft', 'inactive', 'unpublished', 'false', '0'].includes(d.Product_Status.toLowerCase()),
      isFeatured: ['true', 'yes', '1'].includes(d.Featured.toLowerCase()),
    });
  });

  return { validRows, errors, duplicateSkus: Array.from(duplicateSkus) };
}

/**
 * Matches uploaded image filenames to a product row by explicit filename OR SKU convention:
 *   IND001.jpg -> Main image
 *   IND001_1.jpg, IND001_2.jpg -> Additional images
 */
export function matchBulkImagesForRow(
  row: Pick<ValidatedBulkProductRow, 'sku' | 'variantSku' | 'mainImage' | 'additionalImages'>,
  availableImageNames: string[]
): { mainMatch: string | null; additionalMatches: string[] } {
  const byLower = new Map<string, string>();
  for (const name of availableImageNames) {
    byLower.set(name.toLowerCase(), name);
  }

  const findByStem = (stem: string): string | null => {
    const s = stem.toLowerCase();
    for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
      const hit = byLower.get(`${s}.${ext}`);
      if (hit) return hit;
    }
    return null;
  };

  let mainMatch: string | null = null;
  if (row.mainImage) {
    mainMatch = byLower.get(row.mainImage.toLowerCase()) ?? null;
  }
  if (!mainMatch) {
    mainMatch = findByStem(row.variantSku) ?? findByStem(row.sku);
  }

  const additionalSet = new Set<string>();
  for (const explicitName of row.additionalImages) {
    const hit = byLower.get(explicitName.toLowerCase());
    if (hit && hit !== mainMatch) additionalSet.add(hit);
  }

  const prefixes = [row.variantSku.toLowerCase(), row.sku.toLowerCase()];
  for (const name of availableImageNames) {
    const lower = name.toLowerCase();
    if (name === mainMatch) continue;
    for (const pref of prefixes) {
      if (
        lower.startsWith(`${pref}_`) ||
        lower.startsWith(`${pref}-`)
      ) {
        additionalSet.add(name);
      }
    }
  }

  return {
    mainMatch,
    additionalMatches: Array.from(additionalSet).sort(),
  };
}
