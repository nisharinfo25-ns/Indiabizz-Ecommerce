import Link from 'next/link';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { ProductCard } from '@customer/components/ProductCard';
import { RecentlyViewedShelf } from '@customer/components/RecentlyViewedShelf';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import { ArrowRight, ShieldCheck, Truck, Wallet } from 'lucide-react';
import type { Banner, Category, Product, StoreSettings } from '@indiabizz/shared-types';

export const dynamic = 'force-dynamic';

function minSellingPricePaise(p: Product): number {
  const prices = (p.variants ?? [])
    .filter((v) => v.is_active && !v.is_archived)
    .map((v) => v.selling_price_paise);
  return prices.length ? Math.min(...prices) : Number.MAX_SAFE_INTEGER;
}

export default async function HomePage() {
  let banners: Banner[] = [];
  let categories: Category[] = [];
  let featured: Product[] = [];
  let newArrivals: Product[] = [];
  let trending: Product[] = [];
  let bestSellers: Product[] = [];
  let specialOffers: Product[] = [];
  let allForShelves: Product[] = [];
  let store: StoreSettings | null = null;
  const configured = isServerSupabaseConfigured();

  if (configured) {
    try {
      const supabase = await getServerSupabaseClient();
      const client = new IndiabizzApiClient(supabase);
      const [b, c, f, n, tr, bs, so, all, st] = await Promise.all([
        client.listBanners(false),
        client.listCategories(false),
        client.listProducts({ featuredOnly: true, pageSize: 8 }),
        client.listProducts({ newArrivalsOnly: true, pageSize: 8 }),
        client.listProducts({ trendingOnly: true, pageSize: 8 }),
        client.listProducts({ bestSellersOnly: true, pageSize: 8 }),
        client.listProducts({ specialOffersOnly: true, pageSize: 8 }),
        client.listProducts({ pageSize: 24, sort: 'newest' }),
        client.getStoreSettings(),
      ]);
      banners = b;
      categories = c;
      featured = f.items;
      newArrivals = n.items;
      trending = tr.items;
      bestSellers = bs.items;
      specialOffers = so.items;
      allForShelves = all.items;
      store = st;
    } catch {
      // Clean unpopulated state
    }
  }

  const rootCategories = categories.filter((c) => !c.parent_id);
  const heroBanner = banners[0];
  const under499 = allForShelves.filter((p) => minSellingPricePaise(p) <= 49900).slice(0, 8);
  const under999 = allForShelves.filter((p) => minSellingPricePaise(p) <= 99900).slice(0, 8);
  const recommended = (featured.length > 0 ? featured : trending.length > 0 ? trending : newArrivals).slice(0, 8);
  const dealOfDay = specialOffers[0] ?? featured[0] ?? null;

  const byCategoryName = (name: string) => {
    const cat = categories.find((c) => c.name.toLowerCase().includes(name.toLowerCase()));
    if (!cat) return [] as Product[];
    return allForShelves.filter((p) => p.category_id === cat.id || p.subcategory_id === cat.id).slice(0, 8);
  };
  const featuredWatches = byCategoryName('watch');
  const featuredShoes = byCategoryName('shoe');
  const featuredSandals = byCategoryName('sandal').length ? byCategoryName('sandal') : byCategoryName('slipper');

  return (
    <div className="space-y-12">
      <section className="overflow-hidden rounded-2xl border border-ibz-border bg-ibz-secondary">
        {heroBanner ? (
          <div className="grid items-center gap-6 p-6 md:grid-cols-2 md:p-10">
            <div className="space-y-4">
              <span className="inline-block rounded-full border border-ibz-gold/40 bg-ibz-gold/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-ibz-gold">
                Official Store
              </span>
              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{heroBanner.title}</h1>
              {heroBanner.subtitle && <p className="text-sm text-ibz-muted sm:text-base">{heroBanner.subtitle}</p>}
              <div className="pt-2">
                <Link href={heroBanner.target_url || '/products'} className="inline-flex items-center gap-2 rounded-lg bg-ibz-gold px-5 py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light">
                  {heroBanner.cta_label || 'Shop Now'} <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
            <div className="overflow-hidden rounded-xl border border-ibz-border bg-ibz-card">
              <img src={heroBanner.image_url} alt={heroBanner.title} className="h-64 w-full object-cover md:h-80" />
            </div>
          </div>
        ) : (
          <div className="grid items-center gap-6 p-6 md:grid-cols-2 md:p-10">
            <div className="space-y-4">
              <span className="inline-block rounded-full border border-ibz-gold/40 bg-ibz-gold/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-ibz-gold">
                INDIABIZZ Direct
              </span>
              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Premium products. Trusted manual verification.
              </h1>
              <p className="text-sm text-ibz-muted sm:text-base">
                Shop watches, shoes, sandals and more. Place your order first, then pay securely via manual UPI after seller confirmation.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link href="/products" className="inline-flex items-center gap-2 rounded-lg bg-ibz-gold px-5 py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light">
                  Explore Catalog <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/categories" className="inline-flex items-center gap-2 rounded-lg border border-ibz-border bg-ibz-card px-5 py-2.5 text-sm font-semibold text-white hover:border-ibz-gold">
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

      {banners.length > 1 && (
        <section className="flex gap-4 overflow-x-auto pb-1">
          {banners.slice(1).map((b) => (
            <Link key={b.id} href={b.target_url || '/products'} className="group flex min-w-[280px] flex-1 items-center justify-between gap-4 rounded-xl border border-ibz-border bg-ibz-card p-5 hover:border-ibz-gold/60">
              <div>
                <h2 className="text-base font-bold text-white group-hover:text-ibz-gold">{b.title}</h2>
                {b.subtitle && <p className="mt-1 text-xs text-ibz-muted">{b.subtitle}</p>}
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-ibz-gold">{b.cta_label || 'View Offer'} <ArrowRight className="h-3.5 w-3.5" /></span>
              </div>
              <img src={b.image_url} alt={b.title} className="h-20 w-28 rounded-lg object-cover" />
            </Link>
          ))}
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="flex items-start gap-3 rounded-xl border border-ibz-border bg-ibz-card p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-ibz-gold" />
          <div><h3 className="text-sm font-semibold text-white">Seller-Confirmed Orders</h3><p className="mt-0.5 text-xs text-ibz-muted">Stock is verified and reserved before payment is requested.</p></div>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-ibz-border bg-ibz-card p-4">
          <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-ibz-gold" />
          <div><h3 className="text-sm font-semibold text-white">Manual UPI Verification</h3><p className="mt-0.5 text-xs text-ibz-muted">Pay directly via UPI only after seller confirmation. No auto-debit.</p></div>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-ibz-border bg-ibz-card p-4">
          <Truck className="mt-0.5 h-5 w-5 shrink-0 text-ibz-gold" />
          <div><h3 className="text-sm font-semibold text-white">Tracked Dispatch</h3><p className="mt-0.5 text-xs text-ibz-muted">Manual courier tracking and photo-backed delivery confirmation.</p></div>
        </div>
      </section>

      {dealOfDay && (
        <section className="rounded-2xl border border-ibz-gold/30 bg-gradient-to-r from-ibz-card to-ibz-secondary p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ibz-gold">Deal of the Day</p>
              <h2 className="mt-1 text-2xl font-bold text-white">{dealOfDay.name}</h2>
              <p className="mt-1 text-sm text-ibz-muted">{dealOfDay.brand} • Limited stock available</p>
              <Link href={`/products/${dealOfDay.slug}`} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black hover:bg-ibz-gold-light">Shop Deal <ArrowRight className="h-4 w-4" /></Link>
            </div>
            {dealOfDay.images?.[0]?.public_url && <img src={dealOfDay.images[0].public_url} alt={dealOfDay.name} className="h-44 w-full max-w-xs rounded-xl object-cover md:h-52" />}
          </div>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">Shop by Category</h2>
          <Link href="/categories" className="text-sm font-medium text-ibz-gold hover:underline">View All</Link>
        </div>
        {rootCategories.length > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {rootCategories.slice(0, 12).map((cat) => (
              <Link key={cat.id} href={`/products?category=${encodeURIComponent(cat.id)}`} className="group rounded-xl border border-ibz-border bg-ibz-card p-4 text-center hover:border-ibz-gold">
                {cat.image_url ? (
                  <img src={cat.image_url} alt={cat.name} className="mx-auto h-16 w-16 rounded-lg object-cover" />
                ) : (
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-lg bg-ibz-secondary text-lg font-bold text-ibz-gold">{cat.name.slice(0, 2).toUpperCase()}</div>
                )}
                <p className="mt-2.5 text-sm font-semibold text-white group-hover:text-ibz-gold">{cat.name}</p>
              </Link>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-6 text-center text-sm text-ibz-muted">Categories managed from the Seller Portal will appear here automatically.</div>
        )}
      </section>

      {[
        { title: 'Trending Products', items: trending, href: '/products?sort=popular' },
        { title: 'Best Selling Products', items: bestSellers, href: '/products?bestsellers=1' },
        { title: 'New Arrivals', items: newArrivals, href: '/products?new=1' },
        { title: 'Products Under ₹499', items: under499, href: '/products?maxPrice=499' },
        { title: 'Products Under ₹999', items: under999, href: '/products?maxPrice=999' },
        { title: 'Featured Watches', items: featuredWatches, href: '/products?q=watch' },
        { title: 'Featured Shoes', items: featuredShoes, href: '/products?q=shoe' },
        { title: 'Featured Sandals & Slippers', items: featuredSandals, href: '/products?q=sandal' },
        { title: 'Recommended Products', items: recommended, href: '/products?featured=1' },
        { title: 'Special Offers', items: specialOffers, href: '/products?offers=1' },
      ].map((shelf) =>
        shelf.items.length > 0 ? (
          <section key={shelf.title} className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">{shelf.title}</h2>
              <Link href={shelf.href} className="text-sm font-medium text-ibz-gold hover:underline">View More</Link>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {shelf.items.map((product) => <ProductCard key={`${shelf.title}-${product.id}`} product={product} />)}
            </div>
          </section>
        ) : null
      )}

      <RecentlyViewedShelf />

      <section className="rounded-2xl border border-ibz-border bg-ibz-card p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-bold text-white">Customer Support</h2>
            <p className="mt-1 text-sm text-ibz-muted">{store?.support_info || 'Reach our support team for order queries, payment verification help, or policy information.'}</p>
          </div>
          <Link href="/support" className="shrink-0 rounded-lg border border-ibz-gold bg-ibz-gold/10 px-4 py-2 text-sm font-semibold text-ibz-gold hover:bg-ibz-gold hover:text-black">Contact Support</Link>
        </div>
      </section>
    </div>
  );
}
