import Link from 'next/link';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { ProductCard } from '@customer/components/ProductCard';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import { ArrowRight, ShieldCheck, Truck, Wallet } from 'lucide-react';
import type { Banner, Category, Product, StoreSettings } from '@indiabizz/shared-types';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let banners: Banner[] = [];
  let categories: Category[] = [];
  let featured: Product[] = [];
  let newArrivals: Product[] = [];
  let bestSellers: Product[] = [];
  let specialOffers: Product[] = [];
  let relatedProducts: Product[] = [];
  let store: StoreSettings | null = null;
  const configured = isServerSupabaseConfigured();

  if (configured) {
    try {
      const supabase = await getServerSupabaseClient();
      const client = new IndiabizzApiClient(supabase);
      const [b, c, f, n, bs, so, st] = await Promise.all([
        client.listBanners(false),
        client.listCategories(false),
        client.listProducts({ featuredOnly: true, pageSize: 8 }),
        client.listProducts({ newArrivalsOnly: true, pageSize: 8 }),
        client.listProducts({ bestSellersOnly: true, pageSize: 8 }),
        client.listProducts({ specialOffersOnly: true, pageSize: 8 }),
        client.getStoreSettings(),
      ]);
      banners = b;
      categories = c;
      featured = f.items;
      newArrivals = n.items;
      bestSellers = bs.items;
      specialOffers = so.items;
      store = st;

      const topCategory = categories.find((cat) => !cat.parent_id);
      if (topCategory) {
        const rel = await client.listProducts({ categoryId: topCategory.id, pageSize: 4 });
        relatedProducts = rel.items;
      }
    } catch {
      // Render clean unpopulated state when DB is not yet migrated
    }
  }

  const rootCategories = categories.filter((c) => !c.parent_id);
  const heroBanner = banners[0];

  return (
    <div className="space-y-12">
      {/* Dynamic Promotional Hero Banner */}
      <section className="overflow-hidden rounded-2xl border border-ibz-border bg-ibz-secondary">
        {heroBanner ? (
          <div className="grid items-center gap-6 p-6 md:grid-cols-2 md:p-10">
            <div className="space-y-4">
              <span className="inline-block rounded-full border border-ibz-gold/40 bg-ibz-gold/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-ibz-gold">
                Official Store
              </span>
              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                {heroBanner.title}
              </h1>
              {heroBanner.subtitle && (
                <p className="text-sm text-ibz-muted sm:text-base">{heroBanner.subtitle}</p>
              )}
              <div className="pt-2">
                <Link
                  href={heroBanner.target_url || '/products'}
                  className="inline-flex items-center gap-2 rounded-lg bg-ibz-gold px-5 py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light"
                >
                  {heroBanner.cta_label || 'Shop Now'} <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-ibz-border bg-ibz-card">
              <img
                src={heroBanner.image_url}
                alt={heroBanner.title}
                className="h-64 w-full object-cover md:h-80"
              />
            </div>
          </div>
        ) : (
          <div className="grid items-center gap-6 p-6 md:grid-cols-2 md:p-10">
            <div className="space-y-4">
              <span className="inline-block rounded-full border border-ibz-gold/40 bg-ibz-gold/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-ibz-gold">
                INDIABIZZ Direct
              </span>
              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Verified Quality. Direct Seller Trust.
              </h1>
              <p className="text-sm text-ibz-muted sm:text-base">
                Browse curated categories, place orders confidently, pay via seller-verified UPI after order confirmation, and track your courier dispatch.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/products"
                  className="inline-flex items-center gap-2 rounded-lg bg-ibz-gold px-5 py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light"
                >
                  Explore Catalog <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/categories"
                  className="inline-flex items-center gap-2 rounded-lg border border-ibz-border bg-ibz-card px-5 py-2.5 text-sm font-semibold text-white hover:border-ibz-gold"
                >
                  Browse Categories
                </Link>
              </div>
            </div>
            <div className="flex items-center justify-center rounded-xl border border-ibz-border bg-ibz-bg p-10">
              <img src="/brand/logo.png" alt="INDIABIZZ" className="max-h-40 w-auto object-contain" />
            </div>
          </div>
        )}
      </section>

      {/* Secondary Banners */}
      {banners.length > 1 && (
        <section className="grid gap-4 sm:grid-cols-2">
          {banners.slice(1, 3).map((b) => (
            <Link
              key={b.id}
              href={b.target_url || '/products'}
              className="group flex items-center justify-between gap-4 rounded-xl border border-ibz-border bg-ibz-card p-5 hover:border-ibz-gold/60"
            >
              <div>
                <h2 className="text-base font-bold text-white group-hover:text-ibz-gold">{b.title}</h2>
                {b.subtitle && <p className="mt-1 text-xs text-ibz-muted">{b.subtitle}</p>}
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-ibz-gold">
                  {b.cta_label || 'View Offer'} <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <img src={b.image_url} alt={b.title} className="h-20 w-28 rounded-lg object-cover" />
            </Link>
          ))}
        </section>
      )}

      {/* Trust Strip */}
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="flex items-start gap-3 rounded-xl border border-ibz-border bg-ibz-card p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-ibz-gold" />
          <div>
            <h3 className="text-sm font-semibold text-white">Seller-Confirmed Orders</h3>
            <p className="mt-0.5 text-xs text-ibz-muted">
              Stock is verified and reserved before payment is requested.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-ibz-border bg-ibz-card p-4">
          <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-ibz-gold" />
          <div>
            <h3 className="text-sm font-semibold text-white">Direct Verified UPI</h3>
            <p className="mt-0.5 text-xs text-ibz-muted">
              Pay directly via UPI only after seller confirmation—no middlemen gateways.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-ibz-border bg-ibz-card p-4">
          <Truck className="mt-0.5 h-5 w-5 shrink-0 text-ibz-gold" />
          <div>
            <h3 className="text-sm font-semibold text-white">Verified Courier Dispatch</h3>
            <p className="mt-0.5 text-xs text-ibz-muted">
              Official AWB tracking links and transparent photo-backed delivery verification.
            </p>
          </div>
        </div>
      </section>

      {/* Shop by Category */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">Shop by Category</h2>
          <Link href="/categories" className="text-sm font-medium text-ibz-gold hover:underline">
            View All
          </Link>
        </div>
        {rootCategories.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {rootCategories.slice(0, 12).map((cat) => (
              <Link
                key={cat.id}
                href={`/products?category=${encodeURIComponent(cat.id)}`}
                className="group rounded-xl border border-ibz-border bg-ibz-card p-4 text-center hover:border-ibz-gold"
              >
                {cat.image_url ? (
                  <img
                    src={cat.image_url}
                    alt={cat.name}
                    className="mx-auto h-16 w-16 rounded-lg object-cover"
                  />
                ) : (
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-lg bg-ibz-secondary text-lg font-bold text-ibz-gold">
                    {cat.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <p className="mt-2.5 text-sm font-semibold text-white group-hover:text-ibz-gold">
                  {cat.name}
                </p>
              </Link>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-6 text-center text-sm text-ibz-muted">
            Categories added from the Seller Portal will appear here automatically.
          </div>
        )}
      </section>

      {/* Product Shelves */}
      {[
        { title: 'Featured Products', items: featured, href: '/products?featured=1' },
        { title: 'New Arrivals', items: newArrivals, href: '/products?new=1' },
        { title: 'Best Sellers', items: bestSellers, href: '/products?bestsellers=1' },
        { title: 'Special Offers', items: specialOffers, href: '/products?offers=1' },
        { title: 'More From Top Categories', items: relatedProducts, href: '/products' },
      ].map((shelf) =>
        shelf.items.length > 0 ? (
          <section key={shelf.title} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">{shelf.title}</h2>
              <Link href={shelf.href} className="text-sm font-medium text-ibz-gold hover:underline">
                View More
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {shelf.items.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </section>
        ) : null
      )}

      {/* Contact Info Card */}
      <section className="rounded-2xl border border-ibz-border bg-ibz-card p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-white">Need Assistance?</h2>
            <p className="mt-1 text-sm text-ibz-muted">
              {store?.support_info || 'Reach our support team for order queries, verification assistance, or policy information.'}
            </p>
          </div>
          <Link
            href="/support"
            className="shrink-0 rounded-lg border border-ibz-gold bg-ibz-gold/10 px-4 py-2 text-sm font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black"
          >
            Contact Support
          </Link>
        </div>
      </section>
    </div>
  );
}
