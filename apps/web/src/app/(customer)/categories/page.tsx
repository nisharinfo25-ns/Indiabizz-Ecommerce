import Link from 'next/link';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '@/lib/supabase/server';
import type { Category } from '@indiabizz/shared-types';

export const dynamic = 'force-dynamic';

export default async function CategoriesPage() {
  let categories: Category[] = [];
  if (isServerSupabaseConfigured()) {
    try {
      const supabase = await getServerSupabaseClient();
      categories = await new IndiabizzApiClient(supabase).listCategories(false);
    } catch {
      categories = [];
    }
  }

  const roots = categories.filter((c) => !c.parent_id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">All Categories</h1>
        <p className="mt-1 text-sm text-ibz-muted">Browse our full multi-category product catalog.</p>
      </div>

      {roots.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-10 text-center text-sm text-ibz-muted">
          No categories available yet.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {roots.map((cat) => {
            const subs = categories.filter((c) => c.parent_id === cat.id);
            return (
              <div key={cat.id} className="rounded-xl border border-ibz-border bg-ibz-card p-5">
                <Link href={`/products?category=${cat.id}`} className="flex items-center gap-4 group">
                  {cat.image_url ? (
                    <img src={cat.image_url} alt={cat.name} className="h-14 w-14 rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-ibz-secondary text-lg font-bold text-ibz-gold">
                      {cat.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h2 className="text-lg font-bold text-white group-hover:text-ibz-gold">{cat.name}</h2>
                    {cat.description && <p className="text-xs text-ibz-muted line-clamp-2">{cat.description}</p>}
                  </div>
                </Link>

                {subs.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-ibz-border pt-3">
                    {subs.map((sub) => (
                      <Link
                        key={sub.id}
                        href={`/products?category=${cat.id}&subcategory=${sub.id}`}
                        className="rounded-md border border-ibz-border bg-ibz-secondary px-2.5 py-1 text-xs text-ibz-muted hover:border-ibz-gold hover:text-ibz-gold"
                      >
                        {sub.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
