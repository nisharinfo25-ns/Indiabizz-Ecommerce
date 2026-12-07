import { notFound } from 'next/navigation';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { ProductDetailView } from '@customer/components/ProductDetailView';
import { getServerSupabaseClient, isServerSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  if (!isServerSupabaseConfigured()) notFound();
  const { slug } = await params;
  const supabase = await getServerSupabaseClient();
  const client = new IndiabizzApiClient(supabase);
  const product = await client.getProductBySlug(slug);
  if (!product) notFound();

  const related = await client.listProducts({ categoryId: product.category_id, pageSize: 5 });
  const relatedFiltered = related.items.filter((p) => p.id !== product.id).slice(0, 4);

  return <ProductDetailView product={product} relatedProducts={relatedFiltered} />;
}
