import { NextRequest, NextResponse } from 'next/server';
import { paymentSettingsSchema, storeSettingsSchema } from '@indiabizz/validation';
import { requireSellerAuth } from '@/lib/auth-guards';
import { toUserFriendlyError } from '@/lib/format-error';

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const target = body.target;
    const source = body.source === 'seller_mobile' ? 'seller_mobile' : 'seller_web';

    if (target === 'payment') {
      // Sensitive payment setting changes enforce MFA aal2 when enrolled
      const auth = await requireSellerAuth(true);
      const parsed = paymentSettingsSchema.safeParse(body.data);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid UPI payment settings.' },
          { status: 400 }
        );
      }

      const { data, error } = await auth.supabase
        .from('payment_settings')
        .update({
          ...parsed.data,
          upi_qr_url: body.data.upi_qr_url ?? undefined,
          upi_qr_storage_path: body.data.upi_qr_storage_path ?? undefined,
          updated_by: auth.userId,
        })
        .eq('id', 1)
        .select()
        .single();
      if (error) throw error;

      await auth.supabase.from('audit_logs').insert({
        actor_id: auth.userId,
        actor_role: 'seller_admin',
        action: 'UPDATE_PAYMENT_SETTINGS',
        entity_type: 'payment_settings',
        entity_id: '1',
        source_interface: source,
        details: { upi_id: parsed.data.upi_id, validity_hours: parsed.data.payment_validity_hours },
      });

      return NextResponse.json({ settings: data });
    }

    if (target === 'store') {
      const auth = await requireSellerAuth(false);
      const parsed = storeSettingsSchema.safeParse(body.data);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || 'Invalid store settings.' },
          { status: 400 }
        );
      }

      const { data, error } = await auth.supabase
        .from('store_settings')
        .update({
          ...parsed.data,
          logo_url: body.data.logo_url ?? undefined,
          updated_by: auth.userId,
        })
        .eq('id', 1)
        .select()
        .single();
      if (error) throw error;

      await auth.supabase.from('audit_logs').insert({
        actor_id: auth.userId,
        actor_role: 'seller_admin',
        action: 'UPDATE_STORE_SETTINGS',
        entity_type: 'store_settings',
        entity_id: '1',
        source_interface: source,
      });

      return NextResponse.json({ settings: data });
    }

    return NextResponse.json({ error: 'Invalid settings target.' }, { status: 400 });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
