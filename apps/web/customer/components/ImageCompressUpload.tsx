'use client';

import { useState } from 'react';
import { Camera, RefreshCw, Trash2, Upload } from 'lucide-react';

async function compressImageFile(file: File, maxWidth = 1600, quality = 0.85): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, width, height);

  const blob: Blob | null = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality)
  );
  if (!blob) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
}

export interface UploadedImageInfo {
  path: string;
  sha256: string;
  previewUrl: string;
}

export function ImageCompressUpload({
  bucket,
  label,
  maxFiles = 1,
  onChange,
}: {
  bucket: 'payment-proofs' | 'delivery-proofs' | 'courier-receipts';
  label: string;
  maxFiles?: number;
  onChange: (items: UploadedImageInfo[]) => void;
}) {
  const [items, setItems] = useState<UploadedImageInfo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedFiles, setLastFailedFiles] = useState<File[] | null>(null);

  async function processFiles(files: File[]) {
    setError(null);
    setLastFailedFiles(null);
    const remaining = maxFiles - items.length;
    const selected = files.slice(0, Math.max(0, remaining));
    if (selected.length === 0) return;

    setUploading(true);
    setProgress(10);
    const uploaded: UploadedImageInfo[] = [];

    try {
      for (let i = 0; i < selected.length; i++) {
        const rawFile = selected[i]!;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(rawFile.type)) {
          throw new Error('Only JPG, JPEG, PNG, and WEBP images are accepted.');
        }
        const compressed = await compressImageFile(rawFile);
        const form = new FormData();
        form.append('bucket', bucket);
        form.append('file', compressed);

        const res = await fetch('/api/uploads/private', { method: 'POST', body: form });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Upload failed.');

        uploaded.push({
          path: json.path,
          sha256: json.sha256,
          previewUrl: URL.createObjectURL(compressed),
        });
        setProgress(Math.round(((i + 1) / selected.length) * 100));
      }

      const next = [...items, ...uploaded];
      setItems(next);
      onChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
      setLastFailedFiles(selected);
    } finally {
      setUploading(false);
    }
  }

  function removeAt(idx: number) {
    const next = items.filter((_, i) => i !== idx);
    setItems(next);
    onChange(next);
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium text-white">{label}</label>

      {items.length < maxFiles && (
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-ibz-gold/50 bg-ibz-card px-3.5 py-2 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold/10">
            <Upload className="h-4 w-4" />
            <span>Gallery Upload</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple={maxFiles > 1}
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = '';
                void processFiles(list);
              }}
            />
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-ibz-border bg-ibz-card px-3.5 py-2 text-xs font-semibold text-white hover:border-ibz-gold">
            <Camera className="h-4 w-4" />
            <span>Camera Capture</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = '';
                void processFiles(list);
              }}
            />
          </label>
        </div>
      )}

      {uploading && (
        <div className="space-y-1">
          <div className="h-1.5 w-full overflow-hidden rounded bg-ibz-border">
            <div className="h-full bg-ibz-gold transition-all" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-xs text-ibz-muted">Compressing &amp; securely uploading ({progress}%)...</p>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-ibz-error/50 bg-ibz-error/10 p-2.5 text-xs text-red-300">
          <span>{error}</span>
          {lastFailedFiles && (
            <button
              type="button"
              onClick={() => void processFiles(lastFailedFiles)}
              className="inline-flex items-center gap-1 rounded bg-ibz-error px-2 py-1 font-semibold text-white"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          )}
        </div>
      )}

      {items.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map((item, idx) => (
            <div key={item.path} className="relative overflow-hidden rounded-lg border border-ibz-border bg-ibz-secondary">
              <img src={item.previewUrl} alt={`Uploaded ${idx + 1}`} className="h-28 w-full object-cover" />
              <button
                type="button"
                onClick={() => removeAt(idx)}
                aria-label="Remove image"
                className="absolute right-1.5 top-1.5 rounded bg-black/80 p-1 text-red-400 hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
