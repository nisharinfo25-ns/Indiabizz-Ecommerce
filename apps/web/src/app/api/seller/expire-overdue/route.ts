import { NextResponse } from 'next/server';
import { requireSellerAuth } from '@/lib/auth-guards';
import { toUserFriendlyError } from '@/lib/format-error';

export async function POST() {
  try {
    const auth = await requireSellerAuth(false);
    const { data, error } = await auth.supabase.rpc('expire_unpaid_requests');
    if (error) throw error;
    return NextResponse.json({ expiredOrdersCount: data ?? 0 });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
