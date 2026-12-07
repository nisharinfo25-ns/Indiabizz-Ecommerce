'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { calculateCartTotals, formatINR } from '@indiabizz/business-logic';
import type { Coupon, Product, ProductVariant, StoreSettings } from '@indiabizz/shared-types';
import { Trash2 } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

interface CartRow {
  id: string;
  quantity: number;
  variant: ProductVariant & { product: Product & { images?: Array<{ public_url: string; sort_order: number }> } };
}

export default function CartPage() {
  const router = useRouter();
  const [items, setItems] = useState<CartRow[]>([]);
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Pick<
    Coupon,
    'code' | 'discount_type' | 'discount_value' | 'min_order_paise' | 'max_discount_paise'
  > | null>(null);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  async function loadCart() {
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login?next=/cart');
      return;
    }

    const [{ data: cart }, { data: st }] = await Promise.all([
      supabase
        .from('carts')
        .select(
          `id, coupon_code, cart_items(id, quantity, variant:product_variants(*, inventory(*), product:products(*, images:product_images(*))))`
        )
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase.from('store_settings').select('*').eq('id', 1).maybeSingle(),
    ]);

    const rows = ((cart as { cart_items?: CartRow[] } | null)?.cart_items ?? []).filter((r) => Boolean(r.variant));
    setItems(rows);
    setStore((st as StoreSettings | null) ?? null);
    if ((cart as { coupon_code?: string | null } | null)?.coupon_code) {
      setCouponInput((cart as { coupon_code: string }).coupon_code);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadCart();
  }, []);

  async function updateQty(itemId: string, nextQty: number, maxStock: number) {
    if (nextQty < 1 || nextQty > maxStock) return;
    setBusy(true);
    await getBrowserSupabaseClient().from('cart_items').update({ quantity: nextQty }).eq('id', itemId);
    window.dispatchEvent(new Event('indiabizz:cart-updated'));
    await loadCart();
    setBusy(false);
  }

  async function removeItem(itemId: string) {
    setBusy(true);
    await getBrowserSupabaseClient().from('cart_items').delete().eq('id', itemId);
    window.dispatchEvent(new Event('indiabizz:cart-updated'));
    await loadCart();
    setBusy(false);
  }

  async function applyCoupon() {
    setCouponMsg(null);
    if (!couponInput.trim()) return;
    const subtotalOnly = items.reduce((s, i) => s + i.variant.selling_price_paise * i.quantity, 0);
    const res = await fetch('/api/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: couponInput.trim(), subtotalPaise: subtotalOnly }),
    });
    const json = await res.json();
    if (!res.ok) {
      setAppliedCoupon(null);
      setCouponMsg(json.error || 'Invalid coupon.');
      return;
    }
    setAppliedCoupon(json.coupon);
    setCouponMsg(`Coupon ${json.coupon.code} applied.`);
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase.from('carts').update({ coupon_code: json.coupon.code }).eq('user_id', user.id);
    }
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading shopping cart...</div>;

  const totals = calculateCartTotals(
    items.map((i) => ({
      selling_price_paise: i.variant.selling_price_paise,
      gst_rate_bps: i.variant.product.gst_rate_bps,
      quantity: i.quantity,
    })),
    {
      defaultShippingPaise: store?.default_shipping_paise ?? 0,
      freeShippingThresholdPaise: store?.free_shipping_threshold_paise ?? 0,
      coupon: appliedCoupon,
    }
  );

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Shopping Cart</h1>

      {items.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center">
          <p className="text-sm text-ibz-muted">Your shopping cart is empty.</p>
          <Link href="/products" className="mt-4 inline-block rounded-lg bg-ibz-gold px-5 py-2 text-sm font-semibold text-black">
            Continue Shopping
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {items.map((row) => {
              const img = row.variant.product.images?.[0]?.public_url;
              const avail = row.variant.inventory?.available_stock ?? 0;
              return (
                <div key={row.id} className="flex items-center gap-4 rounded-xl border border-ibz-border bg-ibz-card p-4">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-ibz-secondary">
                    {img && <img src={img} alt={row.variant.product.name} className="h-full w-full object-cover" />}
                  </div>
                  <div className="flex-1">
                    <Link href={`/products/${row.variant.product.slug}`} className="text-sm font-semibold text-white hover:text-ibz-gold">
                      {row.variant.product.name}
                    </Link>
                    <p className="text-xs text-ibz-muted">
                      SKU: {row.variant.sku}
                      {row.variant.colour ? ` | ${row.variant.colour}` : ''}
                      {row.variant.size ? ` | ${row.variant.size}` : ''}
                    </p>
                    <p className="mt-1 text-sm font-bold text-ibz-gold">
                      {formatINR(row.variant.selling_price_paise)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || row.quantity <= 1}
                      onClick={() => void updateQty(row.id, row.quantity - 1, avail)}
                      className="rounded border border-ibz-border px-2.5 py-1 text-sm disabled:opacity-40"
                    >
                      -
                    </button>
                    <span className="w-6 text-center text-sm">{row.quantity}</span>
                    <button
                      type="button"
                      disabled={busy || row.quantity >= avail}
                      onClick={() => void updateQty(row.id, row.quantity + 1, avail)}
                      className="rounded border border-ibz-border px-2.5 py-1 text-sm disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void removeItem(row.id)}
                    aria-label="Remove item"
                    className="p-2 text-red-400 hover:text-red-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="space-y-4 rounded-xl border border-ibz-border bg-ibz-card p-5 h-fit">
            <h2 className="text-lg font-bold text-white">Price Summary</h2>

            <div className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Coupon code"
                className="flex-1 rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white focus:border-ibz-gold focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void applyCoupon()}
                className="rounded-lg border border-ibz-gold px-3 py-2 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black"
              >
                Apply
              </button>
            </div>
            {couponMsg && <p className="text-xs text-ibz-gold">{couponMsg}</p>}

            <dl className="space-y-2 border-t border-ibz-border pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-ibz-muted">Subtotal</dt>
                <dd>{formatINR(totals.subtotalPaise)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ibz-muted">Discount</dt>
                <dd className="text-ibz-success">-{formatINR(totals.discountPaise)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ibz-muted">Shipping</dt>
                <dd>{totals.shippingPaise === 0 ? 'Free' : formatINR(totals.shippingPaise)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ibz-muted">Applicable GST</dt>
                <dd>{formatINR(totals.taxPaise)}</dd>
              </div>
              <div className="flex justify-between border-t border-ibz-border pt-2 text-base font-bold text-white">
                <dt>Total Payable</dt>
                <dd className="text-ibz-gold">{formatINR(totals.totalPaise)}</dd>
              </div>
            </dl>

            <Link
              href={appliedCoupon ? `/checkout?coupon=${encodeURIComponent(appliedCoupon.code)}` : '/checkout'}
              className="block w-full rounded-lg bg-ibz-gold py-2.5 text-center text-sm font-semibold text-black hover:bg-ibz-gold-light"
            >
              Proceed to Checkout
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
