'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { calculateDiscountPercent, formatINR } from '@indiabizz/business-logic';
import type { Product } from '@indiabizz/shared-types';
import { addToGuestCart, getGuestWishlist, recordRecentlyViewed, toggleGuestWishlist } from '@customer/lib/guest-cart';
import { Check, Heart, Maximize2, Share2, Shield, ShoppingCart, Truck, X, Zap } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';
import { ProductCard } from './ProductCard';

export function ProductDetailView({
  product,
  relatedProducts,
}: {
  product: Product;
  relatedProducts: Product[];
}) {
  const router = useRouter();
  const images = (product.images ?? []).slice().sort((a, b) => a.sort_order - b.sort_order);
  const variants = (product.variants ?? []).filter((v) => v.is_active && !v.is_archived);

  const [selectedImg, setSelectedImg] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState(variants[0]?.id ?? '');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [wishlisted, setWishlisted] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const selectedVariant = variants.find((v) => v.id === selectedVariantId) ?? variants[0] ?? null;
  const availableStock = selectedVariant?.inventory?.available_stock ?? 0;
  const isAvailable = Boolean(
    product.is_active && !product.is_archived && selectedVariant && availableStock > 0
  );
  const discount = selectedVariant
    ? calculateDiscountPercent(selectedVariant.mrp_paise, selectedVariant.selling_price_paise)
    : 0;

  useEffect(() => {
    if (selectedVariant) {
      recordRecentlyViewed({
        id: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        pricePaise: selectedVariant.selling_price_paise,
        mrpPaise: selectedVariant.mrp_paise,
        imageUrl: images[0]?.public_url ?? null,
      });
    }
  }, [product.id]);

  async function handleShare() {
    const shareUrl = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: product.name, text: `${product.brand} — ${product.name}`, url: shareUrl }).catch(() => undefined);
    } else {
      await navigator.clipboard.writeText(shareUrl);
      setFeedback({ type: 'ok', msg: 'Product link copied to clipboard.' });
    }
  }

  async function handleAddToCart(redirectToCheckout = false) {
    if (!selectedVariant || !isAvailable) return;
    setBusy(true);
    setFeedback(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (redirectToCheckout) {
        if (!user) {
          addToGuestCart(selectedVariant.id, quantity, availableStock);
          router.push(`/login?next=${encodeURIComponent(`/checkout?buyNowVariant=${selectedVariant.id}&qty=${quantity}`)}`);
          return;
        }
        router.push(`/checkout?buyNowVariant=${selectedVariant.id}&qty=${quantity}`);
        return;
      }

      if (!user) {
        addToGuestCart(selectedVariant.id, quantity, availableStock);
        setFeedback({ type: 'ok', msg: 'Added to your cart (saved for checkout).' });
        return;
      }

      let { data: cart } = await supabase
        .from('carts')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (!cart) {
        const { data: created, error: cErr } = await supabase
          .from('carts')
          .insert({ user_id: user.id })
          .select('id')
          .single();
        if (cErr) throw cErr;
        cart = created;
      }

      const { data: existingItem } = await supabase
        .from('cart_items')
        .select('id, quantity')
        .eq('cart_id', cart.id)
        .eq('variant_id', selectedVariant.id)
        .maybeSingle();

      const nextQty = Math.min(availableStock, (existingItem?.quantity ?? 0) + quantity);
      const { error } = existingItem
        ? await supabase
            .from('cart_items')
            .update({ quantity: nextQty })
            .eq('id', existingItem.id)
        : await supabase.from('cart_items').insert({
            cart_id: cart.id,
            variant_id: selectedVariant.id,
            quantity: nextQty,
          });

      if (error) throw error;
      window.dispatchEvent(new Event('indiabizz:cart-updated'));
      setFeedback({ type: 'ok', msg: 'Added to your shopping cart.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Unable to add item to cart.',
      });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    try {
      const guest = getGuestWishlist();
      if (guest.some((g) => g.product_id === product.id)) setWishlisted(true);
    } catch {
      // ignore
    }
  }, [product.id]);

  async function handleWishlist() {
    setBusy(true);
    setFeedback(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        const res = toggleGuestWishlist(product.id, selectedVariant?.id ?? null);
        setWishlisted(res.added);
        setFeedback({ type: 'ok', msg: res.added ? 'Saved to your wishlist on this device.' : 'Removed from your wishlist.' });
        return;
      }
      if (wishlisted) {
        const { error } = await supabase.from('wishlists').delete().eq('user_id', user.id).eq('product_id', product.id);
        if (error) throw error;
        setWishlisted(false);
        setFeedback({ type: 'ok', msg: 'Removed from your wishlist.' });
      } else {
        const { error } = await supabase.from('wishlists').upsert(
          {
            user_id: user.id,
            product_id: product.id,
            variant_id: selectedVariant?.id ?? null,
          },
          { onConflict: 'user_id,product_id' }
        );
        if (error) throw error;
        setWishlisted(true);
        setFeedback({ type: 'ok', msg: 'Saved to your wishlist.' });
      }
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Wishlist update failed.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-12">
      <div className="grid gap-8 lg:grid-cols-2">
        {/* Image Gallery + Zoom */}
        <div className="space-y-3">
          <div className="relative aspect-square overflow-hidden rounded-2xl border border-ibz-border bg-ibz-card">
            {images[selectedImg]?.public_url ? (
              <>
                <img
                  src={images[selectedImg]!.public_url}
                  alt={product.name}
                  className="h-full w-full cursor-zoom-in object-cover"
                  onClick={() => setZoomOpen(true)}
                />
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label="Zoom image"
                  className="absolute right-3 top-3 rounded-lg bg-black/75 p-2 text-ibz-gold hover:bg-black"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-ibz-muted">No image</div>
            )}
          </div>
          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setSelectedImg(i)}
                  className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border ${
                    selectedImg === i ? 'border-ibz-gold' : 'border-ibz-border'
                  }`}
                >
                  <img src={img.public_url} alt={`${product.name} ${i + 1}`} className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-ibz-gold">{product.brand}</p>
              <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">{product.name}</h1>
              {selectedVariant && (
                <p className="mt-1 text-xs text-ibz-muted">SKU: {selectedVariant.sku}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Share product"
              className="rounded-lg border border-ibz-border bg-ibz-card p-2 text-ibz-muted hover:border-ibz-gold hover:text-ibz-gold"
            >
              <Share2 className="h-4 w-4" />
            </button>
          </div>

          {selectedVariant && (
            <div className="flex flex-wrap items-baseline gap-3 rounded-xl border border-ibz-border bg-ibz-card p-4">
              <span className="text-2xl font-bold text-white">
                {formatINR(selectedVariant.selling_price_paise)}
              </span>
              {selectedVariant.mrp_paise > selectedVariant.selling_price_paise && (
                <>
                  <span className="text-sm text-ibz-muted line-through">
                    MRP {formatINR(selectedVariant.mrp_paise)}
                  </span>
                  <span className="rounded bg-ibz-gold px-2 py-0.5 text-xs font-bold text-black">
                    {discount}% OFF
                  </span>
                </>
              )}
              <span className="ml-auto text-xs font-medium">
                {availableStock > 0 ? (
                  <span className="text-ibz-success">In Stock ({availableStock} available)</span>
                ) : (
                  <span className="text-ibz-error">Out of Stock</span>
                )}
              </span>
            </div>
          )}

          {/* Variant Selection */}
          {variants.length > 0 && (
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-ibz-muted">
                Select Variant / Colour / Size
              </label>
              <div className="flex flex-wrap gap-2">
                {variants.map((v) => {
                  const stock = v.inventory?.available_stock ?? 0;
                  const labelParts = [v.colour, v.size, ...Object.values(v.attributes ?? {})].filter(Boolean);
                  const label = labelParts.length > 0 ? labelParts.join(' / ') : v.sku;
                  const active = v.id === selectedVariant?.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={stock <= 0}
                      onClick={() => {
                        setSelectedVariantId(v.id);
                        setQuantity(1);
                      }}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                        active
                          ? 'border-ibz-gold bg-ibz-gold/15 text-ibz-gold-light'
                          : 'border-ibz-border bg-ibz-card text-white hover:border-ibz-gold/50'
                      } disabled:cursor-not-allowed disabled:opacity-45`}
                    >
                      {label} {stock <= 0 ? '(Out of Stock)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity & Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center rounded-lg border border-ibz-border bg-ibz-card">
              <button
                type="button"
                disabled={!isAvailable || quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="px-3 py-2 text-sm text-white disabled:opacity-40"
              >
                -
              </button>
              <span className="px-4 py-2 text-sm font-semibold">{quantity}</span>
              <button
                type="button"
                disabled={!isAvailable || quantity >= availableStock}
                onClick={() => setQuantity((q) => Math.min(availableStock, q + 1))}
                className="px-3 py-2 text-sm text-white disabled:opacity-40"
              >
                +
              </button>
            </div>

            <button
              type="button"
              disabled={!isAvailable || busy}
              onClick={() => void handleAddToCart(false)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-ibz-gold bg-ibz-card px-5 py-2.5 text-sm font-semibold text-ibz-gold hover:bg-ibz-gold/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ShoppingCart className="h-4 w-4" /> Add to Cart
            </button>

            <button
              type="button"
              disabled={!isAvailable || busy}
              onClick={() => void handleAddToCart(true)}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-ibz-gold px-5 py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Zap className="h-4 w-4" /> Buy Now
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleWishlist()}
              aria-label="Add to wishlist"
              className={`rounded-lg border p-2.5 ${
                wishlisted
                  ? 'border-ibz-gold bg-ibz-gold/15 text-ibz-gold'
                  : 'border-ibz-border bg-ibz-card text-ibz-muted hover:border-ibz-gold hover:text-ibz-gold'
              }`}
            >
              {wishlisted ? <Check className="h-4 w-4" /> : <Heart className="h-4 w-4" />}
            </button>
          </div>

          {feedback && (
            <div
              className={`rounded-lg border p-3 text-sm ${
                feedback.type === 'ok'
                  ? 'border-ibz-success/50 bg-ibz-success/10 text-emerald-300'
                  : 'border-ibz-error/50 bg-ibz-error/10 text-red-300'
              }`}
            >
              {feedback.msg}
            </div>
          )}

          {/* Shipping & Description */}
          <div className="space-y-4 border-t border-ibz-border pt-4">
            <div className="flex items-center gap-2 text-xs text-ibz-muted">
              <Truck className="h-4 w-4 text-ibz-gold" />
              <span>
                {product.shipping_charge_paise && product.shipping_charge_paise > 0
                  ? `Product shipping: ${formatINR(product.shipping_charge_paise)}`
                  : 'Standard store shipping & free-shipping thresholds apply at checkout.'}
              </span>
            </div>

            {product.description && (
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-ibz-gold">Description</h2>
                <p className="mt-1.5 whitespace-pre-line text-sm text-ibz-muted">{product.description}</p>
              </div>
            )}

            {Object.keys(product.specifications ?? {}).length > 0 && (
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-ibz-gold">Specifications</h2>
                <dl className="mt-2 divide-y divide-ibz-border rounded-lg border border-ibz-border bg-ibz-card">
                  {Object.entries(product.specifications).map(([k, v]) => (
                    <div key={k} className="grid grid-cols-2 px-3 py-2 text-xs">
                      <dt className="text-ibz-muted">{k}</dt>
                      <dd className="font-medium text-white">{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-xs text-ibz-muted">
              {product.gst_rate_bps > 0 && <span>Applicable GST: {(product.gst_rate_bps / 100).toFixed(2)}%</span>}
              {product.hsn_code && <span>HSN: {product.hsn_code}</span>}
              {product.warranty_details && (
                <span className="inline-flex items-center gap-1 text-white">
                  <Shield className="h-3.5 w-3.5 text-ibz-gold" /> {product.warranty_details}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="space-y-4 border-t border-ibz-border pt-8">
          <h2 className="text-xl font-bold text-white">Related Products</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {zoomOpen && images[selectedImg]?.public_url && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-4">
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Close zoom"
            className="absolute right-4 top-4 rounded-full bg-ibz-card p-2 text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={images[selectedImg]!.public_url}
            alt={product.name}
            className="max-h-[90vh] max-w-[95vw] object-contain"
          />
        </div>
      )}
    </div>
  );
}
