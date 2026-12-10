'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatINR } from '@indiabizz/business-logic';
import { getRecentlyViewed, type RecentProductSnap } from '@customer/lib/guest-cart';

export function RecentlyViewedShelf() {
  const [items, setItems] = useState<RecentProductSnap[]>([]);

  useEffect(() => {
    setItems(getRecentlyViewed());
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-bold text-white">Recently Viewed Products</h2>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {items.slice(0, 4).map((p) => (
          <Link
            key={p.id}
            href={`/products/${p.slug}`}
            className="rounded-xl border border-ibz-border bg-ibz-card p-3 hover:border-ibz-gold"
          >
            {p.imageUrl && (
              <img src={p.imageUrl} alt={p.name} className="mb-2 aspect-square w-full rounded-lg object-cover" />
            )}
            <p className="text-[11px] font-semibold uppercase text-ibz-gold">{p.brand}</p>
            <p className="line-clamp-1 text-sm font-semibold text-white">{p.name}</p>
            <p className="mt-1 text-sm font-bold text-white">{formatINR(p.pricePaise)}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
