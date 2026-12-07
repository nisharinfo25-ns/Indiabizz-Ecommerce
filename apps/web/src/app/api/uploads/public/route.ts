import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { MAX_IMAGE_UPLOAD_BYTES, validateImageMagicBytes } from '@indiabizz/validation';
import { requireSellerAuth } from '@/lib/auth-guards';
import { checkRateLimit } from '@/lib/rate-limit';
import { toUserFriendlyError } from '@/lib/format-error';

const ALLOWED_PUBLIC_BUCKETS = new Set(['product-images', 'category-images', 'banners', 'brand-assets']);

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'upload-public', 60, 60);
  if (limited) return limited;

  try {
    const auth = await requireSellerAuth(false);
    const formData = await req.formData();
    const bucket = String(formData.get('bucket') || '').trim();
    const file = formData.get('file');

    if (!ALLOWED_PUBLIC_BUCKETS.has(bucket)) {
      return NextResponse.json({ error: 'Invalid public bucket.' }, { status: 400 });
    }
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Image file is required.' }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_UPLOAD_BYTES) {
      return NextResponse.json({ error: 'File size must be under 5 MB.' }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const { valid, detectedMime } = validateImageMagicBytes(bytes);
    if (!valid || !detectedMime) {
      return NextResponse.json(
        { error: 'Invalid image content. Only JPG, PNG, and WEBP images are allowed.' },
        { status: 400 }
      );
    }

    const ext = detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `catalog/${Date.now()}-${crypto.randomUUID()}.${ext}`;

    const { error } = await auth.supabase.storage.from(bucket).upload(storagePath, bytes, {
      contentType: detectedMime,
      upsert: false,
    });
    if (error) throw error;

    const { data: pub } = auth.supabase.storage.from(bucket).getPublicUrl(storagePath);
    return NextResponse.json({ path: storagePath, publicUrl: pub.publicUrl, mime: detectedMime });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
