import Link from 'next/link';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { ProductCard } from '@customer/components/ProductCard';
import { RecentlyViewedShelf } from '@customer/components/RecentlyViewedShelf';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import { ArrowRight } from 'lucide-react';
import type { Banner, Category, Product, StoreSettings } from '@indiabizz/shared-types';

export const dynamic = 'force-dynamic';

function minSellingPricePaise(p: Product): number {
  const prices = (p.variants ?? [])
    .filter((v) => v.is_active && !v.is_archived)
    .map((v) => v.selling_price_paise);
  return prices.length ? Math.min(...prices) : Number.MAX_SAFE_INTEGER;
}

function Section({ title, href, items }: { title: string; href: string; items: Product[] }) {
  if (items.length === 0) return null;
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight text-white sm:text-xl">{title}</h2>
        <Link href={href} className="inline-flex items-center gap-1 text-xs font-medium text-ibz-gold hover:underline sm:text-sm">
          View all <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {items.map((product) => <ProductCard key={`${title}-${product.id}`} product={product} />)}
      </div>
    </section>
  );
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

  if (isServerSupabaseConfigured()) {
    try {
      const supabase = await getServerSupabaseClient();
      const client = new IndiabizzApiClient(supabase);
      const [b, c, f, n, tr, bs, so, all, st] = await Promise.all([
        client.listBanners(false),
        client.listCategories(false),
        client.listProducts({ featuredOnly: true, pageSize: 10 }),
        client.listProducts({ newArrivalsOnly: true, pageSize: 10 }),
        client.listProducts({ trendingOnly: true, pageSize: 10 }),
        client.listProducts({ bestSellersOnly: true, pageSize: 10 }),
        client.listProducts({ specialOffersOnly: true, pageSize: 10 }),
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
      // Keep storefront usable even if a section query fails.
    }
  }

  const rootCategories = categories.filter((c) => !c.parent_id && c.is_active);
  const firstProducts = (featured.length > 0 ? featured : allForShelves).slice(0, 10);
  const under499 = allForShelves.filter((p) => minSellingPricePaise(p) <= 49900).slice(0, 10);
  const under999 = allForShelves.filter((p) => minSellingPricePaise(p) <= 99900).slice(0, 10);
  const byCategoryName = (name: string) => {
    const cat = categories.find((c) => c.name.toLowerCase().includes(name.toLowerCase()));
    if (!cat) return [] as Product[];
    return allForShelves.filter((p) => p.category_id === cat.id || p.subcategory_id === cat.id).slice(0, 10);
  };
  const watches = byCategoryName('watch');
  const shoes = byCategoryName('shoe');
  const sandals = [...byCategoryName('sandal'), ...byCategoryName('slipper')].filter((p, i, arr) => arr.findIndex(x => x.id === p.id) === i).slice(0, 10);
  const heroBanner = banners.find((b) => b.is_active) ?? null;

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* Compact category strip (product-first) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-white sm:text-lg">Shop by Category</h2>
          <Link href="/categories" className="text-xs font-medium text-ibz-gold hover:underline sm:text-sm">All categories</Link>
        </div>
        <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:thin]">
          <Link href="/products" className="flex min-w-[84px] flex-col items-center rounded-xl border border-ibz-gold/40 bg-ibz-gold/10 px-3 py-3 text-center hover:border-ibz-gold">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-ibz-gold text-sm font-bold text-black">All</div>
            <span className="mt-2 text-[11px] font-medium text-white">All Products</span>
          </Link>
          {rootCategories.map((cat) => (
            <Link key={cat.id} href={`/products?category=${encodeURIComponent(cat.id)}`} className="flex min-w-[84px] flex-col items-center rounded-xl border border-ibz-border bg-ibz-card px-3 py-3 text-center hover:border-ibz-gold/70">
              {cat.image_url ? (
                <img src={cat.image_url} alt={cat.name} loading="lazy" className="h-12 w-12 rounded-full object-cover bg-ibz-secondary" />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-ibz-secondary text-xs font-bold text-ibz-gold">{cat.name.slice(0, 2).toUpperCase()}</div>
              )}
              <span className="mt-2 line-clamp-1 text-[11px] font-medium text-ibz-muted">{cat.name}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Products first */}
      <Section title="Featured Products" href="/products?featured=1" items={firstProducts} />

      {heroBanner && (
        <section className="overflow-hidden rounded-2xl border border-ibz-border bg-ibz-card">
          <Link href={heroBanner.target_url || '/products'} className="grid items-center gap-4 md:grid-cols-[1.2fr_1fr]">
            <div className="p-5 sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-ibz-gold">Special Offer</p>
              <h2 className="mt-2 text-xl font-bold text-white sm:text-2xl">{heroBanner.title}</h2>
              {heroBanner.subtitle && <p className="mt-2 text-sm text-ibz-muted">{heroBanner.subtitle}</p>}
              <span className="mt-4 inline-flex items-center gap-2 rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black">
                {heroBanner.cta_label || 'Shop Now'} <ArrowRight className="h-4 w-4" />
              </span>
            </div>
            <img src={heroBanner.image_url} alt={heroBanner.title} loading="lazy" className="h-44 w-full object-cover md:h-56" />
          </Link>
        </section>
      )}

      <Section title="Trending Products" href="/products?sort=popular" items={trending} />
      <Section title="New Arrivals" href="/products?new=1" items={newArrivals} />
      <Section title="Best Sellers" href="/products?bestsellers=1" items={bestSellers} />
      <Section title="Products Under ₹499" href="/products?maxPrice=499" items={under499} />
      <Section title="Products Under ₹999" href="/products?maxPrice=999" items={under999} />
      <Section title="Watches Collection" href="/products?q=watch" items={watches} />
      <Section title="Shoes Collection" href="/products?q=shoe" items={shoes} />
      <Section title="Sandals & Slippers" href="/products?q=sandal" items={sandals} />
      <Section title="Special Offers" href="/products?offers=1" items={specialOffers} />

      <RecentlyViewedShelf />

      <section className="rounded-xl border border-ibz-border bg-ibz-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">Need help with an order?</h2>
            <p className="mt-1 text-sm text-ibz-muted">{store?.support_info || 'Contact our support team for order, payment, or delivery assistance.'}</p>
          </div>
          <Link href="/support" className="inline-flex w-fit items-center rounded-lg border border-ibz-gold/50 px-4 py-2 text-sm font-medium text-ibz-gold hover:bg-ibz-gold hover:text-black">
            Contact Support
          </Link>
        </div>
      </section>
    </div>
  );
}
