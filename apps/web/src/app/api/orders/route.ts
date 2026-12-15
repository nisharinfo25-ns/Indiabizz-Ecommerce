import { NextRequest, NextResponse } from 'next/server';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { checkoutOrderSchema } from '@indiabizz/validation';
import { requireCustomerAuth } from '@/lib/auth-guards';
import { checkRateLimit } from '@/lib/rate-limit';
import { toUserFriendlyError } from '@/lib/format-error';

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'place-order', 20, 60);
  if (limited) return limited;

  try {
    const auth = await requireCustomerAuth();
    const parsed = checkoutOrderSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid checkout payload.' },
        { status: 400 }
      );
    }

    const client = new IndiabizzApiClient(auth.supabase);
    const order = await client.placeOrder({
      idempotencyKey: parsed.data.idempotencyKey,
      items: parsed.data.items,
      shippingAddress: parsed.data.shippingAddress,
      couponCode: parsed.data.couponCode ?? null,
      customerNotes: parsed.data.customerNotes ?? null,
      clearCart: parsed.data.clearCart,
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    const requestId = crypto.randomUUID();
    console.error(`[POST /api/orders] requestId=${requestId}`, err);
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json(
      { success: false, message, error: message, requestId },
      { status }
    );
  }
}
