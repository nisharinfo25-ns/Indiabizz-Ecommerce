'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Product } from '@indiabizz/shared-types';
import { ProductCard } from '@customer/components/ProductCard';
import { getGuestWishlist, removeGuestWishlist } from '@customer/lib/guest-cart';
import { getBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/browser';

export default function WishlistPage() {
  const [items, setItems] = useState<Array<{ key: string; product: Product }>>([]);
  const [loading, setLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  async function load() {
    setLoading(true);
    if (!isSupabaseConfigured()) {
      setItems([]);
      setLoading(false);
      return;
    }
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    setIsLoggedIn(Boolean(user));

    if (!user) {
      const guest = getGuestWishlist();
      if (guest.length === 0) {
        setItems([]);
        setLoading(false);
        return;
      }
      const ids = guest.map((g) => g.product_id);
      const { data } = await supabase
        .from('products')
        .select('*, variants:product_variants(*, inventory(*)), images:product_images(*)')
        .in('id', ids);
      const map = new Map((data ?? []).map((p: Product) => [p.id, p as Product]));
      const clean = guest
        .map((g) => {
          const p = map.get(g.product_id);
          return p ? { key: g.product_id, product: p } : null;
        })
        .filter(Boolean) as Array<{ key: string; product: Product }>;
      setItems(clean);
      setLoading(false);
      return;
    }

    const { data } = await supabase
      .from('wishlists')
      .select('id, product:products(*, variants:product_variants(*, inventory(*)), images:product_images(*))')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    const clean = (data ?? [])
      .filter((r: { product: unknown }) => Boolean(r.product))
      .map((r: { id: string; product: unknown }) => ({ key: r.id, product: r.product as Product }));
    setItems(clean);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const handler = () => void load();
    window.addEventListener('indiabizz:wishlist-updated', handler);
    return () => window.removeEventListener('indiabizz:wishlist-updated', handler);
  }, []);

  async function removeItem(key: string) {
    if (!isLoggedIn) {
      removeGuestWishlist(key);
      await load();
      return;
    }
    await getBrowserSupabaseClient().from('wishlists').delete().eq('id', key);
    await load();
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading wishlist...</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">My Wishlist</h1>
        {!isLoggedIn && <p className="mt-1 text-xs text-ibz-muted">Guest wishlist is saved on this device. Sign in to sync it to your account.</p>}
      </div>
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
            <div key={w.key} className="space-y-2">
              <ProductCard product={w.product} />
              <button
                type="button"
                onClick={() => void removeItem(w.key)}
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
