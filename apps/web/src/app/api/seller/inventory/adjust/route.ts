import { NextRequest, NextResponse } from 'next/server';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { inventoryAdjustmentSchema } from '@indiabizz/validation';
import { requireSellerAuth } from '@/lib/auth-guards';
import { toUserFriendlyError } from '@/lib/format-error';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireSellerAuth();
    const body = await req.json();
    const parsed = inventoryAdjustmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid stock adjustment.' },
        { status: 400 }
      );
    }

    const client = new IndiabizzApiClient(auth.supabase);
    const inventory = await client.adjustInventory(
      parsed.data.variantId,
      parsed.data.delta,
      parsed.data.reason,
      body.source === 'seller_mobile' ? 'seller_mobile' : 'seller_web'
    );

    return NextResponse.json({ inventory });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
