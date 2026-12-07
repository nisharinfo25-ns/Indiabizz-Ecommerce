import { NextRequest, NextResponse } from 'next/server';
import { productInputSchema } from '@indiabizz/validation';
import { requireSellerAuth } from '@/lib/auth-guards';
import { toUserFriendlyError } from '@/lib/format-error';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireSellerAuth();
    const body = await req.json();
    const parsed = productInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid product payload.' },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const { data: product, error: pErr } = await auth.supabase
      .from('products')
      .insert({
        category_id: d.category_id,
        subcategory_id: d.subcategory_id ?? null,
        name: d.name,
        slug: d.slug,
        brand: d.brand,
        description: d.description,
        specifications: d.specifications,
        gst_rate_bps: d.gst_rate_bps,
        hsn_code: d.hsn_code,
        warranty_details: d.warranty_details,
        is_featured: d.is_featured,
        is_new_arrival: d.is_new_arrival,
        is_best_seller: d.is_best_seller,
        is_special_offer: d.is_special_offer,
        is_active: d.is_active,
      })
      .select()
      .single();

    if (pErr) throw pErr;

    for (const v of d.variants) {
      const { data: variant, error: vErr } = await auth.supabase
        .from('product_variants')
        .insert({
          product_id: product.id,
          sku: v.sku,
          colour: v.colour ?? null,
          size: v.size ?? null,
          attributes: v.attributes,
          mrp_paise: v.mrp_paise,
          selling_price_paise: v.selling_price_paise,
          is_active: v.is_active,
        })
        .select()
        .single();
      if (vErr) throw vErr;

      const initialStock = v.physical_stock ?? 0;
      const { error: invErr } = await auth.supabase.from('inventory').insert({
        variant_id: variant.id,
        physical_stock: initialStock,
        reserved_stock: 0,
        low_stock_threshold: v.low_stock_threshold,
      });
      if (invErr) throw invErr;

      if (initialStock > 0) {
        await auth.supabase.from('inventory_movements').insert({
          variant_id: variant.id,
          movement_type: 'INITIAL',
          quantity_delta: initialStock,
          physical_after: initialStock,
          reserved_after: 0,
          reason: 'Initial stock on product creation',
          actor_id: auth.userId,
          source_interface: body.source === 'seller_mobile' ? 'seller_mobile' : 'seller_web',
        });
      }
    }

    if (Array.isArray(body.images)) {
      for (let i = 0; i < body.images.length; i++) {
        const img = body.images[i];
        if (!img?.publicUrl || !img?.storagePath) continue;
        await auth.supabase.from('product_images').insert({
          product_id: product.id,
          storage_path: img.storagePath,
          public_url: img.publicUrl,
          alt_text: d.name,
          sort_order: i,
          is_primary: i === 0,
        });
      }
    }

    await auth.supabase.from('audit_logs').insert({
      actor_id: auth.userId,
      actor_role: 'seller_admin',
      action: 'CREATE_PRODUCT',
      entity_type: 'product',
      entity_id: product.id,
      source_interface: body.source === 'seller_mobile' ? 'seller_mobile' : 'seller_web',
      details: { name: d.name, variants: d.variants.length },
    });

    return NextResponse.json({ product }, { status: 201 });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
