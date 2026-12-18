'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Bell,
  Heart,
  Home,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingCart,
  User,
  X,
} from 'lucide-react';
import { getGuestCart } from '@customer/lib/guest-cart';
import { getBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/browser';
import { InstallAppButton } from './PwaManager';

interface StoreFooterInfo {
  business_name?: string;
  business_address?: string;
  contact_phone?: string;
  support_email?: string;
}

export function CustomerShell({
  children,
  storeInfo,
}: {
  children: React.ReactNode;
  storeInfo?: StoreFooterInfo | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [cartCount, setCartCount] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setCartCount(getGuestCart().reduce((s, i) => s + i.quantity, 0));
      return;
    }
    const supabase = getBrowserSupabaseClient();

    async function loadHeaderCounts() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setIsLoggedIn(Boolean(user));
      if (!user) {
        setCartCount(getGuestCart().reduce((s, i) => s + i.quantity, 0));
        setUnreadNotifications(0);
        return;
      }

      const [{ data: cart }, { count: notifCount }] = await Promise.all([
        supabase.from('carts').select('id, cart_items(quantity)').eq('user_id', user.id).maybeSingle(),
        supabase
          .from('notifications')
          .select('*', { count: 'exact', head: true })
          .eq('recipient_role', 'customer')
          .eq('recipient_user_id', user.id)
          .eq('is_read', false),
      ]);

      const items = (cart as { cart_items?: Array<{ quantity: number }> } | null)?.cart_items ?? [];
      setCartCount(items.reduce((sum, i) => sum + i.quantity, 0));
      setUnreadNotifications(notifCount ?? 0);
    }

    void loadHeaderCounts();
    const { data: sub } = supabase.auth.onAuthStateChange(() => {
      void loadHeaderCounts();
    });
    const handler = () => void loadHeaderCounts();
    window.addEventListener('indiabizz:cart-updated', handler);
    return () => {
      sub.subscription.unsubscribe();
      window.removeEventListener('indiabizz:cart-updated', handler);
    };
  }, [pathname]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      router.push('/products');
      return;
    }
    router.push(`/products?q=${encodeURIComponent(q)}`);
  }

  async function handleLogout() {
    await getBrowserSupabaseClient().auth.signOut();
    setDrawerOpen(false);
    router.push('/');
    router.refresh();
  }

  return (
    <div className="flex min-h-screen flex-col bg-ibz-bg text-ibz-text">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-ibz-border bg-ibz-secondary/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-ibz-border bg-ibz-card p-2 text-ibz-muted hover:text-ibz-gold lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="INDIABIZZ Home">
              <img src="/brand/logo.png" alt="INDIABIZZ" className="h-8 w-auto object-contain sm:h-9" />
            </Link>
          </div>

          <form onSubmit={handleSearchSubmit} className="hidden max-w-md flex-1 md:flex">
            <div className="relative w-full">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ibz-muted" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products, brands, categories..."
                aria-label="Search products"
                className="w-full rounded-lg border border-ibz-border bg-ibz-card py-2 pl-9 pr-4 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none"
              />
            </div>
          </form>

          <nav className="flex items-center gap-2 sm:gap-3" aria-label="Customer Navigation">
            <Link href="/products" className="hidden text-xs font-medium text-ibz-muted hover:text-ibz-gold lg:inline-block">
              All Products
            </Link>
            <Link href="/categories" className="hidden text-xs font-medium text-ibz-muted hover:text-ibz-gold lg:inline-block">
              Categories
            </Link>
            <Link href="/products?new=1" className="hidden text-xs font-medium text-ibz-muted hover:text-ibz-gold xl:inline-block">
              New Arrivals
            </Link>
            <Link href="/products?offers=1" className="hidden text-xs font-medium text-ibz-muted hover:text-ibz-gold xl:inline-block">
              Offers
            </Link>

            <InstallAppButton compact className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-ibz-gold/40 bg-ibz-card px-2.5 py-1.5 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black" />

            <Link
              href="/wishlist"
              aria-label="Wishlist"
              className="rounded-lg border border-ibz-border bg-ibz-card p-2 text-ibz-muted hover:border-ibz-gold hover:text-ibz-gold"
            >
              <Heart className="h-4 w-4" />
            </Link>
            <Link
              href="/notifications"
              aria-label="Notifications"
              className="relative rounded-lg border border-ibz-border bg-ibz-card p-2 text-ibz-muted hover:border-ibz-gold hover:text-ibz-gold"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-ibz-gold px-1 text-[10px] font-bold text-black">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </Link>
            <Link
              href="/cart"
              aria-label="Shopping Cart"
              className="relative rounded-lg border border-ibz-border bg-ibz-card p-2 text-ibz-muted hover:border-ibz-gold hover:text-ibz-gold"
            >
              <ShoppingCart className="h-4 w-4" />
              {cartCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-ibz-gold px-1 text-[10px] font-bold text-black">
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </Link>
            {isLoggedIn ? (
              <div className="hidden items-center gap-2 sm:flex">
                <Link
                  href="/orders"
                  className="rounded-lg border border-ibz-gold/40 bg-ibz-gold px-3 py-1.5 text-xs font-semibold text-black hover:bg-ibz-gold-light"
                >
                  My Orders
                </Link>
                <Link
                  href="/account/profile"
                  aria-label="My Profile"
                  className="rounded-lg border border-ibz-border bg-ibz-card p-2 text-ibz-muted hover:text-ibz-gold"
                >
                  <User className="h-4 w-4" />
                </Link>
              </div>
            ) : (
              <Link
                href="/login"
                className="rounded-lg border border-ibz-gold/40 bg-ibz-gold px-3 py-1.5 text-xs font-semibold text-black hover:bg-ibz-gold-light"
              >
                Sign In
              </Link>
            )}
          </nav>
        </div>

        {/* Mobile Search Bar */}
        <div className="border-t border-ibz-border/60 px-4 py-2 md:hidden">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ibz-muted" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search for products..."
              aria-label="Search products mobile"
              className="w-full rounded-lg border border-ibz-border bg-ibz-card py-1.5 pl-9 pr-3 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none"
            />
          </form>
        </div>
      </header>

      {/* Slide-out Customer Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="flex w-72 flex-col border-r border-ibz-border bg-ibz-secondary p-4">
            <div className="flex items-center justify-between border-b border-ibz-border pb-3">
              <img src="/brand/logo.png" alt="INDIABIZZ" className="h-8 w-auto" />
              <button type="button" onClick={() => setDrawerOpen(false)} className="text-ibz-muted hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 flex-1 space-y-1 overflow-y-auto text-sm">
              {[
                ['/', 'Home'],
                ['/products', 'All Products'],
                ['/categories', 'Categories'],
                ['/products?new=1', 'New Arrivals'],
                ['/products?offers=1', 'Offers'],
                ['/wishlist', 'Wishlist'],
                ['/cart', `My Cart (${cartCount})`],
                ['/orders', 'My Orders'],
                ['/account/addresses', 'Saved Addresses'],
                ['/notifications', `Notifications (${unreadNotifications})`],
                ['/account/profile', 'My Profile'],
                ['/support', 'Customer Support'],
              ].map(([href, label]) => (
                <Link
                  key={href}
                  href={href!}
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-lg px-3 py-2 text-ibz-muted hover:bg-ibz-card hover:text-ibz-gold"
                >
                  {label}
                </Link>
              ))}
              <div className="pt-2">
                <InstallAppButton className="flex w-full items-center justify-center gap-2 rounded-lg border border-ibz-gold/50 bg-ibz-card py-2 text-xs font-semibold text-ibz-gold" />
              </div>
              {isLoggedIn ? (
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="mt-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-red-400 hover:bg-red-500/10"
                >
                  <LogOut className="h-4 w-4" /> Logout
                </button>
              ) : (
                <Link
                  href="/login"
                  onClick={() => setDrawerOpen(false)}
                  className="mt-2 block rounded-lg bg-ibz-gold py-2 text-center text-xs font-semibold text-black"
                >
                  Sign In / Register
                </Link>
              )}
            </div>
          </div>
          <button type="button" onClick={() => setDrawerOpen(false)} className="flex-1 bg-black/75" aria-label="Close drawer" />
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-24 sm:px-4 sm:py-5 md:pb-8">{children}</main>

      {/* Footer */}
      <footer className="border-t border-ibz-border bg-ibz-secondary pb-20 md:pb-8">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <img src="/brand/logo.png" alt="INDIABIZZ" className="h-10 w-auto object-contain" />
            <p className="mt-3 text-sm text-ibz-muted">
              Official direct-to-consumer store. Verified quality, transparent manual UPI verification, and reliable courier dispatch.
            </p>
            <div className="mt-4">
              <InstallAppButton />
            </div>
          </div>
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-ibz-gold">Shop</h3>
            <ul className="mt-3 space-y-2 text-sm text-ibz-muted">
              <li><Link href="/products" className="hover:text-white">All Products</Link></li>
              <li><Link href="/categories" className="hover:text-white">Categories</Link></li>
              <li><Link href="/products?new=1" className="hover:text-white">New Arrivals</Link></li>
              <li><Link href="/products?offers=1" className="hover:text-white">Offers</Link></li>
              <li><Link href="/wishlist" className="hover:text-white">Wishlist</Link></li>
              <li><Link href="/cart" className="hover:text-white">My Cart</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-ibz-gold">Account &amp; Care</h3>
            <ul className="mt-3 space-y-2 text-sm text-ibz-muted">
              <li><Link href="/orders" className="hover:text-white">My Orders</Link></li>
              <li><Link href="/account/profile" className="hover:text-white">My Profile</Link></li>
              <li><Link href="/account/addresses" className="hover:text-white">Saved Addresses</Link></li>
              <li><Link href="/notifications" className="hover:text-white">Notifications</Link></li>
              <li><Link href="/support" className="hover:text-white">Contact Us</Link></li>
              <li><Link href="/policies#about" className="hover:text-white">About Us</Link></li>
              <li><Link href="/policies#shipping" className="hover:text-white">Shipping Policy</Link></li>
              <li><Link href="/policies#payment" className="hover:text-white">Payment Policy</Link></li>
              <li><Link href="/policies#cancellation" className="hover:text-white">Cancellation Policy</Link></li>
              <li><Link href="/policies#privacy" className="hover:text-white">Privacy Policy</Link></li>
              <li><Link href="/policies#terms" className="hover:text-white">Terms &amp; Conditions</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-ibz-gold">Business Info</h3>
            <div className="mt-3 space-y-1.5 text-sm text-ibz-muted">
              <p className="font-medium text-white">{storeInfo?.business_name || 'INDIABIZZ'}</p>
              {storeInfo?.business_address && <p>{storeInfo.business_address}</p>}
              {storeInfo?.contact_phone && <p>Phone: {storeInfo.contact_phone}</p>}
              {storeInfo?.support_email && <p>Email: {storeInfo.support_email}</p>}
            </div>
          </div>
        </div>
        <div className="border-t border-ibz-border px-4 py-4 text-center text-xs text-ibz-muted">
          &copy; {new Date().getFullYear()} INDIABIZZ. Developed by <span className="text-ibz-gold">Code &amp; Construct</span>.
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      {!pathname.startsWith('/checkout') && !pathname.startsWith('/order-success') && (
      <nav
        aria-label="Mobile Bottom Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-ibz-border bg-ibz-secondary/95 backdrop-blur md:hidden"
      >
        {[
          { href: '/', label: 'Home', icon: Home },
          { href: '/categories', label: 'Categories', icon: LayoutGrid },
          { href: '/wishlist', label: 'Wishlist', icon: Heart },
          { href: '/cart', label: 'Cart', icon: ShoppingCart, badge: cartCount },
          { href: isLoggedIn ? '/account/profile' : '/login', label: 'Account', icon: User },
        ].map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex flex-col items-center justify-center py-2 text-[11px] font-medium ${
                active ? 'text-ibz-gold' : 'text-ibz-muted'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="mt-0.5">{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span className="absolute right-3 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-ibz-gold px-1 text-[10px] font-bold text-black">
                  {item.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      )}
    </div>
  );
}
