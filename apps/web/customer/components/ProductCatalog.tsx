'use client';

import { useEffect, useMemo, useRef, useState, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { rupeesToPaise } from '@indiabizz/business-logic';
import type { Category, Product } from '@indiabizz/shared-types';
import { ProductCard } from '@customer/components/ProductCard';
import { getBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/browser';
import { SlidersHorizontal, X } from 'lucide-react';

function CatalogInner({ title = 'All Products', showHeading = true }: { title?: string; showHeading?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const latestReqId = useRef(0);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const categoryId = searchParams.get('category') || '';
  const brand = searchParams.get('brand') || '';
  const urlSearch = searchParams.get('q') || '';
  const colour = searchParams.get('colour') || '';
  const size = searchParams.get('size') || '';
  const inStockOnly = searchParams.get('inStock') === '1';
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const sort = (searchParams.get('sort') as any) || 'newest';

  const [draftCategory, setDraftCategory] = useState(categoryId);
  const [draftBrand, setDraftBrand] = useState(brand);
  const [draftColour, setDraftColour] = useState(colour);
  const [draftSize, setDraftSize] = useState(size);
  const [draftInStock, setDraftInStock] = useState(inStockOnly);
  const [draftMin, setDraftMin] = useState(minPrice);
  const [draftMax, setDraftMax] = useState(maxPrice);
  const [searchInput, setSearchInput] = useState(urlSearch);
  const pageSize = 20;

  useEffect(() => { setDraftCategory(categoryId); setDraftBrand(brand); setDraftColour(colour); setDraftSize(size); setDraftInStock(inStockOnly); setDraftMin(minPrice); setDraftMax(maxPrice); }, [categoryId, brand, colour, size, inStockOnly, minPrice, maxPrice]);
  useEffect(() => { setSearchInput(urlSearch); }, [urlSearch]);

  const updateParams = useCallback((updates: Record<string, string>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) { if (v) next.set(k, v); else next.delete(k); }
    router.push(`?${next.toString()}`, { scroll: false });
  }, [router, searchParams]);

  useEffect(() => {
    const t = setTimeout(() => { if (searchInput !== urlSearch) updateParams({ q: searchInput.trim() }); }, 320);
    return () => clearTimeout(t);
  }, [searchInput, urlSearch, updateParams]);

  const filterKey = JSON.stringify({ categoryId, brand, colour, size, inStockOnly, urlSearch, minPrice, maxPrice, sort });

  async function fetchPage(targetPage: number, append: boolean) {
    if (!isSupabaseConfigured()) { setIsFetching(false); setHasLoadedOnce(true); return; }
    const reqId = ++latestReqId.current;
    if (append) setLoadingMore(true); else setIsFetching(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const client = new IndiabizzApiClient(supabase);
      let minP: number | undefined; let maxP: number | undefined;
      try { if (minPrice) minP = rupeesToPaise(minPrice); if (maxPrice) maxP = rupeesToPaise(maxPrice); } catch {}
      let skuIds: string[] = [];
      if (urlSearch.trim() && targetPage === 1) {
        const { data: skuRows } = await supabase.from('product_variants').select('product_id').ilike('sku', `%${urlSearch.trim()}%`).limit(20);
        skuIds = (skuRows ?? []).map((r: any) => r.product_id);
      }
      const [cats, res] = await Promise.all([
        categories.length ? Promise.resolve(categories) : client.listCategories(false),
        client.listProducts({
          page: targetPage, pageSize,
          categoryId: categoryId || undefined,
          brand: brand || undefined,
          colour: colour || undefined,
          size: size || undefined,
          inStockOnly,
          search: urlSearch || undefined,
          minPricePaise: minP, maxPricePaise: maxP,
          sort: (['newest','price_asc','price_desc','discount_desc','name_asc','popular','bestsellers'].includes(sort) ? sort : 'newest') as any,
        }),
      ]);
      if (reqId !== latestReqId.current) return;
      let combined = res.items;
      if (skuIds.length > 0 && combined.length < pageSize && targetPage === 1) {
        const existing = new Set(combined.map((p) => p.id));
        const missing = skuIds.filter((id) => !existing.has(id));
        if (missing.length > 0) {
          const { data: skuProds } = await supabase.from('products')
            .select('*, category:categories!products_category_id_fkey(*), variants:product_variants(*, inventory(*)), images:product_images(*)')
            .in('id', missing).eq('is_active', true).eq('is_archived', false);
          if (reqId !== latestReqId.current) return;
          combined = [...combined, ...((skuProds ?? []) as Product[])];
        }
      }
      if (!categories.length) setCategories(cats as Category[]);
      setProducts((prev) => {
        const base = append ? prev : [];
        const seen = new Set(base.map((p) => p.id));
        const next = [...base];
        for (const item of combined) { if (!seen.has(item.id)) { seen.add(item.id); next.push(item); } }
        return next;
      });
      setTotal(Math.max(res.total, combined.length));
      setHasMore(targetPage * pageSize < res.total);
      setPage(targetPage);
      setHasLoadedOnce(true);
    } catch {
      if (reqId === latestReqId.current) { setHasLoadedOnce(true); }
    } finally {
      if (reqId === latestReqId.current) { setIsFetching(false); setLoadingMore(false); }
    }
  }

  useEffect(() => { setPage(1); setProducts([]); setHasMore(false); void fetchPage(1, false); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [filterKey]);

  useEffect(() => {
    if (!sentinelRef.current) return;
    const el = sentinelRef.current;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && hasMore && !isFetching && !loadingMore) {
        void fetchPage(page + 1, true);
      }
    }, { rootMargin: '400px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, isFetching, loadingMore, page, filterKey]);

  const rootCategories = useMemo(() => categories.filter((c) => !c.parent_id && c.is_active), [categories]);
  function applyFilters() {
    const minN = draftMin.trim(); const maxN = draftMax.trim();
    if (minN && Number(minN) < 0) return;
    if (maxN && Number(maxN) < 0) return;
    if (minN && maxN && Number(minN) > Number(maxN)) return;
    updateParams({ category: draftCategory, brand: draftBrand.trim(), colour: draftColour.trim(), size: draftSize.trim(), inStock: draftInStock ? '1' : '', minPrice: minN, maxPrice: maxN, sort });
    setFiltersOpen(false);
  }
  function clearAll() {
    setDraftCategory(''); setDraftBrand(''); setDraftColour(''); setDraftSize(''); setDraftInStock(false); setDraftMin(''); setDraftMax(''); setSearchInput('');
    router.push('?', { scroll: false });
    setFiltersOpen(false);
  }
  const activeFilterCount = [categoryId, brand, colour, size, inStockOnly ? '1' : '', minPrice, maxPrice].filter(Boolean).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {showHeading && <h1 className="text-2xl font-bold text-white sm:text-3xl">{title}</h1>}
          <p className="mt-1 text-sm text-ibz-muted">{isFetching && !hasLoadedOnce ? 'Loading products...' : `${total} products found`}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setFiltersOpen((v) => !v)} className="inline-flex items-center gap-2 rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-sm text-white hover:border-ibz-gold">
            <SlidersHorizontal className="h-4 w-4 text-ibz-gold" /> Filters {activeFilterCount > 0 && <span className="rounded-full bg-ibz-gold px-1.5 py-0.5 text-[10px] font-bold text-black">{activeFilterCount}</span>}
          </button>
          <select value={sort} onChange={(e) => updateParams({ sort: e.target.value })} aria-label="Sort products" className="rounded-lg border border-ibz-border bg-ibz-card px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none">
            <option value="newest">Newest First</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="discount_desc">Discount: High to Low</option>
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-ibz-border bg-ibz-card p-3">
        <input type="text" value={searchInput} placeholder="Search products by name, SKU, brand..." onChange={(e) => setSearchInput(e.target.value)}
          className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2.5 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none" />
      </div>

      {rootCategories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
          <button type="button" onClick={() => updateParams({ category: '' })} className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium ${!categoryId ? 'border-ibz-gold bg-ibz-gold/10 text-ibz-gold' : 'border-ibz-border bg-ibz-card text-ibz-muted hover:border-ibz-gold/60'}`}>All</button>
          {rootCategories.map((c) => (
            <button key={c.id} type="button" onClick={() => updateParams({ category: c.id })} className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium ${categoryId === c.id ? 'border-ibz-gold bg-ibz-gold/10 text-ibz-gold' : 'border-ibz-border bg-ibz-card text-ibz-muted hover:border-ibz-gold/60'}`}>{c.name}</button>
          ))}
        </div>
      )}

      {filtersOpen && (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Filters</h2>
            <button type="button" onClick={() => setFiltersOpen(false)} className="rounded-md p-1 text-ibz-muted hover:text-white"><X className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block"><span className="mb-1 block text-xs text-ibz-muted">Category</span>
              <select value={draftCategory} onChange={(e) => setDraftCategory(e.target.value)} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white focus:border-ibz-gold focus:outline-none">
                <option value="">All Categories</option>
                {rootCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="block"><span className="mb-1 block text-xs text-ibz-muted">Brand</span><input value={draftBrand} onChange={(e) => setDraftBrand(e.target.value)} placeholder="Any brand" className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none" /></label>
            <label className="block"><span className="mb-1 block text-xs text-ibz-muted">Colour</span><input value={draftColour} onChange={(e) => setDraftColour(e.target.value)} placeholder="Any colour" className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none" /></label>
            <label className="block"><span className="mb-1 block text-xs text-ibz-muted">Size</span><input value={draftSize} onChange={(e) => setDraftSize(e.target.value)} placeholder="Any size" className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none" /></label>
            <label className="block"><span className="mb-1 block text-xs text-ibz-muted">Minimum Price (₹)</span><input type="number" min="0" value={draftMin} onChange={(e) => setDraftMin(e.target.value)} placeholder="Min" className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none" /></label>
            <label className="block"><span className="mb-1 block text-xs text-ibz-muted">Maximum Price (₹)</span><input type="number" min="0" value={draftMax} onChange={(e) => setDraftMax(e.target.value)} placeholder="Max" className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-sm text-white placeholder:text-ibz-muted focus:border-ibz-gold focus:outline-none" /></label>
            <label className="block sm:col-span-2"><span className="mb-1 block text-xs text-ibz-muted">Price range slider (max ₹{draftMax || '10000'})</span>
              <input type="range" min="0" max="10000" step="100" value={Math.min(10000, Number(draftMax || 10000))} onChange={(e) => setDraftMax(e.target.value)} className="w-full accent-[#D4AF37]" />
              <div className="mt-1 flex justify-between text-[11px] text-ibz-muted"><span>₹0</span><span>₹10000</span></div>
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-ibz-muted"><input type="checkbox" checked={draftInStock} onChange={(e) => setDraftInStock(e.target.checked)} className="accent-[#D4AF37]" /> In stock only</label>
          </div>
          {draftMin && draftMax && Number(draftMin) > Number(draftMax) && <p className="mt-2 text-xs text-red-300">Minimum price cannot be greater than maximum price.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={applyFilters} className="rounded-lg bg-ibz-gold px-4 py-2 text-sm font-semibold text-black hover:bg-ibz-gold-light">Apply Filters</button>
            <button type="button" onClick={clearAll} className="rounded-lg border border-ibz-border px-4 py-2 text-sm text-white hover:border-ibz-gold">Clear All</button>
          </div>
        </div>
      )}

      {activeFilterCount > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {minPrice && <span className="rounded-full border border-ibz-gold/40 bg-ibz-gold/10 px-2 py-1 text-ibz-gold">Min ₹{minPrice}</span>}
          {maxPrice && <span className="rounded-full border border-ibz-gold/40 bg-ibz-gold/10 px-2 py-1 text-ibz-gold">Max ₹{maxPrice}</span>}
          {categoryId && <span className="rounded-full border border-ibz-border px-2 py-1 text-ibz-muted">Category</span>}
          {brand && <span className="rounded-full border border-ibz-border px-2 py-1 text-ibz-muted">Brand: {brand}</span>}
          {colour && <span className="rounded-full border border-ibz-border px-2 py-1 text-ibz-muted">Colour: {colour}</span>}
          {size && <span className="rounded-full border border-ibz-border px-2 py-1 text-ibz-muted">Size: {size}</span>}
          {inStockOnly && <span className="rounded-full border border-ibz-border px-2 py-1 text-ibz-muted">In stock</span>}
        </div>
      )}

      {isFetching && !hasLoadedOnce ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => <div key={i} className="aspect-[4/5] animate-pulse rounded-xl bg-ibz-card" />)}
        </div>
      ) : products.length === 0 && hasLoadedOnce ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center">
          <p className="text-ibz-muted">No products found. Try adjusting filters.</p>
          <button type="button" onClick={clearAll} className="mt-3 text-sm text-ibz-gold hover:underline">Clear filters</button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {products.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
          <div ref={sentinelRef} className="h-1" />
          {hasMore && (
            <div className="flex justify-center pt-2">
              <button type="button" onClick={() => void fetchPage(page + 1, true)} disabled={loadingMore} className="rounded-lg border border-ibz-border px-5 py-2.5 text-sm text-white hover:border-ibz-gold disabled:opacity-50">
                {loadingMore ? 'Loading...' : 'Load more products'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function ProductCatalog(props: { title?: string; showHeading?: boolean }) {
  return (
    <Suspense fallback={<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{Array.from({ length: 10 }).map((_, i) => <div key={i} className="aspect-[4/5] animate-pulse rounded-xl bg-ibz-card" />)}</div>}>
      <CatalogInner {...props} />
    </Suspense>
  );
}
