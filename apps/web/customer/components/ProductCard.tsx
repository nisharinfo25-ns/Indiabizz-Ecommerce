'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { calculateDiscountPercent, formatINR } from '@indiabizz/business-logic';
import type { Product } from '@indiabizz/shared-types';
import { Heart, Package } from 'lucide-react';
import { getBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/browser';
import { getGuestWishlist, toggleGuestWishlist } from '@customer/lib/guest-cart';

export function ProductCard({ product }: { product: Product }) {
  const activeVariants = (product.variants ?? []).filter((v) => v.is_active && !v.is_archived);
  const primaryVariant = [...activeVariants].sort((a,b)=>a.selling_price_paise-b.selling_price_paise)[0];
  const totalAvailable = activeVariants.reduce((sum, v) => sum + (v.inventory?.available_stock ?? 0), 0);
  const primaryImage = (product.images ?? []).slice().sort((a, b) => a.sort_order - b.sort_order)[0]?.public_url ?? null;
  const discount = primaryVariant ? calculateDiscountPercent(primaryVariant.mrp_paise, primaryVariant.selling_price_paise) : 0;
  const colours = Array.from(new Set(activeVariants.map((v) => (v.colour || '').trim()).filter(Boolean))).slice(0, 4);
  const [wishlisted, setWishlisted] = useState(false);

  useEffect(() => {
    // Local-only state to avoid N wishlist queries per product grid.
    setWishlisted(getGuestWishlist().some((g) => g.product_id === product.id));
    const handler = () => setWishlisted(getGuestWishlist().some((g) => g.product_id === product.id));
    window.addEventListener('indiabizz:wishlist-updated', handler);
    return () => window.removeEventListener('indiabizz:wishlist-updated', handler);
  }, [product.id]);

  async function onWishlist(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!isSupabaseConfigured()) return;
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      const res = toggleGuestWishlist(product.id, primaryVariant?.id ?? null);
      setWishlisted(res.added);
      return;
    }
    if (wishlisted) {
      await supabase.from('wishlists').delete().eq('user_id', user.id).eq('product_id', product.id);
      setWishlisted(false);
    } else {
      await supabase.from('wishlists').upsert({ user_id: user.id, product_id: product.id, variant_id: primaryVariant?.id ?? null }, { onConflict: 'user_id,product_id' });
      setWishlisted(true);
    }
  }

  return (
    <div className="group flex flex-col overflow-hidden rounded-xl border border-ibz-border bg-ibz-card transition hover:border-ibz-gold/50">
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-ibz-secondary">
        <Link href={`/products/${product.slug}`} className="block h-full w-full">
          {primaryImage ? (
            <img src={primaryImage} alt={product.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-ibz-muted"><Package className="h-10 w-10" /></div>
          )}
        </Link>
        {discount > 0 && <span className="absolute left-2 top-2 rounded-md bg-ibz-gold px-2 py-0.5 text-[11px] font-bold text-black">{discount}% OFF</span>}
        {totalAvailable <= 0 && <span className="absolute left-2 bottom-2 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">Out of stock</span>}
        <button type="button" onClick={onWishlist} aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'} className="absolute right-2 top-2 rounded-full border border-ibz-border bg-black/55 p-2 text-white backdrop-blur hover:border-ibz-gold hover:text-ibz-gold">
          <Heart className={`h-4 w-4 ${wishlisted ? 'fill-ibz-gold text-ibz-gold' : ''}`} />
        </button>
      </div>
      <Link href={`/products/${product.slug}`} className="flex flex-1 flex-col p-3">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-ibz-gold/90">{product.brand}</p>
        <h3 className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-medium text-white group-hover:text-ibz-gold-light">{product.name}</h3>
        <div className="mt-2 flex items-baseline gap-2">
          {primaryVariant ? (
            <>
              <span className="text-base font-bold text-white">{formatINR(primaryVariant.selling_price_paise)}</span>
              {primaryVariant.mrp_paise > primaryVariant.selling_price_paise && <span className="text-xs text-ibz-muted line-through">{formatINR(primaryVariant.mrp_paise)}</span>}
            </>
          ) : <span className="text-xs text-ibz-muted">Unavailable</span>}
        </div>
        {colours.length > 0 && (
          <div className="mt-2 flex items-center gap-1.5">
            {colours.map((c) => <span key={c} className="inline-flex h-3.5 w-3.5 rounded-full border border-white/20 bg-ibz-secondary" title={c} />)}
            {colours.length > 0 && <span className="text-[10px] text-ibz-muted">{colours.length} colour{colours.length > 1 ? 's' : ''}</span>}
          </div>
        )}
        <div className="mt-3">
          <span className="inline-flex w-full items-center justify-center rounded-lg bg-ibz-gold px-3 py-2 text-xs font-semibold text-black transition group-hover:bg-ibz-gold-light">
            {totalAvailable > 0 ? 'Add to Cart' : 'Out of Stock'}
          </span>
        </div>
      </Link>
    </div>
  );
}
