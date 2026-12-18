import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { getServerSupabaseClient } from '@/lib/supabase/server';

const schema = z.object({
  customerName: z.string().trim().min(2).max(120),
  customerEmail: z.string().trim().email().max(200),
  mobileNumber: z.string().trim().max(20).optional().default(''),
  orderId: z.string().trim().max(100).optional().nullable(),
  category: z.enum(['Product Enquiry','Order Related Issue','Payment Related Issue','Delivery Related Issue','Incorrect Product Information','Account Related Issue','Technical Issue','Other']),
  subject: z.string().trim().min(3).max(150),
  description: z.string().trim().min(10).max(3000),
});

function makeTicketNumber() {
  const d = new Date();
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth()+1).padStart(2,'0')}${String(d.getUTCDate()).padStart(2,'0')}`;
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `IB-SUP-${ymd}-${rand}`;
}

async function sendSupportEmail(payload: {
  ticketNumber: string; customerName: string; customerEmail: string; mobileNumber: string;
  orderId?: string | null; category: string; subject: string; description: string; requestRef: string;
}) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;
  const to = process.env.SUPPORT_EMAIL || 'indiabizz.co@gmail.com';
  if (!host || !user || !pass || !from) {
    return { status: 'SKIPPED' as const, error: 'SMTP not configured' };
  }
  try {
    // @ts-ignore - nodemailer is an optional runtime dependency for SMTP delivery
    const nodemailer = await import('nodemailer');
    const transporter = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } });
    const text = [
      'IndiaBizz Customer Support Request',
      '',
      `Ticket ID: ${payload.ticketNumber}`,
      `Customer Name: ${payload.customerName}`,
      `Customer Email: ${payload.customerEmail}`,
      `Mobile Number: ${payload.mobileNumber || '-'}`,
      `Order ID: ${payload.orderId || '-'}`,
      `Query Category: ${payload.category}`,
      `Subject: ${payload.subject}`,
      `Description: ${payload.description}`,
      `Request Reference ID: ${payload.requestRef}`,
      `Submitted Date and Time: ${new Date().toISOString()}`,
    ].join('\n');
    await transporter.sendMail({
      from,
      to,
      replyTo: payload.customerEmail,
      subject: `[IndiaBizz Support] ${payload.ticketNumber} - ${payload.subject}`,
      text,
    });
    // Optional acknowledgement to customer (best-effort)
    try {
      await transporter.sendMail({
        from,
        to: payload.customerEmail,
        subject: `We received your request (${payload.ticketNumber}) - IndiaBizz`,
        text: `Hi ${payload.customerName},\n\nYour support request has been received.\nTicket ID: ${payload.ticketNumber}\nSubject: ${payload.subject}\n\nOur support team will review your request and contact you through your registered email address.\n\nThank you for shopping with IndiaBizz.`,
      });
    } catch { /* acknowledgement is best-effort */ }
    return { status: 'SENT' as const, error: null };
  } catch (e) {
    return { status: 'FAILED' as const, error: e instanceof Error ? e.message.slice(0, 300) : 'Email delivery failed' };
  }
}

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'support-ticket', 8, 300);
  if (limited) return limited;
  const requestRef = crypto.randomUUID();
  try {
    const body = schema.parse(await req.json());
    const supabase = await getServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();

    let orderNumber: string | null = null;
    let resolvedOrderId: string | null = null;
    if (body.orderId) {
      if (!user) return NextResponse.json({ error: 'Please sign in to submit an order-related query.' }, { status: 401 });
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.orderId);
      let order: { id: string; order_number: string; customer_id: string } | null = null;
      if (isUuid) {
        const { data } = await supabase.from('orders').select('id, order_number, customer_id').eq('id', body.orderId).maybeSingle();
        order = data as any;
      }
      if (!order) {
        const { data } = await supabase.from('orders').select('id, order_number, customer_id').eq('order_number', body.orderId).eq('customer_id', user.id).maybeSingle();
        order = data as any;
      }
      if (!order || order.customer_id !== user.id) {
        return NextResponse.json({ error: 'Order not found for this account.' }, { status: 404 });
      }
      orderNumber = order.order_number;
      resolvedOrderId = order.id;
    }

    const ticketNumber = makeTicketNumber();
    const mail = await sendSupportEmail({ ...body, ticketNumber, requestRef });

    const { data: ticket, error } = await supabase.from('support_tickets').insert({
      ticket_number: ticketNumber,
      user_id: user?.id ?? null,
      customer_name: body.customerName,
      customer_email: body.customerEmail,
      mobile_number: body.mobileNumber || '',
      order_id: resolvedOrderId,
      order_number: orderNumber,
      category: body.category,
      subject: body.subject,
      description: body.description,
      status: 'OPEN',
      email_delivery_status: mail.status,
      email_delivery_error: mail.error,
      email_sent_at: mail.status === 'SENT' ? new Date().toISOString() : null,
    }).select('id, ticket_number, status, email_delivery_status, created_at').single();
    if (error) throw error;

    // Best-effort history row (may be blocked by RLS for anon; ignore).
    try {
      await supabase.from('support_ticket_status_history').insert({
        ticket_id: ticket.id, old_status: null, new_status: 'OPEN', changed_by: user?.id ?? null, note: 'Ticket created'
      });
    } catch { /* ignore */ }

    return NextResponse.json({ success: true, ticket, requestRef, emailDeliveryStatus: mail.status }, { status: 201 });
  } catch (err) {
    console.error('[support ticket]', requestRef, err);
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: err.issues[0]?.message || 'Invalid support request.', requestRef }, { status: 400 });
    }
    return NextResponse.json({ error: 'Unable to submit support request right now. Please try again.', requestRef }, { status: 500 });
  }
}
