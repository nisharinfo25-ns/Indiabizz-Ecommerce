'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import {
  BarChart3,
  Bell,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  FolderTree,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackageCheck,
  PackagePlus,
  Settings,
  ShieldAlert,
  Tag,
  Truck,
  Users,
  X,
  LifeBuoy,
} from 'lucide-react';
import { InstallAppButton } from '@customer/components/PwaManager';
import { getBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/browser';

const NAV_ITEMS = [
  { href: '/seller/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/seller/products', label: 'Products', icon: Package },
  { href: '/seller/products?add=1', label: 'Add Product', icon: PackagePlus },
  { href: '/seller/bulk-listing', label: 'Bulk Product Listing', icon: FileSpreadsheet },
  { href: '/seller/categories', label: 'Categories', icon: FolderTree },
  { href: '/seller/inventory', label: 'Inventory Management', icon: Boxes },
  { href: '/seller/orders', label: 'Orders', icon: ClipboardList },
  { href: '/seller/payment-verification', label: 'Payment Verification', icon: CreditCard },
  { href: '/seller/ready-to-dispatch', label: 'Ready to Dispatch', icon: PackageCheck },
  { href: '/seller/shipments', label: 'Dispatch Management', icon: Truck },
  { href: '/seller/delivery-verification', label: 'Delivery Verification', icon: CheckCircle2 },
  { href: '/seller/customers', label: 'Customers', icon: Users },
  { href: '/seller/support', label: 'Customer Support', icon: LifeBuoy },
  { href: '/seller/coupons', label: 'Offers and Coupons', icon: Tag },
  { href: '/seller/banners', label: 'Banner Management', icon: ImageIcon },
  { href: '/seller/notifications', label: 'Notifications', icon: Bell },
  { href: '/seller/reports', label: 'Reports', icon: BarChart3 },
  { href: '/seller/settings', label: 'Business Settings', icon: Settings },
  { href: '/seller/audit-logs', label: 'Audit Logs', icon: ShieldAlert },
] as const;

export function SellerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [sellerEmail, setSellerEmail] = useState<string>('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (pathname === '/seller/login') {
      setAuthorized(true);
      return;
    }

    if (!isSupabaseConfigured()) {
      setAuthorized(false);
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const client = new IndiabizzApiClient(supabase);
    let active = true;

    async function verifySeller() {
      const me = await client.getCurrentUserWithRole();
      if (!active) return;
      if (!me.userId || !me.isSeller) {
        setAuthorized(false);
        router.replace('/login');
        return;
      }
      setSellerEmail(me.email || '');
      setAuthorized(true);

      const { count } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('recipient_role', 'seller_admin')
        .eq('is_read', false);
      if (active) setUnreadCount(count ?? 0);
    }

    void verifySeller();
    const unsub = client.subscribeOrdersAndNotifications('seller-shell-notif', () => {
      void verifySeller();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [pathname, router]);

  if (pathname === '/seller/login') {
    return <>{children}</>;
  }

  if (authorized === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ibz-bg text-sm text-ibz-muted">
        Verifying seller authorization...
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-ibz-bg p-6 text-center">
        <p className="text-sm text-ibz-muted">Authorized Seller access required.</p>
        <Link href="/login" className="mt-4 rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black">
          Go to Sign In
        </Link>
      </div>
    );
  }

  async function handleLogout() {
    await getBrowserSupabaseClient().auth.signOut();
    router.replace('/login');
  }

  const sidebarContent = (isDesktop = false) => (
    <div className="flex h-full flex-col bg-ibz-secondary">
      <div className="flex items-center justify-between border-b border-ibz-border px-3 py-4">
        <Link href="/seller/dashboard" className="flex items-center gap-2 overflow-hidden">
          <img src="/brand/logo.png" alt="INDIABIZZ" className="h-8 w-auto object-contain" />
        </Link>
        {isDesktop && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Collapse sidebar"
            className="rounded p-1 text-ibz-muted hover:text-ibz-gold"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3" aria-label="Seller Sidebar">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const cleanHref = item.href.split('?')[0]!;
          const active = pathname === cleanHref || (cleanHref !== '/seller/products' && pathname.startsWith(`${cleanHref}/`));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              title={item.label}
              className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                active
                  ? 'bg-ibz-gold text-black font-semibold'
                  : 'text-ibz-muted hover:bg-ibz-card hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="h-4 w-4 shrink-0" />
                {(!isDesktop || !collapsed) && <span className="truncate">{item.label}</span>}
              </span>
              {item.href === '/seller/notifications' && unreadCount > 0 && (!isDesktop || !collapsed) && (
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${active ? 'bg-black text-ibz-gold' : 'bg-ibz-gold text-black'}`}>
                  {unreadCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-ibz-border p-3 space-y-2">
        {(!isDesktop || !collapsed) && (
          <>
            <InstallAppButton className="flex w-full items-center justify-center gap-2 rounded-lg border border-ibz-gold/40 bg-ibz-card py-2 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black" />
            <p className="truncate text-[11px] text-ibz-muted">{sellerEmail}</p>
          </>
        )}
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-ibz-border px-3 py-2 text-xs font-medium text-red-400 hover:border-red-400 hover:bg-red-500/10"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {(!isDesktop || !collapsed) && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-ibz-bg text-white">
      {/* Desktop Collapsible Sidebar */}
      <aside className={`hidden shrink-0 border-r border-ibz-border transition-all lg:block ${collapsed ? 'w-16' : 'w-64'}`}>
        <div className="sticky top-0 h-screen">{sidebarContent(true)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 border-r border-ibz-border bg-ibz-secondary">{sidebarContent(false)}</div>
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/70"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-ibz-border bg-ibz-secondary/95 px-4 py-3 backdrop-blur lg:px-6 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-lg border border-ibz-border p-1.5 text-white lg:hidden"
              aria-label="Toggle seller navigation"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <span className="text-sm font-semibold text-white">INDIABIZZ Seller Administration</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/seller/bulk-listing"
              className="hidden rounded-lg border border-ibz-gold/40 bg-ibz-card px-3 py-1.5 text-xs font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black sm:inline-block"
            >
              Bulk Listing
            </Link>
            <Link
              href="/seller/notifications"
              className="relative rounded-lg border border-ibz-border bg-ibz-card p-2 text-ibz-muted hover:text-ibz-gold"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-ibz-gold px-1 text-[10px] font-bold text-black">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
