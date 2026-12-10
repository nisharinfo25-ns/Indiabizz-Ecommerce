'use client';

import { useEffect, useRef, useState, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { rupeesToPaise } from '@indiabizz/business-logic';
import type { Category, Product } from '@indiabizz/shared-types';
import { ProductCard } from '@customer/components/ProductCard';
import { getBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/browser';

function ProductCatalogInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  // Keep previous valid results visible while searching; only show empty state AFTER latest request settles!
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const latestReqId = useRef(0);

  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const categoryId = searchParams.get('category') || '';
  const subcategoryId = searchParams.get('subcategory') || '';
  const brand = searchParams.get('brand') || '';
  const urlSearch = searchParams.get('q') || '';
  const colour = searchParams.get('colour') || '';
  const size = searchParams.get('size') || '';
  const discountOnly = searchParams.get('discount') === '1';
  const inStockOnly = searchParams.get('inStock') === '1';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const sort =
    (searchParams.get('sort') as 'newest' | 'price_asc' | 'price_desc' | 'name_asc' | 'popular' | 'bestsellers') ||
    'newest';
  const featuredOnly = searchParams.get('featured') === '1';
  const newArrivalsOnly = searchParams.get('new') === '1';
  const bestSellersOnly = searchParams.get('bestsellers') === '1';
  const specialOffersOnly = searchParams.get('offers') === '1';

  const [searchInput, setSearchInput] = useState(urlSearch);
  const pageSize = 20;

  const updateParam = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(searchParams.toString());
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== 'page') next.set('page', '1');
      router.push(`/products?${next.toString()}`);
    },
    [router, searchParams]
  );

  // Debounced search sync
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== urlSearch) {
        updateParam('q', searchInput.trim());
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [searchInput, urlSearch, updateParam]);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setIsFetching(false);
      setHasLoadedOnce(true);
      return;
    }

    const reqId = ++latestReqId.current;
    const supabase = getBrowserSupabaseClient();
    const client = new IndiabizzApiClient(supabase);

    async function load() {
      setIsFetching(true);
      try {
        let minP: number | undefined;
        let maxP: number | undefined;
        try {
          if (minPrice) minP = rupeesToPaise(minPrice);
          if (maxPrice) maxP = rupeesToPaise(maxPrice);
        } catch {
          // ignore malformed number
        }

        // Also match SKU if search query looks like an SKU
        let skuMatchedProductIds: string[] = [];
        if (urlSearch.trim()) {
          const { data: skuRows } = await supabase
            .from('product_variants')
            .select('product_id')
            .ilike('sku', `%${urlSearch.trim()}%`)
            .limit(20);
          skuMatchedProductIds = (skuRows ?? []).map((r) => r.product_id);
        }

        const [cats, res] = await Promise.all([
          client.listCategories(false),
          client.listProducts({
            page,
            pageSize,
            categoryId: categoryId || undefined,
            subcategoryId: subcategoryId || undefined,
            brand: brand || undefined,
            colour: colour || undefined,
            size: size || undefined,
            discountOnly,
            search: urlSearch || undefined,
            inStockOnly,
            minPricePaise: minP,
            maxPricePaise: maxP,
            sort,
            featuredOnly,
            newArrivalsOnly,
            bestSellersOnly,
            specialOffersOnly,
          }),
        ]);

        // Discard stale responses so older searches never overwrite newer ones
        if (reqId !== latestReqId.current) return;

        let combined = res.items;
        if (skuMatchedProductIds.length > 0 && combined.length < pageSize) {
          const existingIds = new Set(combined.map((p) => p.id));
          const missingIds = skuMatchedProductIds.filter((id) => !existingIds.has(id));
          if (missingIds.length > 0) {
            const { data: skuProds } = await supabase
              .from('products')
              .select('*, category:categories!products_category_id_fkey(*), variants:product_variants(*, inventory(*)), images:product_images(*)')
              .in('id', missingIds)
              .eq('is_active', true)
              .eq('is_archived', false);
            if (reqId !== latestReqId.current) return;
            combined = [...combined, ...((skuProds ?? []) as Product[])];
          }
        }

        setCategories(cats);
        setProducts(combined);
        setTotal(Math.max(res.total, combined.length));
        setHasLoadedOnce(true);
        setIsFetching(false);
      } catch {
        if (reqId === latestReqId.current) {
          setIsFetching(false);
          setHasLoadedOnce(true);
        }
      }
    }

    void load();
  }, [
    page,
    categoryId,
    subcategoryId,
    brand,
    colour,
    size,
    discountOnly,
    urlSearch,
    inStockOnly,
    minPrice,
    maxPrice,
    sort,
    featuredOnly,
    newArrivalsOnly,
    bestSellersOnly,
    specialOffersOnly,
  ]);

  const rootCategories = categories.filter((c) => !c.parent_id);
  const subCategories = categories.filter((c) => c.parent_id === categoryId);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Products</h1>
          <p className="text-sm text-ibz-muted">
            {isFetching ? 'Updating results...' : `${total} products found`}
          </p>
        </div>

        <select
          value={sort}
          onChange={(e) => updateParam('sort', e.target.value)}
          aria-label="Sort products"
          className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
        >
          <option value="newest">Newest First</option>
          <option value="popular">Popular Products</option>
          <option value="bestsellers">Best Sellers</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="name_asc">Name: A to Z</option>
        </select>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-ibz-border bg-ibz-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <input
          type="text"
          value={searchInput}
          placeholder="Search Name, SKU, Brand, Description..."
          onChange={(e) => setSearchInput(e.target.value)}
          className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none"
        />

        <select
          value={categoryId}
          onChange={(e) => {
            const next = new URLSearchParams(searchParams.toString());
            if (e.target.value) next.set('category', e.target.value);
            else next.delete('category');
            next.delete('subcategory');
            next.set('page', '1');
            router.push(`/products?${next.toString()}`);
          }}
          aria-label="Filter by category"
          className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
        >
          <option value="">All Categories</option>
          {rootCategories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>

        <select
          value={subcategoryId}
          onChange={(e) => updateParam('subcategory', e.target.value)}
          disabled={!categoryId || subCategories.length === 0}
          aria-label="Filter by subcategory"
          className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white disabled:opacity-50 focus:border-ibz-gold focus:outline-none"
        >
          <option value="">All Subcategories</option>
          {subCategories.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>

        <input
          type="text"
          defaultValue={brand}
          placeholder="Brand..."
          onBlur={(e) => updateParam('brand', e.target.value)}
          className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none"
        />

        <input
          type="text"
          defaultValue={colour}
          placeholder="Colour..."
          onBlur={(e) => updateParam('colour', e.target.value)}
          className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none"
        />

        <input
          type="text"
          defaultValue={size}
          placeholder="Size..."
          onBlur={(e) => updateParam('size', e.target.value)}
          className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none"
        />

        <div className="flex gap-2">
          <input
            type="number"
            defaultValue={minPrice}
            placeholder="Min Rs"
            onBlur={(e) => updateParam('minPrice', e.target.value)}
            className="w-1/2 rounded-lg border border-ibz-border bg-ibz-secondary px-2 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none"
          />
          <input
            type="number"
            defaultValue={maxPrice}
            placeholder="Max Rs"
            onBlur={(e) => updateParam('maxPrice', e.target.value)}
            className="w-1/2 rounded-lg border border-ibz-border bg-ibz-secondary px-2 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-4 text-xs text-white">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={inStockOnly} onChange={(e) => updateParam('inStock', e.target.checked ? '1' : '')} className="accent-ibz-gold" />
            In Stock
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={discountOnly} onChange={(e) => updateParam('discount', e.target.checked ? '1' : '')} className="accent-ibz-gold" />
            On Discount
          </label>
        </div>
      </div>

      {/* Initial Skeleton ONLY before first successful load; never overwrite existing results with skeleton or false empty state */}
      {!hasLoadedOnce && isFetching ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-xl border border-ibz-border bg-ibz-card" />
          ))}
        </div>
      ) : hasLoadedOnce && !isFetching && products.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-12 text-center">
          <p className="text-base font-semibold text-white">No Records Found</p>
          <p className="mt-1 text-sm text-ibz-muted">No matching products matched your active filters.</p>
          <button
            type="button"
            onClick={() => {
              setSearchInput('');
              router.push('/products');
            }}
            className="mt-4 rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black"
          >
            Clear All Filters
          </button>
        </div>
      ) : (
        <div className={isFetching ? 'opacity-75 transition-opacity' : ''}>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-6">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => updateParam('page', String(page - 1))}
                className="rounded-lg border border-ibz-border bg-ibz-card px-4 py-2 text-sm text-white disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-sm text-ibz-muted">Page {page} of {totalPages}</span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => updateParam('page', String(page + 1))}
                className="rounded-lg border border-ibz-border bg-ibz-card px-4 py-2 text-sm text-white disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-ibz-muted">Loading catalog...</div>}>
      <ProductCatalogInner />
    </Suspense>
  );
}
