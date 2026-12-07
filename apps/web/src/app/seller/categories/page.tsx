'use client';

import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { slugify } from '@indiabizz/business-logic';
import type { Category } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const cats = await new IndiabizzApiClient(getBrowserSupabaseClient()).listCategories(true);
    setCategories(cats);
  }

  useEffect(() => {
    void load();
  }, []);

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { error } = await getBrowserSupabaseClient().from('categories').insert({
      name: name.trim(),
      slug: slugify(name),
      parent_id: parentId || null,
      description: description.trim() || null,
      is_active: true,
    });
    setBusy(false);
    if (error) setMsg(error.message);
    else {
      setName('');
      setDescription('');
      setMsg('Category saved.');
      void load();
    }
  }

  async function toggle(c: Category) {
    await getBrowserSupabaseClient().from('categories').update({ is_active: !c.is_active }).eq('id', c.id);
    void load();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-white">Categories</h1>
      <form onSubmit={addCategory} className="grid gap-3 rounded-xl border border-ibz-border bg-ibz-card p-5 sm:grid-cols-4">
        <input type="text" required placeholder="Category Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        <select value={parentId} onChange={(e) => setParentId(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white">
          <option value="">Top-Level Category</option>
          {categories.filter((c) => !c.parent_id).map((c) => <option key={c.id} value={c.id}>Sub of {c.name}</option>)}
        </select>
        <input type="text" placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} className="rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2 text-xs text-white" />
        <button type="submit" disabled={busy} className="rounded-lg bg-ibz-gold px-4 py-2 text-xs font-semibold text-black disabled:opacity-50">
          Add Category
        </button>
      </form>
      {msg && <p className="text-xs text-ibz-gold">{msg}</p>}

      <div className="overflow-x-auto rounded-xl border border-ibz-border bg-ibz-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-ibz-border bg-ibz-secondary text-ibz-muted">
            <tr><th className="p-3">Name</th><th className="p-3">Slug</th><th className="p-3">Type</th><th className="p-3">Status</th><th className="p-3 text-right">Action</th></tr>
          </thead>
          <tbody className="divide-y divide-ibz-border">
            {categories.map((c) => (
              <tr key={c.id}>
                <td className="p-3 font-semibold text-white">{c.name}</td>
                <td className="p-3 text-ibz-muted">{c.slug}</td>
                <td className="p-3 text-ibz-muted">{c.parent_id ? 'Subcategory' : 'Root'}</td>
                <td className="p-3">{c.is_active ? <span className="text-ibz-success">Active</span> : <span className="text-ibz-muted">Inactive</span>}</td>
                <td className="p-3 text-right">
                  <button type="button" onClick={() => void toggle(c)} className="text-ibz-gold hover:underline">
                    {c.is_active ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
