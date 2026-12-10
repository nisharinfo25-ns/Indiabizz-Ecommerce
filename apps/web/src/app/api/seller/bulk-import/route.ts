import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import {
  BULK_SAMPLE_ROWS,
  BULK_TEMPLATE_COLUMNS,
  paiseToRupeesString,
  slugify,
} from '@indiabizz/business-logic';
import { requireSellerAuth } from '@/lib/auth-guards';
import { toUserFriendlyError } from '@/lib/format-error';

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSellerAuth(false);
    const { searchParams } = new URL(req.url);
    const template = searchParams.get('template');
    const exportFmt = searchParams.get('export');

    if (template === 'csv' || template === 'xlsx') {
      const ws = XLSX.utils.json_to_sheet(BULK_SAMPLE_ROWS, {
        header: [...BULK_TEMPLATE_COLUMNS],
      });
      if (template === 'csv') {
        const csv = XLSX.utils.sheet_to_csv(ws);
        return new NextResponse(csv, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="indiabizz-bulk-product-template.csv"',
          },
        });
      }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="indiabizz-bulk-product-template.xlsx"',
        },
      });
    }

    if (exportFmt === 'csv' || exportFmt === 'xlsx') {
      const { data: rows, error } = await auth.supabase
        .from('product_variants')
        .select(
          `
          sku, colour, size, mrp_paise, selling_price_paise, is_active,
          inventory(physical_stock, available_stock),
          product:products(
            name, brand, description, specifications, is_featured, is_active,
            category:categories!products_category_id_fkey(name),
            subcategory:categories!products_subcategory_id_fkey(name),
            images:product_images(public_url, is_primary, sort_order)
          )
        `
        )
        .eq('is_archived', false)
        .limit(5000);
      if (error) throw error;

      const flat = (rows ?? []).map((r: Record<string, unknown>) => {
        const prod = (r.product ?? {}) as Record<string, unknown>;
        const inv = (r.inventory ?? {}) as Record<string, unknown>;
        const imgs = ((prod.images ?? []) as Array<{ public_url: string; is_primary: boolean; sort_order: number }>)
          .slice()
          .sort((a, b) => a.sort_order - b.sort_order);
        return {
          SKU: String(r.sku ?? ''),
          Product_Name: String(prod.name ?? ''),
          Brand: String(prod.brand ?? ''),
          Category: String(((prod.category ?? {}) as { name?: string }).name ?? ''),
          Subcategory: String(((prod.subcategory ?? {}) as { name?: string }).name ?? ''),
          Short_Description: String(prod.short_description ?? ''),
          Description: String(prod.description ?? ''),
          MRP: paiseToRupeesString(Number(r.mrp_paise ?? 0)),
          Selling_Price: paiseToRupeesString(Number(r.selling_price_paise ?? 0)),
          Stock: Number(inv.physical_stock ?? 0),
          Colour: String(r.colour ?? ''),
          Size: String(r.size ?? ''),
          Variant_SKU: String(r.sku ?? ''),
          Weight: Number(prod.weight_grams ?? 0),
          Shipping_Charge: paiseToRupeesString(Number(prod.shipping_charge_paise ?? 0)),
          Main_Image: imgs[0]?.public_url ?? '',
          Additional_Images: imgs.slice(1).map((i) => i.public_url).join(','),
          Specifications: Object.entries((prod.specifications ?? {}) as Record<string, string>)
            .map(([k, v]) => `${k}:${v}`)
            .join('|'),
          Product_Status: prod.is_active ? 'Published' : 'Draft',
          Featured: prod.is_featured ? 'TRUE' : 'FALSE',
        };
      });

      const ws = XLSX.utils.json_to_sheet(flat, { header: [...BULK_TEMPLATE_COLUMNS] });
      if (exportFmt === 'csv') {
        return new NextResponse(XLSX.utils.sheet_to_csv(ws), {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="indiabizz-products-export.csv"',
          },
        });
      }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Products');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="indiabizz-products-export.xlsx"',
        },
      });
    }

    const { data: jobs } = await auth.supabase
      .from('bulk_import_jobs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(25);
    return NextResponse.json({ jobs: jobs ?? [] });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}

interface IncomingChunkRow {
  rowNumber: number;
  sku: string;
  variantSku: string;
  productName: string;
  brand: string;
  categoryName: string;
  subcategoryName?: string;
  shortDescription?: string;
  description?: string;
  mrpPaise: number;
  sellingPricePaise: number;
  stock: number;
  colour?: string;
  size?: string;
  weightGrams?: number;
  shippingChargePaise?: number;
  specifications?: Record<string, string>;
  isActive?: boolean;
  isFeatured?: boolean;
  uploadedImages?: Array<{ storagePath: string; publicUrl: string; isPrimary: boolean }>;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireSellerAuth(false);
    const body = await req.json();
    const action = String(body.action || '');

