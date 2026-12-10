import type { SupabaseClient } from '@supabase/supabase-js';

export interface GuestCartItem {
  variant_id: string;
  quantity: number;
}

const GUEST_CART_KEY = 'indiabizz_guest_cart';
const RECENT_KEY = 'indiabizz_recently_viewed';

export function getGuestCart(): GuestCartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addToGuestCart(variantId: string, quantity: number, maxStock: number): GuestCartItem[] {
  const cur = getGuestCart();
  const idx = cur.findIndex((i) => i.variant_id === variantId);
  if (idx >= 0) {
    cur[idx]!.quantity = Math.min(maxStock, cur[idx]!.quantity + quantity);
  } else {
    cur.push({ variant_id: variantId, quantity: Math.min(maxStock, quantity) });
  }
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cur));
  window.dispatchEvent(new Event('indiabizz:cart-updated'));
  return cur;
}

export function clearGuestCart(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(GUEST_CART_KEY);
  window.dispatchEvent(new Event('indiabizz:cart-updated'));
}

export async function mergeGuestCartToDatabase(supabase: SupabaseClient, userId: string): Promise<void> {
  const guest = getGuestCart();
  if (guest.length === 0) return;

  let { data: cart } = await supabase.from('carts').select('id').eq('user_id', userId).maybeSingle();
  if (!cart) {
    const { data: created } = await supabase.from('carts').insert({ user_id: userId }).select('id').single();
    cart = created;
  }
  if (!cart) return;

  for (const item of guest) {
    const { data: existing } = await supabase
      .from('cart_items')
      .select('id, quantity')
      .eq('cart_id', cart.id)
      .eq('variant_id', item.variant_id)
      .maybeSingle();

    if (existing) {
      await supabase
        .from('cart_items')
        .update({ quantity: Math.min(100, existing.quantity + item.quantity) })
        .eq('id', existing.id);
    } else {
      await supabase.from('cart_items').insert({
        cart_id: cart.id,
        variant_id: item.variant_id,
        quantity: Math.min(100, item.quantity),
      });
    }
  }
  clearGuestCart();
}

export interface RecentProductSnap {
  id: string;
  slug: string;
  name: string;
  brand: string;
  pricePaise: number;
  mrpPaise: number;
  imageUrl: string | null;
}

export function recordRecentlyViewed(snap: RecentProductSnap): void {
  if (typeof window === 'undefined') return;
  try {
    const prev = getRecentlyViewed().filter((p) => p.id !== snap.id);
    localStorage.setItem(RECENT_KEY, JSON.stringify([snap, ...prev].slice(0, 8)));
  } catch {
    // ignore storage errors
  }
}

export function getRecentlyViewed(): RecentProductSnap[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
