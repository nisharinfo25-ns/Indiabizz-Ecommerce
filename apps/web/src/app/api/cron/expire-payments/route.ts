import { NextRequest, NextResponse } from 'next/server';
import { getServiceRoleSupabaseClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization');
  if (!cronSecret || auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const admin = getServiceRoleSupabaseClient();
    const { data, error } = await admin.rpc('expire_unpaid_requests');
    if (error) throw error;
    return NextResponse.json({ expiredOrdersCount: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Cron execution failed' },
      { status: 500 }
    );
  }
}
