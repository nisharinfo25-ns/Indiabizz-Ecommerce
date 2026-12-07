-- ============================================================================
-- INDIABIZZ E-COMMERCE ECOSYSTEM - 0004: Storage Buckets & Policies
-- Public marketing assets vs Private customer/seller proof & document buckets
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('product-images', 'product-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('category-images', 'category-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('banners', 'banners', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('brand-assets', 'brand-assets', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('payment-proofs', 'payment-proofs', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('delivery-proofs', 'delivery-proofs', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('courier-receipts', 'courier-receipts', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('private-invoices', 'private-invoices', false, 10485760, ARRAY['application/pdf']),
  ('private-reports', 'private-reports', false, 15728640, ARRAY['application/pdf', 'text/csv'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public buckets: anyone can read; only active seller_admin can upload/update/delete
CREATE POLICY "public_marketing_read" ON storage.objects
  FOR SELECT USING (bucket_id IN ('product-images', 'category-images', 'banners', 'brand-assets'));

CREATE POLICY "public_marketing_seller_write" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id IN ('product-images', 'category-images', 'banners', 'brand-assets')
    AND public.is_active_seller()
  );

CREATE POLICY "public_marketing_seller_update" ON storage.objects
  FOR UPDATE USING (
    bucket_id IN ('product-images', 'category-images', 'banners', 'brand-assets')
    AND public.is_active_seller()
  );

CREATE POLICY "public_marketing_seller_delete" ON storage.objects
  FOR DELETE USING (
    bucket_id IN ('product-images', 'category-images', 'banners', 'brand-assets')
    AND public.is_active_seller()
  );

-- Private proof buckets: customer uploads into folder "<auth.uid()>/..." and reads only own files;
-- active seller_admin can read all private files and write courier-receipts / invoices / reports.
CREATE POLICY "private_customer_proof_upload" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id IN ('payment-proofs', 'delivery-proofs')
    AND auth.uid() IS NOT NULL
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "private_customer_proof_read" ON storage.objects
  FOR SELECT USING (
    bucket_id IN ('payment-proofs', 'delivery-proofs')
    AND (
      public.is_active_seller()
      OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::text)
    )
  );

CREATE POLICY "private_seller_docs_all" ON storage.objects
  FOR ALL USING (
    bucket_id IN ('courier-receipts', 'private-invoices', 'private-reports')
    AND public.is_active_seller()
  )
  WITH CHECK (
    bucket_id IN ('courier-receipts', 'private-invoices', 'private-reports')
    AND public.is_active_seller()
  );
