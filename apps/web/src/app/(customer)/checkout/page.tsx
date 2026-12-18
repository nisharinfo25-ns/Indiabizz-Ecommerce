'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useEffect, useState, Suspense } from 'react';
import { calculateCartTotals, formatINR } from '@indiabizz/business-logic';
import type { Address, Coupon, Product, ProductVariant, StoreSettings } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

interface CheckoutLine {
  variant_id: string;
  quantity: number;
  variant: ProductVariant & { product: Product };
}

function CheckoutInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const buyNowVariant = searchParams.get('buyNowVariant');
  const buyNowQty = Math.max(1, Number(searchParams.get('qty') || 1));
  const couponParam = searchParams.get('coupon') || '';

  const [lines, setLines] = useState<CheckoutLine[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [coupon, setCoupon] = useState<Pick<
    Coupon,
    'code' | 'discount_type' | 'discount_value' | 'min_order_paise' | 'max_discount_paise'
  > | null>(null);
  const [couponCode, setCouponCode] = useState(couponParam);
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const [form, setForm] = useState({
    recipient_name: '',
    mobile_number: '',
    email: '',
    door_number: '',
    street: '',
    area: '',
    landmark: '',
    city: '',
    state: '',
    pincode: '',
  });
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getBrowserSupabaseClient();
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login?next=/checkout');
        return;
      }

      const [{ data: prof }, { data: addrs }, { data: st }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
        supabase.from('addresses').select('*').eq('user_id', user.id).order('is_default', { ascending: false }),
        supabase.from('store_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

      const saved = (addrs ?? []) as Address[];
      setAddresses(saved);
      setStore((st as StoreSettings | null) ?? null);

      const def = saved.find((a) => a.is_default) ?? saved[0];
      if (def) {
        setForm({
          recipient_name: def.recipient_name,
          mobile_number: def.mobile_number,
          email: def.email,
          door_number: def.door_number,
          street: def.street,
          area: def.area,
          landmark: def.landmark ?? '',
          city: def.city,
          state: def.state,
          pincode: def.pincode,
        });
      } else {
        setForm((f) => ({
          ...f,
          recipient_name: prof?.full_name || '',
          mobile_number: prof?.phone || '',
          email: prof?.email || user.email || '',
        }));
      }

      if (buyNowVariant) {
        const { data: v } = await supabase
          .from('product_variants')
          .select('*, inventory(*), product:products(*)')
          .eq('id', buyNowVariant)
          .maybeSingle();
        if (v) {
          setLines([{ variant_id: v.id, quantity: buyNowQty, variant: v as CheckoutLine['variant'] }]);
        }
      } else {
        const { data: cart } = await supabase
          .from('carts')
          .select('coupon_code, cart_items(variant_id, quantity, variant:product_variants(*, inventory(*), product:products(*)))')
          .eq('user_id', user.id)
          .maybeSingle();
        const items = ((cart as { cart_items?: CheckoutLine[] } | null)?.cart_items ?? []).filter((r) => Boolean(r.variant));
        setLines(items);
        if (!couponParam && (cart as { coupon_code?: string | null } | null)?.coupon_code) {
          setCouponCode((cart as { coupon_code: string }).coupon_code);
        }
      }
      setLoading(false);
    }
    void load();
  }, [buyNowVariant, buyNowQty, couponParam, router]);

  function selectSavedAddress(addr: Address) {
    setForm({
      recipient_name: addr.recipient_name,
      mobile_number: addr.mobile_number,
      email: addr.email,
      door_number: addr.door_number,
      street: addr.street,
      area: addr.area,
      landmark: addr.landmark ?? '',
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
    });
  }

  async function applyCoupon() {
    setError(null);
    if (!couponCode.trim()) return;
    const subtotalOnly = lines.reduce((s, i) => s + i.variant.selling_price_paise * i.quantity, 0);
    const res = await fetch('/api/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: couponCode.trim(), subtotalPaise: subtotalOnly }),
    });
    const json = await res.json();
    if (!res.ok) {
      setCoupon(null);
      setError(json.error || 'Invalid coupon.');
      return;
    }
    setCoupon(json.coupon);
  }

  async function placeOrder(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || lines.length === 0) return;
    setError(null);
    setSubmitting(true);

    try {
      const supabase = getBrowserSupabaseClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          idempotencyKey,
          items: lines.map((l) => ({ variant_id: l.variant_id, quantity: l.quantity })),
          shippingAddress: form,
          couponCode: coupon?.code || couponCode.trim() || null,
          customerNotes: notes.trim() || null,
          clearCart: !buyNowVariant,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      const json = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
      if (!res.ok) {
        const msg = json?.error || json?.message || `Unable to place order (HTTP ${res.status}). Please try again.`;
        const rid = json?.requestId ? ` (Ref: ${String(json.requestId).slice(0, 8)})` : '';
        throw new Error(msg + rid);
      }
      if (!json?.order?.id) {
        throw new Error('Order response was incomplete. Please check My Orders before retrying.');
      }

      window.dispatchEvent(new Event('indiabizz:cart-updated'));
      router.push(`/order-success/${json.order.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order.');
      setSubmitting(false);
    }
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Preparing checkout...</div>;
  if (lines.length === 0) {
    return (
      <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center text-sm text-ibz-muted">
        No items to checkout. Add products to your cart first.
      </div>
    );
  }

  const totals = calculateCartTotals(
    lines.map((l) => ({
      selling_price_paise: l.variant.selling_price_paise,
      gst_rate_bps: l.variant.product.gst_rate_bps,
      quantity: l.quantity,
    })),
    {
      defaultShippingPaise: store?.default_shipping_paise ?? 0,
      freeShippingThresholdPaise: store?.free_shipping_threshold_paise ?? 0,
      coupon,
    }
  );

  return (
    <form onSubmit={placeOrder} className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <h1 className="text-2xl font-bold text-white">Checkout</h1>

        <div className="rounded-xl border border-ibz-gold/50 bg-ibz-gold/10 p-4 text-sm font-medium text-ibz-gold-light">
          Place your order now. After placing your order, please wait for seller confirmation and manual UPI payment instructions.
        </div>

        {addresses.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-sm font-semibold text-white">Select Saved Address</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {addresses.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => selectSavedAddress(a)}
                  className="rounded-xl border border-ibz-border bg-ibz-card p-3 text-left text-xs hover:border-ibz-gold"
                >
                  <p className="font-semibold text-ibz-gold">{a.label} — {a.recipient_name}</p>
                  <p className="mt-0.5 text-ibz-muted">{a.door_number}, {a.street}, {a.area}, {a.city} - {a.pincode}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-ibz-border bg-ibz-card p-5 space-y-4">
          <h2 className="text-base font-bold text-white">Delivery Details</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ['recipient_name', 'Customer Name', true],
                ['mobile_number', 'Mobile Number (10 digits)', true],
                ['email', 'Email', true],
                ['door_number', 'Door Number', true],
                ['street', 'Street', true],
                ['area', 'Area', true],
                ['landmark', 'Landmark (Optional)', false],
                ['city', 'City', true],
                ['state', 'State', true],
                ['pincode', 'Pincode (6 digits)', true],
              ] as const
            ).map(([field, label, req]) => (
              <div key={field}>
                <label className="block text-xs text-ibz-muted">{label}</label>
                <input
                  type="text"
                  required={req}
                  value={form[field]}
                  onChange={(e) => setForm((f) => ({ ...f, [field]: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs text-ibz-muted">Order Notes (Optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="h-fit space-y-4 rounded-xl border border-ibz-border bg-ibz-card p-5">
        <h2 className="text-lg font-bold text-white">Order Summary</h2>
        <div className="space-y-2 border-b border-ibz-border pb-3 text-xs">
          {lines.map((l) => (
            <div key={l.variant_id} className="flex justify-between gap-2">
              <span className="text-ibz-muted">
                {l.variant.product.name} ({l.variant.sku}) x {l.quantity}
              </span>
              <span className="font-medium text-white">
                {formatINR(l.variant.selling_price_paise * l.quantity)}
              </span>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={couponCode}
            onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
            placeholder="Coupon code"
            className="flex-1 rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-1.5 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => void applyCoupon()}
            className="rounded-lg border border-ibz-gold px-3 py-1.5 text-xs font-semibold text-ibz-gold"
          >
            Apply
          </button>
        </div>

        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-ibz-muted">Subtotal</dt><dd>{formatINR(totals.subtotalPaise)}</dd></div>
          <div className="flex justify-between"><dt className="text-ibz-muted">Discount</dt><dd className="text-ibz-success">-{formatINR(totals.discountPaise)}</dd></div>
          <div className="flex justify-between"><dt className="text-ibz-muted">Shipping</dt><dd>{totals.shippingPaise === 0 ? 'Free' : formatINR(totals.shippingPaise)}</dd></div>
          <div className="flex justify-between"><dt className="text-ibz-muted">Tax (GST)</dt><dd>{formatINR(totals.taxPaise)}</dd></div>
          <div className="flex justify-between border-t border-ibz-border pt-2 font-bold">
            <dt>Estimated Payable</dt>
            <dd className="text-ibz-gold">{formatINR(totals.totalPaise)}</dd>
          </div>
        </dl>

        {error && <div className="rounded-lg border border-ibz-error/50 bg-ibz-error/10 p-2.5 text-xs text-red-300"><p>{error}</p><p className="mt-2 text-red-200/90">Need help? <Link href="/support" className="underline text-ibz-gold">Contact Support</Link></p></div>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-ibz-gold py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light disabled:opacity-50"
        >
          {submitting ? 'Placing Order...' : 'Place Order'}
        </button>
      </div>
    </form>
  );
}

export default function CheckoutPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-ibz-muted">Loading checkout...</div>}>
      <CheckoutInner />
    </Suspense>
  );
}
