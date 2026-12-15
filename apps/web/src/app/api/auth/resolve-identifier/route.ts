import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/rate-limit';
import { getServerSupabaseClient } from '@/lib/supabase/server';

const schema = z.object({
  identifier: z.string().trim().min(1).max(254),
});

export async function POST(request: NextRequest) {
  const limited = checkRateLimit(request, 'auth-resolve', 30, 60);
  if (limited) return limited;

  try {
    const body = schema.parse(await request.json());
    const identifier = body.identifier.trim();
    if (identifier.includes('@')) {
      return NextResponse.json({ email: identifier.toLowerCase() });
    }

    const supabase = await getServerSupabaseClient();
    const { data, error } = await supabase.rpc('resolve_login_identifier', { p_identifier: identifier });
    if (error || !data || typeof data !== 'string') {
      // Do not reveal existence. Return identifier-shaped dummy email; auth will fail generically.
      return NextResponse.json({ email: `${identifier.toLowerCase()}@invalid.local` });
    }
    return NextResponse.json({ email: data });
  } catch {
    return NextResponse.json({ email: null }, { status: 400 });
  }
}
