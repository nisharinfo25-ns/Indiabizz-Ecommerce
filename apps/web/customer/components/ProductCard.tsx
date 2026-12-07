'use client';

import Link from 'next/link';
import { calculateDiscountPercent, formatINR } from '@indiabizz/business-logic';
import type { Product } from '@indiabizz/shared-types';
import { Package } from 'lucide-react';

export function ProductCard({ product }: { product: Product }) {
  const activeVariants = (product.variants ?? []).filter((v) => v.is_active && !v.is_archived);
  const primaryVariant = activeVariants[0];
  const totalAvailable = activeVariants.reduce(
    (sum, v) => sum + (v.inventory?.available_stock ?? 0),
    0
  );
  const primaryImage =
    (product.images ?? []).slice().sort((a, b) => a.sort_order - b.sort_order)[0]?.public_url ?? null;

  const discount = primaryVariant
    ? calculateDiscountPercent(primaryVariant.mrp_paise, primaryVariant.selling_price_paise)
    : 0;

  return (
    <Link
      href={`/products/${product.slug}`}
      className="group flex flex-col overflow-hidden rounded-xl border border-ibz-border bg-ibz-card transition-colors hover:border-ibz-gold/70"
    >
      <div className="relative aspect-square w-full overflow-hidden bg-ibz-secondary">
        {primaryImage ? (
          <img
            src={primaryImage}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-ibz-muted">
            <Package className="h-10 w-10" />
          </div>
        )}
        {discount > 0 && (
          <span className="absolute left-2.5 top-2.5 rounded bg-ibz-gold px-2 py-0.5 text-xs font-bold text-black">
            {discount}% OFF
          </span>
        )}
        {totalAvailable <= 0 && (
          <span className="absolute right-2.5 top-2.5 rounded bg-ibz-error/90 px-2 py-0.5 text-xs font-semibold text-white">
            Out of Stock
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-3.5">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wider text-ibz-gold">{product.brand}</p>
          <h3 className="mt-1 line-clamp-2 text-sm font-semibold text-white group-hover:text-ibz-gold-light">
            {product.name}
          </h3>
        </div>

        <div className="mt-3 flex items-baseline gap-2">
          {primaryVariant ? (
            <>
              <span className="text-base font-bold text-white">
                {formatINR(primaryVariant.selling_price_paise)}
              </span>
              {primaryVariant.mrp_paise > primaryVariant.selling_price_paise && (
                <span className="text-xs text-ibz-muted line-through">
                  {formatINR(primaryVariant.mrp_paise)}
                </span>
              )}
            </>
          ) : (
            <span className="text-xs text-ibz-muted">Unavailable</span>
          )}
        </div>
      </div>
    </Link>
  );
}
