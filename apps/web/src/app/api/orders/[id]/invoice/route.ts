import { NextRequest, NextResponse } from 'next/server';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import { requireCustomerAuth } from '@/lib/auth-guards';
import { toUserFriendlyError } from '@/lib/format-error';

function escapeHtml(val: string | null | undefined): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBarcodeSvg(code: string): string {
  const chars = code.split('');
  let x = 4;
  const bars: string[] = [];
  for (const ch of chars) {
    const codeVal = ch.charCodeAt(0);
    for (let b = 0; b < 5; b++) {
      const w = ((codeVal >> b) & 1) ? 3 : 1.5;
      if (b % 2 === 0) {
        bars.push(`<rect x="${x}" y="0" width="${w}" height="38" fill="#111" />`);
      }
      x += w + 1.5;
    }
    x += 2;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(x + 6)}" height="54" viewBox="0 0 ${Math.ceil(x + 6)} 54">${bars.join('')}<text x="${Math.ceil((x + 6) / 2)}" y="51" font-family="monospace" font-size="10" text-anchor="middle" fill="#111">${escapeHtml(code)}</text></svg>`;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireCustomerAuth();
    const { id } = await context.params;
    const format = new URL(req.url).searchParams.get('format') || 'invoice';
    const client = new IndiabizzApiClient(auth.supabase);
    const [order, store] = await Promise.all([
      client.getOrderDetail(id),
      client.getStoreSettings(),
    ]);

    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }
    if (!auth.isSeller && order.customer_id !== auth.userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const addr = order.shipping_address_snapshot;
    const verifiedPayment = (order.payment_verifications ?? []).find((p) => p.decision === 'VERIFIED');
    const shipment = order.shipments?.[0];
    const barcodeSvg = renderBarcodeSvg(order.order_number);

    if (format === 'label') {
      const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><title>Shipping Label ${escapeHtml(order.order_number)}</title>
<style>
  body { font-family: Arial, sans-serif; margin: 16px; color: #111; }
  .label { width: 4in; border: 2px solid #111; padding: 14px; }
  .top { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #111; padding-bottom: 8px; }
  .logo { background: #000; padding: 6px 10px; border-radius: 4px; }
  .logo img { height: 26px; display: block; }
  .box { margin-top: 10px; border-bottom: 1px dashed #666; padding-bottom: 8px; font-size: 12px; }
  .barcode { margin-top: 10px; text-align: center; }
  @media print { button { display: none; } body { margin: 0; } }
</style></head>
<body>
  <div class="label">
    <div class="top">
      <div class="logo"><img src="/brand/logo.png" alt="INDIABIZZ" /></div>
      <div style="text-align:right;font-size:11px;"><strong>PREPAID / VERIFIED</strong><br/>${escapeHtml(order.order_number)}</div>
    </div>
    <div class="box">
      <strong>SHIP TO:</strong><br/>
      <strong style="font-size:14px;">${escapeHtml(addr.recipient_name)}</strong><br/>
      ${escapeHtml(addr.door_number)}, ${escapeHtml(addr.street)}, ${escapeHtml(addr.area)}<br/>
      ${escapeHtml(addr.city)}, ${escapeHtml(addr.state)} — <strong>${escapeHtml(addr.pincode)}</strong><br/>
      Ph: ${escapeHtml(addr.mobile_number)}
    </div>
    <div class="box">
      <strong>FROM:</strong> ${escapeHtml(store?.business_name || 'INDIABIZZ')}<br/>
      ${escapeHtml(store?.business_address || '')}<br/>
      Ph: ${escapeHtml(store?.contact_phone || '')}
    </div>
    <div class="box">
      <strong>Items:</strong> ${(order.order_items ?? []).map((i) => `${escapeHtml(i.sku)} x${i.quantity}`).join(', ')}<br/>
      ${shipment ? `Courier: ${escapeHtml(shipment.custom_courier_name || shipment.courier_company)} | AWB: ${escapeHtml(shipment.awb_number)}` : ''}
    </div>
    <div class="barcode">${barcodeSvg}</div>
  </div>
  <button style="margin-top:12px;padding:8px 14px;" onclick="window.print()">Print Shipping Label</button>
</body></html>`;
      return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }

    const rowsHtml = (order.order_items ?? [])
      .map(
        (item, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(item.product_name)}</strong><br/><small>SKU: ${escapeHtml(item.sku)}${item.colour ? ` | ${escapeHtml(item.colour)}` : ''}${item.size ? ` | ${escapeHtml(item.size)}` : ''}</small></td>
        <td>${escapeHtml(item.hsn_code || '—')}</td>
        <td>${item.quantity}</td>
        ${format === 'packing' ? '' : `<td>${formatINR(item.unit_price_paise)}</td><td>${formatINR(item.line_tax_paise)}</td><td style="text-align:right">${formatINR(item.line_total_paise + item.line_tax_paise)}</td>`}
      </tr>`
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${format === 'packing' ? 'Packing Slip' : 'Tax Invoice'} ${escapeHtml(order.order_number)} - INDIABIZZ</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111; margin: 28px; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #D4AF37; padding-bottom: 14px; }
    .logo-box { background: #000; padding: 10px 16px; border-radius: 6px; display: inline-block; }
    .logo-box img { height: 40px; width: auto; display: block; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 20px; }
    .card { border: 1px solid #ddd; padding: 12px; border-radius: 6px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 13px; }
    th, td { border-bottom: 1px solid #e5e5e5; padding: 8px; text-align: left; }
    th { background: #f8f5eb; }
    .totals { width: 320px; margin-left: auto; margin-top: 16px; font-size: 13px; }
    .totals td { padding: 5px 8px; }
    .grand { font-weight: bold; font-size: 15px; border-top: 2px solid #111; }
    .print-btn { margin-top: 16px; padding: 8px 16px; background: #000; color: #D4AF37; border: 1px solid #D4AF37; cursor: pointer; }
    @media print { .print-btn { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="logo-box"><img src="/brand/logo.png" alt="INDIABIZZ" /></div>
      <div style="margin-top:6px;font-size:12px;color:#555;">${escapeHtml(store?.business_address || '')}${store?.gstin ? ` | GSTIN: ${escapeHtml(store.gstin)}` : ''}</div>
    </div>
    <div style="text-align:right">
      <h2 style="margin:0;">${format === 'packing' ? 'PACKING SLIP' : 'TAX INVOICE / ORDER SUMMARY'}</h2>
      <div>Order #: <strong>${escapeHtml(order.order_number)}</strong></div>
      <div>Date (IST): ${escapeHtml(formatISTDateTime(order.created_at))}</div>
      <div style="margin-top:6px;">${barcodeSvg}</div>
    </div>
  </div>
  <div class="grid">
    <div class="card">
      <strong>Deliver To:</strong><br/>
      ${escapeHtml(addr.recipient_name)}<br/>
      ${escapeHtml(addr.door_number)}, ${escapeHtml(addr.street)}<br/>
      ${escapeHtml(addr.area)}${addr.landmark ? `, ${escapeHtml(addr.landmark)}` : ''}<br/>
      ${escapeHtml(addr.city)}, ${escapeHtml(addr.state)} - ${escapeHtml(addr.pincode)}<br/>
      Phone: ${escapeHtml(addr.mobile_number)} | Email: ${escapeHtml(addr.email)}
    </div>
    <div class="card">
      <strong>Payment &amp; Dispatch Details:</strong><br/>
      Payment Status: ${escapeHtml(order.payment_status)}<br/>
      ${verifiedPayment ? `Verified UTR: ${escapeHtml(verifiedPayment.verified_utr)}<br/>Verified Amount: ${formatINR(verifiedPayment.verified_amount_paise ?? order.total_paise)}<br/>` : ''}
      ${shipment ? `Courier: ${escapeHtml(shipment.custom_courier_name || shipment.courier_company)}<br/>AWB: ${escapeHtml(shipment.awb_number)}<br/>Dispatch Date: ${escapeHtml(shipment.dispatch_date)}` : 'Courier dispatch pending'}
    </div>
  </div>
  <table>
    <thead>
      <tr><th>#</th><th>Item &amp; SKU</th><th>HSN</th><th>Qty</th>${format === 'packing' ? '' : '<th>Unit Price</th><th>Tax</th><th style="text-align:right">Total</th>'}</tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  ${
    format === 'packing'
      ? ''
      : `<table class="totals">
    <tr><td>Subtotal</td><td style="text-align:right">${formatINR(order.subtotal_paise)}</td></tr>
    <tr><td>Discount${order.coupon_code ? ` (${escapeHtml(order.coupon_code)})` : ''}</td><td style="text-align:right">-${formatINR(order.discount_paise)}</td></tr>
    <tr><td>Shipping</td><td style="text-align:right">${formatINR(order.shipping_paise)}</td></tr>
    <tr><td>Tax (GST)</td><td style="text-align:right">${formatINR(order.tax_paise)}</td></tr>
    <tr class="grand"><td>Total Payable</td><td style="text-align:right">${formatINR(order.total_paise)}</td></tr>
  </table>`
  }
  <p style="font-size:11px;color:#666;margin-top:24px;">INDIABIZZ — Support: ${escapeHtml(store?.support_email || '')} ${escapeHtml(store?.contact_phone || '')}</p>
  <button class="print-btn" onclick="window.print()">Print A4 ${format === 'packing' ? 'Packing Slip' : 'Invoice'}</button>
</body>
</html>`;

    return new NextResponse(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
