'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import type { Banner } from '@indiabizz/shared-types';
import { Upload } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerBannersPage() {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [targetUrl, setTargetUrl] = useState('/products');
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    setBanners(await new IndiabizzApiClient(getBrowserSupabaseClient()).listBanners(true));
  }

  useEffect(() => {
    void load();
  }, []);

  async function uploadBanner(file: File) {
    const fd = new FormData();
    fd.append('bucket', 'banners');
    fd.append('file', file);
    const res = await fetch('/api/uploads/public', { method: 'POST', body: fd });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Upload failed');
    setImageUrl(json.publicUrl);
  }

  async function createBanner(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const { error } = await getBrowserSupabaseClient().from('banners').insert({
      title: title.trim(),
      subtitle: subtitle.trim(),
      image_url: imageUrl.trim(),
      target_url: targetUrl.trim() || '/products',
      display_order: banners.length,
      is_active: true,
    });
    if (error) setMsg(error.message);
    else {
      setTitle('');
      setSubtitle('');
      setImageUrl('');
      setMsg('Banner saved.');
      void load();
    }
  }

  async function toggle(b: Banner) {
    await getBrowserSupabaseClient().from('banners').update({ is_active: !b.is_active }).eq('id', b.id);
    void load();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Homepage Promotional Banners</h1>
      <form onSubmit={createBanner} className="space-y-3 rounded-xl border border-ibz-border bg-ibz-card p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <input type="text" required placeholder="Banner Title" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="text" placeholder="Subtitle" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="text" placeholder="Target URL (e.g. /products)" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input type="url" required placeholder="Banner Image URL" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} className="min-w-[260px] flex-1 rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-ibz-gold px-3 py-2 text-xs text-ibz-gold">
            <Upload className="h-3.5 w-3.5" /> Upload Image
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadBanner(f).catch((er) => setMsg(er.message));
            }} />
          </label>
          <button type="submit" className="rounded-lg bg-ibz-gold px-4 py-2 text-xs font-semibold text-black">
            Add Banner
          </button>
        </div>
      </form>
      {msg && <p className="text-xs text-ibz-gold">{msg}</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        {banners.map((b) => (
          <div key={b.id} className="rounded-xl border border-ibz-border bg-ibz-card p-4 space-y-2">
            <img src={b.image_url} alt={b.title} className="h-36 w-full rounded-lg object-cover" />
            <div className="flex items-center justify-between">
              <div>
                <p className="font-semibold text-white">{b.title}</p>
                <p className="text-xs text-ibz-muted">{b.subtitle}</p>
              </div>
              <button type="button" onClick={() => void toggle(b)} className="text-xs text-ibz-gold hover:underline">
                {b.is_active ? 'Active (Disable)' : 'Disabled (Enable)'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