    if (action === 'init_job') {
      const { data: job, error } = await auth.supabase
        .from('bulk_import_jobs')
        .insert({
          seller_id: auth.userId,
          file_name: String(body.fileName || 'bulk-upload.xlsx'),
          import_mode: body.importMode || 'CREATE_ONLY',
          publish_mode: body.publishMode || 'PUBLISH',
          status: 'PROCESSING',
          total_records: Number(body.totalRecords || 0),
          valid_records: Number(body.validRecords || 0),
          invalid_records: Number(body.invalidRecords || 0),
          images_matched: Number(body.imagesMatched || 0),
          images_missing: Number(body.imagesMissing || 0),
        })
        .select()
        .single();
      if (error) {
        // Graceful fallback if 0007 not yet applied on DB
        return NextResponse.json({ job: { id: null }, warning: error.message });
      }
      return NextResponse.json({ job });
    }

    if (action === 'process_chunk') {
      const importMode = String(body.importMode || 'CREATE_ONLY') as
        | 'CREATE_ONLY'
        | 'UPDATE_BY_SKU'
        | 'CREATE_AND_UPDATE';
      const publishMode = String(body.publishMode || 'PUBLISH') as 'DRAFT' | 'PUBLISH';
      const jobId = body.jobId ? String(body.jobId) : null;
      const rows = (body.rows ?? []) as IncomingChunkRow[];

      if (!Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json({ error: 'Chunk rows are required.' }, { status: 400 });
      }
      if (rows.length > 100) {
        return NextResponse.json({ error: 'Maximum 100 rows per batch chunk.' }, { status: 400 });
      }

      // Cache category map
      const { data: existingCats } = await auth.supabase.from('categories').select('id, name, slug, parent_id');
      const catBySlug = new Map<string, string>();
      for (const c of existingCats ?? []) {
        catBySlug.set(c.slug.toLowerCase(), c.id);
        catBySlug.set(c.name.toLowerCase(), c.id);
      }

      const ensureCategory = async (name: string, parentId: string | null = null): Promise<string> => {
        const clean = name.trim();
        const key = clean.toLowerCase();
        const existing = catBySlug.get(key);
        if (existing) return existing;
        const slug = `${slugify(clean)}-${parentId ? 'sub' : 'cat'}`;
        const existingBySlug = catBySlug.get(slug);
        if (existingBySlug) return existingBySlug;
        const { data: created, error } = await auth.supabase
          .from('categories')
          .insert({ name: clean, slug: slugify(clean) || `cat-${Date.now()}`, parent_id: parentId, is_active: true })
          .select('id')
          .single();
        if (error) throw error;
        catBySlug.set(key, created.id);
        catBySlug.set(slug, created.id);
        return created.id;
      };

      let succeeded = 0;
      let failed = 0;
      const errors: Array<{ rowNumber: number; sku: string; message: string }> = [];

      for (const row of rows) {
        try {
          const targetSku = (row.variantSku || row.sku).trim();
          const { data: existingVar } = await auth.supabase
            .from('product_variants')
            .select('id, product_id')
            .eq('sku', targetSku)
            .maybeSingle();

          if (existingVar && importMode === 'CREATE_ONLY') {
            failed++;
            errors.push({ rowNumber: row.rowNumber, sku: targetSku, message: `SKU ${targetSku} already exists (Create Only mode)` });
            continue;
          }
          if (!existingVar && importMode === 'UPDATE_BY_SKU') {
            failed++;
            errors.push({ rowNumber: row.rowNumber, sku: targetSku, message: `SKU ${targetSku} not found (Update Existing Only mode)` });
            continue;
          }

          const categoryId = await ensureCategory(row.categoryName);
          const subcategoryId = row.subcategoryName?.trim()
            ? await ensureCategory(row.subcategoryName.trim(), categoryId)
            : null;
          const activeFlag = publishMode === 'PUBLISH' && row.isActive !== false;

          let productId = existingVar?.product_id ?? null;
          let variantId = existingVar?.id ?? null;

          if (existingVar) {
            await auth.supabase
              .from('products')
              .update({
                category_id: categoryId,
                subcategory_id: subcategoryId,
                name: row.productName,
                brand: row.brand,
                description: row.description ?? '',
                specifications: row.specifications ?? {},
                is_featured: Boolean(row.isFeatured),
                is_active: activeFlag,
              })
              .eq('id', existingVar.product_id);

            await auth.supabase
              .from('product_variants')
              .update({
                colour: row.colour || null,
                size: row.size || null,
                mrp_paise: row.mrpPaise,
                selling_price_paise: row.sellingPricePaise,
                is_active: activeFlag,
              })
              .eq('id', existingVar.id);

            const { data: inv } = await auth.supabase
              .from('inventory')
              .select('reserved_stock')
              .eq('variant_id', existingVar.id)
              .maybeSingle();
            const safePhysical = Math.max(inv?.reserved_stock ?? 0, row.stock);
            await auth.supabase
              .from('inventory')
              .update({ physical_stock: safePhysical })
              .eq('variant_id', existingVar.id);
          } else {
            const baseSlug = slugify(`${row.productName}-${row.brand}`) || 'product';
            const { data: createdProd, error: pErr } = await auth.supabase
              .from('products')
              .insert({
                category_id: categoryId,
                subcategory_id: subcategoryId,
                name: row.productName,
                slug: `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`,
                brand: row.brand,
                description: row.description ?? row.shortDescription ?? '',
                specifications: row.specifications ?? {},
                is_featured: Boolean(row.isFeatured),
                is_new_arrival: true,
                is_active: activeFlag,
              })
              .select('id')
              .single();
            if (pErr) throw pErr;
            productId = createdProd.id;

            const { data: createdVar, error: vErr } = await auth.supabase
              .from('product_variants')
              .insert({
                product_id: productId,
                sku: targetSku,
                colour: row.colour || null,
                size: row.size || null,
                mrp_paise: row.mrpPaise,
                selling_price_paise: row.sellingPricePaise,
                is_active: activeFlag,
              })
              .select('id')
              .single();
            if (vErr) throw vErr;
            variantId = createdVar.id;

            await auth.supabase.from('inventory').insert({
              variant_id: variantId,
              physical_stock: row.stock,
              reserved_stock: 0,
            });
          }

          if (productId && Array.isArray(row.uploadedImages) && row.uploadedImages.length > 0) {
            for (let idx = 0; idx < row.uploadedImages.length; idx++) {
              const im = row.uploadedImages[idx]!;
              await auth.supabase.from('product_images').insert({
                product_id: productId,
                variant_id: variantId,
                storage_path: im.storagePath,
                public_url: im.publicUrl,
                alt_text: row.productName,
                sort_order: idx,
                is_primary: idx === 0,
              });
            }
          }

          succeeded++;
        } catch (rowErr) {
          failed++;
          errors.push({
            rowNumber: row.rowNumber,
            sku: row.variantSku || row.sku,
            message: rowErr instanceof Error ? rowErr.message : 'Insert failed',
          });
        }
      }

      if (jobId) {
        const { data: curJob } = await auth.supabase
          .from('bulk_import_jobs')
          .select('processed_records, succeeded_records, failed_records, total_records, error_summary')
          .eq('id', jobId)
          .maybeSingle();

        if (curJob) {
          const nextProc = curJob.processed_records + rows.length;
          const nextSucc = curJob.succeeded_records + succeeded;
          const nextFail = curJob.failed_records + failed;
          const done = nextProc >= curJob.total_records;
          const status = !done
            ? 'PROCESSING'
            : nextFail > 0 && nextSucc === 0
              ? 'FAILED'
              : nextFail > 0
                ? 'COMPLETED_WITH_ERRORS'
                : 'COMPLETED';

          await auth.supabase
            .from('bulk_import_jobs')
            .update({
              processed_records: nextProc,
              succeeded_records: nextSucc,
              failed_records: nextFail,
              status,
              error_summary: [...(curJob.error_summary ?? []), ...errors].slice(0, 200),
            })
            .eq('id', jobId);

          if (done) {
            await auth.supabase.from('notifications').insert({
              recipient_role: 'seller_admin',
              event_type: nextFail > 0 ? 'BULK_IMPORT_COMPLETED_WITH_ERRORS' : 'BULK_IMPORT_COMPLETED',
              title: `Bulk Import ${status.replace(/_/g, ' ')}`,
              body: `${nextSucc} succeeded, ${nextFail} failed.`,
            });
          }
        }
      }

      return NextResponse.json({ succeeded, failed, errors });
    }

    if (action === 'bulk_select_action') {
      const productIds = (body.productIds ?? []) as string[];
      const op = String(body.operation || '');
      if (!Array.isArray(productIds) || productIds.length === 0) {
        return NextResponse.json({ error: 'Select at least one product.' }, { status: 400 });
      }
      if (op === 'PUBLISH') {
        await auth.supabase.from('products').update({ is_active: true }).in('id', productIds);
      } else if (op === 'UNPUBLISH') {
        await auth.supabase.from('products').update({ is_active: false }).in('id', productIds);
      } else if (op === 'ARCHIVE') {
        await auth.supabase.from('products').update({ is_archived: true, is_active: false }).in('id', productIds);
      }
      return NextResponse.json({ updated: productIds.length });
    }

    return NextResponse.json({ error: 'Unsupported bulk action.' }, { status: 400 });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
