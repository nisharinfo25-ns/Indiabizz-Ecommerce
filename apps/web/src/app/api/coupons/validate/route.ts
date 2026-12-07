import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireCustomerAuth } from '@/lib/auth-guards';
import { getServiceRoleSupabaseClient } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rate-limit';
import { toUserFriendlyError } from '@/lib/format-error';

const bodySchema = z.object({
  code: z.string().trim().min(2).max(32),
  subtotalPaise: z.number().int().min(0),
});

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'coupon-validate', 20, 60);
  if (limited) return limited;

  try {
    const auth = await requireCustomerAuth();
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid coupon input.' }, { status: 400 });
    }

    const admin = getServiceRoleSupabaseClient();
    const { data: coupon, error } = await admin
      .from('coupons')
      .select('*')
      .ilike('code', parsed.data.code.trim())
      .eq('is_active', true)
      .maybeSingle();

    if (error) throw error;
    if (!coupon) {
      return NextResponse.json({ error: 'Coupon code not found or inactive.' }, { status: 404 });
    }

    const now = Date.now();
    if (new Date(coupon.starts_at).getTime() > now) {
      return NextResponse.json({ error: 'This coupon is not active yet.' }, { status: 400 });
    }
    if (coupon.expires_at && new Date(coupon.expires_at).getTime() < now) {
      return NextResponse.json({ error: 'This coupon has expired.' }, { status: 400 });
    }
    if (parsed.data.subtotalPaise < coupon.min_order_paise) {
      return NextResponse.json({ error: 'Order subtotal does not meet the minimum order requirement.' }, { status: 400 });
    }
    if (coupon.usage_limit !== null && coupon.used_count >= coupon.usage_limit) {
      return NextResponse.json({ error: 'This coupon has reached its usage limit.' }, { status: 400 });
    }

    const { count } = await admin
      .from('coupon_redemptions')
      .select('*', { count: 'exact', head: true })
      .eq('coupon_id', coupon.id)
      .eq('user_id', auth.userId);

    if ((count ?? 0) >= coupon.per_user_limit) {
      return NextResponse.json({ error: 'You have already reached the per-customer limit for this coupon.' }, { status: 400 });
    }

    return NextResponse.json({
      coupon: {
        code: coupon.code,
        description: coupon.description,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        min_order_paise: coupon.min_order_paise,
        max_discount_paise: coupon.max_discount_paise,
      },
    });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
