import { NextRequest, NextResponse } from 'next/server';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import {
  dispatchOrderSchema,
  paymentIssueReviewSchema,
  submitDeliveryConfirmationSchema,
  submitPaymentProofSchema,
  verifyDeliverySchema,
  verifyPaymentSchema,
} from '@indiabizz/validation';
import type { InterfaceSource } from '@indiabizz/shared-types';
import { requireCustomerAuth, requireSellerAuth } from '@/lib/auth-guards';
import { checkRateLimit } from '@/lib/rate-limit';
import { toUserFriendlyError } from '@/lib/format-error';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const limited = checkRateLimit(req, 'order-action', 40, 60);
  if (limited) return limited;

  try {
    const { id: orderId } = await context.params;
    const body = await req.json();
    const action = String(body.action || '');
    const source: InterfaceSource =
      body.source === 'seller_mobile' ? 'seller_mobile' : body.source === 'customer_web' ? 'customer_web' : 'seller_web';

    if (action === 'accept') {
      const auth = await requireSellerAuth();
      const client = new IndiabizzApiClient(auth.supabase);
      const order = await client.acceptOrder(orderId, source === 'seller_mobile' ? 'seller_mobile' : 'seller_web');
      return NextResponse.json({ order });
    }

    if (action === 'reject') {
      const auth = await requireSellerAuth();
      const reason = String(body.reason || '').trim();
      if (!reason) return NextResponse.json({ error: 'Rejection reason is required.' }, { status: 400 });
      const client = new IndiabizzApiClient(auth.supabase);
      const order = await client.rejectOrder(orderId, reason, source === 'seller_mobile' ? 'seller_mobile' : 'seller_web');
      return NextResponse.json({ order });
    }

    if (action === 'cancel') {
      const auth = await requireCustomerAuth();
      const reason = String(body.reason || '').trim();
      if (!reason) return NextResponse.json({ error: 'Cancellation reason is required.' }, { status: 400 });
      const client = new IndiabizzApiClient(auth.supabase);
      const order = await client.cancelOrder(orderId, reason, auth.isSeller && source !== 'customer_web' ? source : 'customer_web');
      return NextResponse.json({ order });
    }

    if (action === 'initiate_payment') {
      const auth = await requireSellerAuth();
      const validityHours = body.validityHours ? Number(body.validityHours) : null;
      const client = new IndiabizzApiClient(auth.supabase);
      const paymentRequest = await client.initiatePayment(
        orderId,
        validityHours,
        source === 'seller_mobile' ? 'seller_mobile' : 'seller_web'
      );
      return NextResponse.json({ paymentRequest });
    }

    if (action === 'submit_payment_proof') {
      const auth = await requireCustomerAuth();
      const parsed = submitPaymentProofSchema.safeParse({ ...body, orderId });
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid payment proof submission.' },
          { status: 400 }
        );
      }
      const client = new IndiabizzApiClient(auth.supabase);
      const submission = await client.submitPaymentProof(parsed.data);
      return NextResponse.json({ submission });
    }

    if (action === 'verify_payment') {
      const auth = await requireSellerAuth();
      const parsed = verifyPaymentSchema.safeParse({ ...body, orderId });
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Bank credit confirmation and valid UTR are required.' },
          { status: 400 }
        );
      }
      const client = new IndiabizzApiClient(auth.supabase);
      const order = await client.verifyPaymentAndCommitStock({
        ...parsed.data,
        source: source === 'seller_mobile' ? 'seller_mobile' : 'seller_web',
      });
      return NextResponse.json({ order });
    }

    if (action === 'review_payment_issue') {
      const auth = await requireSellerAuth();
      const parsed = paymentIssueReviewSchema.safeParse({ ...body, orderId });
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Valid decision and reason are required.' },
          { status: 400 }
        );
      }
      const client = new IndiabizzApiClient(auth.supabase);
      const order = await client.reviewPaymentIssue({
        ...parsed.data,
        source: source === 'seller_mobile' ? 'seller_mobile' : 'seller_web',
      });
      return NextResponse.json({ order });
    }

    if (action === 'dispatch') {
      const auth = await requireSellerAuth();
      const parsed = dispatchOrderSchema.safeParse({ ...body, orderId });
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid courier dispatch details.' },
          { status: 400 }
        );
      }
      const client = new IndiabizzApiClient(auth.supabase);
      const shipment = await client.dispatchOrder({
        ...parsed.data,
        source: source === 'seller_mobile' ? 'seller_mobile' : 'seller_web',
      });
      return NextResponse.json({ shipment });
    }

    if (action === 'submit_delivery_confirmation') {
      const auth = await requireCustomerAuth();
      const parsed = submitDeliveryConfirmationSchema.safeParse({ ...body, orderId });
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Delivery confirmation requires 1-5 photos and receipt confirmation.' },
          { status: 400 }
        );
      }
      const client = new IndiabizzApiClient(auth.supabase);
      const confirmation = await client.submitDeliveryConfirmation(parsed.data);
      return NextResponse.json({ confirmation });
    }

    if (action === 'verify_delivery') {
      const auth = await requireSellerAuth();
      const parsed = verifyDeliverySchema.safeParse({ ...body, orderId });
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid delivery verification details.' },
          { status: 400 }
        );
      }
      const client = new IndiabizzApiClient(auth.supabase);
      const order = await client.verifyDelivery({
        ...parsed.data,
        source: source === 'seller_mobile' ? 'seller_mobile' : 'seller_web',
      });
      return NextResponse.json({ order });
    }

    return NextResponse.json({ error: 'Unsupported order action.' }, { status: 400 });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
