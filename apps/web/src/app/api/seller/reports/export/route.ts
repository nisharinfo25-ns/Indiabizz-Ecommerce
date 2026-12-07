import { NextRequest, NextResponse } from 'next/server';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { paiseToRupeesString } from '@indiabizz/business-logic';
import { requireSellerAuth } from '@/lib/auth-guards';
import { toUserFriendlyError } from '@/lib/format-error';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSellerAuth();
    const { searchParams } = new URL(req.url);
    const start = searchParams.get('start') || new Date(Date.now() - 30 * 86400000).toISOString();
    const end = searchParams.get('end') || new Date().toISOString();

    const client = new IndiabizzApiClient(auth.supabase);
    const report = await client.getSalesReport(start, end);

    const lines = [
      'Section,Label,Count/Units,Amount (INR)',
      `Summary,Total Orders,${report.summary.total_orders},`,
      `Summary,Verified Payments,${report.summary.verified_payments_count},${paiseToRupeesString(report.summary.verified_sales_paise)}`,
      `Summary,Pending Payments,${report.summary.pending_payments_count},`,
      `Summary,Dispatched Orders,${report.summary.dispatched_count},`,
      `Summary,Delivered Orders,${report.summary.delivered_count},${paiseToRupeesString(report.summary.delivered_order_value_paise)}`,
      ...report.daily.map(
        (d) => `Daily (IST),${d.day},${d.verified_orders_count},${paiseToRupeesString(d.verified_sales_paise)}`
      ),
      ...report.by_category.map(
        (c) => `Category,"${c.category_name.replace(/"/g, '""')}",${c.units_sold},${paiseToRupeesString(c.revenue_paise)}`
      ),
      ...report.by_product.map(
        (p) => `Product,"${p.product_name.replace(/"/g, '""')} (${p.sku})",${p.units_sold},${paiseToRupeesString(p.revenue_paise)}`
      ),
    ];

    return new NextResponse(lines.join('\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="indiabizz-report-${start.slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
