'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, rupeesToPaise, slugify } from '@indiabizz/business-logic';
import type { Category, Product } from '@indiabizz/shared-types';
import { Upload } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Create Product Form
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategoryId, setSubcategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [gstPercent, setGstPercent] = useState('18');
  const [hsnCode, setHsnCode] = useState('');
  const [warranty, setWarranty] = useState('');
  const [sku, setSku] = useState('');
  const [colour, setColour] = useState('');
  const [size, setSize] = useState('');
  const [mrpRupees, setMrpRupees] = useState('');
  const [sellingRupees, setSellingRupees] = useState('');
  const [stock, setStock] = useState('10');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isNewArrival, setIsNewArrival] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [uploadedImages, setUploadedImages] = useState<Array<{ storagePath: string; publicUrl: string }>>([]);
  const [csvText, setCsvText] = useState('');

  async function load() {
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    const [cats, prods] = await Promise.all([
      client.listCategories(true),
      client.listProducts({ page: 1, pageSize: 50, includeInactive: true }),
    ]);
    setCategories(cats);
    if (!categoryId && cats[0]) setCategoryId(cats[0].id);
    setProducts(prods.items);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function uploadProductImage(file: File) {
    const fd = new FormData();
    fd.append('bucket', 'product-images');
    fd.append('file', file);
    const res = await fetch('/api/uploads/public', { method: 'POST', body: fd });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'Image upload failed');
    setUploadedImages((prev) => [...prev, { storagePath: json.path, publicUrl: json.publicUrl }]);
  }

  async function createProduct(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const mrpPaise = rupeesToPaise(mrpRupees);
      const sellingPaise = rupeesToPaise(sellingRupees);
      const res = await fetch('/api/seller/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category_id: categoryId,
          subcategory_id: subcategoryId || null,
          name,
          slug: `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`,
          brand,
          description,
          gst_rate_bps: Math.round(Number(gstPercent || 0) * 100),
          hsn_code: hsnCode,
          warranty_details: warranty,
          is_featured: isFeatured,
          is_new_arrival: isNewArrival,
          is_active: true,
          images: uploadedImages,
          variants: [
            {
              sku: sku.trim(),
              colour: colour || null,
              size: size || null,
              attributes: {},
              mrp_paise: mrpPaise,
              selling_price_paise: sellingPaise,
              physical_stock: Number(stock || 0),
              low_stock_threshold: 5,
              is_active: true,
            },
          ],
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Product creation failed.');
      setMsg('Product created successfully.');
      setName('');
      setSku('');
      setMrpRupees('');
      setSellingRupees('');
      setUploadedImages([]);
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Error creating product.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(p: Product) {
    await getBrowserSupabaseClient()
      .from('products')
      .update({ is_active: !p.is_active })
      .eq('id', p.id);
    await load();
  }

  async function archiveProduct(p: Product) {
    await getBrowserSupabaseClient()
      .from('products')
      .update({ is_archived: true, is_active: false })
      .eq('id', p.id);
    await load();
  }

  async function duplicateProduct(p: Product) {
    const v = p.variants?.[0];
    if (!v) return;
    const newSku = `${v.sku}-COPY-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const res = await fetch('/api/seller/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category_id: p.category_id,
        subcategory_id: p.subcategory_id,
        name: `${p.name} (Copy)`,
        slug: `${p.slug}-${Math.random().toString(36).slice(2, 5)}`,
        brand: p.brand,
        description: p.description,
        gst_rate_bps: p.gst_rate_bps,
        hsn_code: p.hsn_code,
        warranty_details: p.warranty_details,
        is_featured: p.is_featured,
        is_new_arrival: p.is_new_arrival,
        is_active: false,
        variants: [
          {
            sku: newSku,
            colour: v.colour,
            size: v.size,
            attributes: v.attributes,
            mrp_paise: v.mrp_paise,
            selling_price_paise: v.selling_price_paise,
            physical_stock: 0,
            low_stock_threshold: 5,
            is_active: false,
          },
        ],
      }),
    });
    if (res.ok) {
      setMsg(`Duplicated "${p.name}" with new SKU ${newSku}.`);
      await load();
    }
  }

  async function runBulkSelect(operation: 'PUBLISH' | 'UNPUBLISH' | 'ARCHIVE') {
    if (selectedIds.length === 0) return;
    const res = await fetch('/api/seller/bulk-import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulk_select_action', productIds: selectedIds, operation }),
    });
    if (res.ok) {
      setSelectedIds([]);
      setMsg(`Updated ${selectedIds.length} selected products (${operation}).`);
      await load();
    }
  }

  async function importCsv() {
    setBusy(true);
    setMsg(null);
    const res = await fetch('/api/seller/products/import-csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) setMsg(json.error || 'CSV import failed.');
    else {
      setMsg(`Imported ${json.imported} product variants successfully.`);
      setCsvText('');
      void load();
    }
  }

  const rootCats = categories.filter((c) => !c.parent_id);
  const subCats = categories.filter((c) => c.parent_id === categoryId);

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-white">Products &amp; Variants</h1>
      {msg && <div className="rounded-lg border border-ibz-gold/50 bg-ibz-gold/10 p-3 text-xs text-ibz-gold">{msg}</div>}

      {/* Add Product Form */}
      <form onSubmit={createProduct} className="rounded-xl border border-ibz-border bg-ibz-card p-6 space-y-4">
        <h2 className="text-base font-bold text-ibz-gold">Add New Product</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input type="text" required placeholder="Product Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="text" required placeholder="Brand" value={brand} onChange={(e) => setBrand(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <select required value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white">
            <option value="">Select Category</option>
            {rootCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white">
            <option value="">Subcategory (Optional)</option>
            {subCats.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input type="text" required placeholder="Unique SKU (e.g. IBZ-001)" value={sku} onChange={(e) => setSku(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="text" placeholder="Colour (Optional)" value={colour} onChange={(e) => setColour(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="text" placeholder="Size (Optional)" value={size} onChange={(e) => setSize(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="number" required min="1" step="0.01" placeholder="MRP (INR)" value={mrpRupees} onChange={(e) => setMrpRupees(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="number" required min="1" step="0.01" placeholder="Selling Price (INR)" value={sellingRupees} onChange={(e) => setSellingRupees(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="number" required min="0" placeholder="Initial Stock" value={stock} onChange={(e) => setStock(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="number" min="0" max="50" step="0.1" placeholder="GST %" value={gstPercent} onChange={(e) => setGstPercent(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <input type="text" placeholder="HSN Code" value={hsnCode} onChange={(e) => setHsnCode(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <input type="text" placeholder="Warranty Details" value={warranty} onChange={(e) => setWarranty(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="accent-ibz-gold" /> Featured</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={isNewArrival} onChange={(e) => setIsNewArrival(e.target.checked)} className="accent-ibz-gold" /> New Arrival</label>
          </div>
        </div>
        <textarea rows={2} placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-ibz-gold/50 px-3 py-1.5 text-xs text-ibz-gold">
            <Upload className="h-3.5 w-3.5" /> Upload Product Image
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadProductImage(f).catch((er) => setMsg(er.message));
            }} />
          </label>
          {uploadedImages.map((img) => (
            <img key={img.storagePath} src={img.publicUrl} alt="Uploaded" className="h-10 w-10 rounded object-cover" />
          ))}
        </div>

        <button type="submit" disabled={busy} className="rounded-lg bg-ibz-gold px-5 py-2 text-xs font-semibold text-black disabled:opacity-50">
          {busy ? 'Saving...' : 'Create Product'}
        </button>
      </form>

      {/* Validated CSV Bulk Import */}
      <div className="rounded-xl border border-ibz-border bg-ibz-card p-5 space-y-3">
        <h2 className="text-sm font-bold text-white">Bulk Import Products (Validated CSV)</h2>
        <p className="text-[11px] text-ibz-muted">
          Header: <code>sku,name,brand,category_slug,subcategory_slug,colour,size,mrp_rupees,selling_price_rupees,stock,gst_percent,hsn_code,warranty,description</code>
        </p>
        <textarea rows={3} value={csvText} onChange={(e) => setCsvText(e.target.value)} placeholder="Paste CSV content..." className="w-full rounded-lg border border-ibz-border bg-ibz-secondary p-2.5 font-mono text-xs text-white" />
        <button type="button" disabled={busy || !csvText.trim()} onClick={() => void importCsv()} className="rounded-lg border border-ibz-gold px-4 py-1.5 text-xs font-semibold text-ibz-gold disabled:opacity-50">
          Import CSV
        </button>
      </div>

      {/* Bulk Selection Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ibz-gold/50 bg-ibz-gold/10 px-4 py-2.5 text-xs">
          <span className="font-semibold text-white">{selectedIds.length} product(s) selected</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => void runBulkSelect('PUBLISH')} className="rounded bg-ibz-success px-3 py-1 font-semibold text-black">Bulk Publish</button>
            <button type="button" onClick={() => void runBulkSelect('UNPUBLISH')} className="rounded bg-ibz-warning px-3 py-1 font-semibold text-black">Bulk Unpublish</button>
            <button type="button" onClick={() => void runBulkSelect('ARCHIVE')} className="rounded bg-ibz-error px-3 py-1 font-semibold text-white">Bulk Archive</button>
          </div>
        </div>
      )}

      {/* Product Table */}
      <div className="overflow-x-auto rounded-xl border border-ibz-border bg-ibz-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-ibz-border bg-ibz-secondary text-ibz-muted">
            <tr>
              <th className="p-3 w-8">
                <input
                  type="checkbox"
                  checked={products.length > 0 && selectedIds.length === products.length}
                  onChange={(e) => setSelectedIds(e.target.checked ? products.map((p) => p.id) : [])}
                  className="accent-ibz-gold"
                />
              </th>
              <th className="p-3">Product</th>
              <th className="p-3">Brand</th>
              <th className="p-3">SKUs / Price</th>
              <th className="p-3">Avail Stock</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ibz-border">
            {loading ? (
              <tr><td colSpan={7} className="p-6 text-center text-ibz-muted">Loading...</td></tr>
            ) : products.map((p) => {
              const v = p.variants?.[0];
              const avail = (p.variants ?? []).reduce((s, vr) => s + (vr.inventory?.available_stock ?? 0), 0);
              const checked = selectedIds.includes(p.id);
              return (
                <tr key={p.id}>
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedIds((prev) => (e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id)))
                      }
                      className="accent-ibz-gold"
                    />
                  </td>
                  <td className="p-3 font-semibold text-white">{p.name}</td>
                  <td className="p-3 text-ibz-muted">{p.brand}</td>
                  <td className="p-3">{v ? `${v.sku} — ${formatINR(v.selling_price_paise)}` : '—'}</td>
                  <td className="p-3">{avail}</td>
                  <td className="p-3">{p.is_active ? <span className="text-ibz-success">Published</span> : <span className="text-ibz-muted">Draft</span>}</td>
                  <td className="p-3 text-right space-x-2">
                    <button type="button" onClick={() => void toggleActive(p)} className="text-ibz-gold hover:underline">
                      {p.is_active ? 'Unpublish' : 'Publish'}
                    </button>
                    <button type="button" onClick={() => void duplicateProduct(p)} className="text-white hover:underline">
                      Duplicate
                    </button>
                    <button type="button" onClick={() => void archiveProduct(p)} className="text-red-400 hover:underline">
                      Archive
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
