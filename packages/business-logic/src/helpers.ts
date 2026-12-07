import { PaymentWarningFlag } from '@indiabizz/shared-types';
import { csvProductRowSchema } from '@indiabizz/validation';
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
