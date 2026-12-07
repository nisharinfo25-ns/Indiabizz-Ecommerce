import { NextRequest, NextResponse } from 'next/server';
import { parseProductCsv, slugify } from '@indiabizz/business-logic';
import { requireSellerAuth } from '@/lib/auth-guards';
import { toUserFriendlyError } from '@/lib/format-error';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireSellerAuth();
    const { csvText } = await req.json();
    if (typeof csvText !== 'string' || !csvText.trim()) {
      return NextResponse.json({ error: 'CSV content is required.' }, { status: 400 });
    }

    const { rows, errors } = parseProductCsv(csvText);
    if (errors.length > 0) {
      return NextResponse.json({ error: 'CSV validation failed', details: errors }, { status: 400 });
    }

    const { data: categories } = await auth.supabase.from('categories').select('id, slug');
    const catMap = new Map((categories ?? []).map((c) => [c.slug.toLowerCase(), c.id]));

    let imported = 0;
    for (const row of rows) {
      const catId = catMap.get(row.category_slug.toLowerCase());
      if (!catId) {
        return NextResponse.json(
          { error: `Unknown category slug "${row.category_slug}" for SKU ${row.sku}` },
          { status: 400 }
        );
      }

      const subId = row.subcategory_slug ? catMap.get(row.subcategory_slug.toLowerCase()) ?? null : null;
      const baseSlug = slugify(`${row.name}-${row.brand}`);

      let { data: prod } = await auth.supabase
        .from('products')
        .select('id')
        .eq('slug', baseSlug)
        .maybeSingle();

      if (!prod) {
        const { data: created, error: pErr } = await auth.supabase
          .from('products')
          .insert({
            category_id: catId,
            subcategory_id: subId,
            name: row.name,
            slug: `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`,
            brand: row.brand,
            description: row.description,
            gst_rate_bps: row.gst_rate_bps,
            hsn_code: row.hsn_code,
            warranty_details: row.warranty,
          })
          .select('id')
          .single();
        if (pErr) throw pErr;
        prod = created;
      }

      const { data: variant, error: vErr } = await auth.supabase
        .from('product_variants')
        .insert({
          product_id: prod!.id,
          sku: row.sku,
          colour: row.colour || null,
          size: row.size || null,
          mrp_paise: row.mrp_paise,
          selling_price_paise: row.selling_price_paise,
        })
        .select('id')
        .single();
      if (vErr) throw vErr;

      await auth.supabase.from('inventory').insert({
        variant_id: variant.id,
        physical_stock: row.stock,
        reserved_stock: 0,
      });
      imported++;
    }

    await auth.supabase.from('audit_logs').insert({
      actor_id: auth.userId,
      actor_role: 'seller_admin',
      action: 'CSV_IMPORT_PRODUCTS',
      entity_type: 'product',
      entity_id: 'bulk',
      source_interface: 'seller_web',
      details: { imported },
    });

    return NextResponse.json({ imported });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
