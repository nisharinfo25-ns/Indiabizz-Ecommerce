import { NextResponse } from 'next/server';
import { isServerSupabaseConfigured } from '@/lib/supabase/server';

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'indiabizz-ecommerce',
    developer: 'Code & Construct',
    supabaseConfigured: isServerSupabaseConfigured(),
    timestamp: new Date().toISOString(),
  });
}
