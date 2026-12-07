'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Product } from '@indiabizz/shared-types';
import { ProductCard } from '@customer/components/ProductCard';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function WishlistPage() {
  const router = useRouter();
  const [items, setItems] = useState<Array<{ id: string; product: Product }>>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login?next=/wishlist');
      return;
    }
    const { data } = await supabase
      .from('wishlists')
      .select('id, product:products(*, variants:product_variants(*, inventory(*)), images:product_images(*))')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    const clean = (data ?? [])
      .filter((r: { product: unknown }) => Boolean(r.product))
      .map((r: { id: string; product: unknown }) => ({ id: r.id, product: r.product as Product }));
    setItems(clean);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function removeItem(id: string) {
    await getBrowserSupabaseClient().from('wishlists').delete().eq('id', id);
    await load();
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading wishlist...</div>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">My Wishlist</h1>
      {items.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center">
          <p className="text-sm text-ibz-muted">Your wishlist is empty.</p>
          <Link href="/products" className="mt-4 inline-block rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black">
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((w) => (
            <div key={w.id} className="space-y-2">
              <ProductCard product={w.product} />
              <button
                type="button"
                onClick={() => void removeItem(w.id)}
                className="w-full rounded-lg border border-ibz-border py-1.5 text-xs text-red-400 hover:border-red-400"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
