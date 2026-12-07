import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { MAX_IMAGE_UPLOAD_BYTES, validateImageMagicBytes } from '@indiabizz/validation';
import { requireCustomerAuth, requireSellerAuth } from '@/lib/auth-guards';
import { checkRateLimit } from '@/lib/rate-limit';
import { toUserFriendlyError } from '@/lib/format-error';

const ALLOWED_PRIVATE_BUCKETS = new Set(['payment-proofs', 'delivery-proofs', 'courier-receipts']);

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, 'upload-private', 30, 60);
  if (limited) return limited;

  try {
    const formData = await req.formData();
    const bucket = String(formData.get('bucket') || '').trim();
    const file = formData.get('file');

    if (!ALLOWED_PRIVATE_BUCKETS.has(bucket)) {
      return NextResponse.json({ error: 'Invalid upload bucket.' }, { status: 400 });
    }

    const auth =
      bucket === 'courier-receipts'
        ? await requireSellerAuth(false)
        : await requireCustomerAuth();

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Image file is required.' }, { status: 400 });
    }

    if (file.size <= 0 || file.size > MAX_IMAGE_UPLOAD_BYTES) {
      return NextResponse.json({ error: 'File size must be between 1 byte and 5 MB.' }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const { valid, detectedMime } = validateImageMagicBytes(bytes);

    if (!valid || !detectedMime) {
      return NextResponse.json(
        { error: 'Invalid file content. Only genuine JPG, PNG, or WEBP images are accepted.' },
        { status: 400 }
      );
    }

    const ext = detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const storagePath = `${auth.userId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

    const { error } = await auth.supabase.storage.from(bucket).upload(storagePath, bytes, {
      contentType: detectedMime,
      upsert: false,
    });

    if (error) throw error;

    return NextResponse.json({ path: storagePath, sha256, mime: detectedMime });
  } catch (err) {
    const { message, status } = toUserFriendlyError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
