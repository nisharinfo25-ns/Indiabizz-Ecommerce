'use client';

import { useEffect, useState, useCallback, Suspense } from 'react';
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
  const [loading, setLoading] = useState(true);

  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const categoryId = searchParams.get('category') || '';
  const subcategoryId = searchParams.get('subcategory') || '';
  const brand = searchParams.get('brand') || '';
  const search = searchParams.get('q') || '';
  const inStockOnly = searchParams.get('inStock') === '1';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const sort = (searchParams.get('sort') as 'newest' | 'price_asc' | 'price_desc' | 'name_asc') || 'newest';
  const featuredOnly = searchParams.get('featured') === '1';
  const newArrivalsOnly = searchParams.get('new') === '1';
  const bestSellersOnly = searchParams.get('bestsellers') === '1';
  const specialOffersOnly = searchParams.get('offers') === '1';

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

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    let active = true;

    async function load() {
      setLoading(true);
      try {
        let minP: number | undefined;
        let maxP: number | undefined;
        try {
          if (minPrice) minP = rupeesToPaise(minPrice);
          if (maxPrice) maxP = rupeesToPaise(maxPrice);
        } catch {
          // ignore malformed filter text
        }
        const [cats, res] = await Promise.all([
          client.listCategories(false),
          client.listProducts({
            page,
            pageSize,
            categoryId: categoryId || undefined,
            subcategoryId: subcategoryId || undefined,
            brand: brand || undefined,
            search: search || undefined,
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
        if (!active) return;
        setCategories(cats);
        setProducts(res.items);
        setTotal(res.total);
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [
    page,
    categoryId,
    subcategoryId,
    brand,
    search,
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
          <p className="text-sm text-ibz-muted">{total} products found</p>
        </div>

        <select
          value={sort}
          onChange={(e) => updateParam('sort', e.target.value)}
          aria-label="Sort products"
          className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none"
        >
          <option value="newest">Newest First</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="name_asc">Name: A to Z</option>
        </select>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-ibz-border bg-ibz-card p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input
          type="text"
          defaultValue={search}
          placeholder="Search keyword..."
          onKeyDown={(e) => {
            if (e.key === 'Enter') updateParam('q', (e.target as HTMLInputElement).value);
          }}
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

        <label className="flex items-center gap-2 text-sm text-white">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => updateParam('inStock', e.target.checked ? '1' : '')}
            className="h-4 w-4 accent-ibz-gold"
          />
          In Stock Only
        </label>
      </div>

      {/* Loading Skeletons */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-xl border border-ibz-border bg-ibz-card" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-12 text-center">
          <p className="text-base font-semibold text-white">No matching products found</p>
          <p className="mt-1 text-sm text-ibz-muted">Try adjusting your category, price, or search filters.</p>
          <button
            type="button"
            onClick={() => router.push('/products')}
            className="mt-4 rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black"
          >
            Clear All Filters
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => updateParam('page', String(page - 1))}
                className="rounded-lg border border-ibz-border bg-ibz-card px-4 py-2 text-sm text-white disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-sm text-ibz-muted">
                Page {page} of {totalPages}
              </span>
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
        </>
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
