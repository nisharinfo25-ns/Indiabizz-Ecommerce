'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/browser';

type Ticket = { id: string; ticket_number: string; category: string; subject: string; status: string; email_delivery_status: string; created_at: string };

const CATEGORIES = [
  'Product Enquiry','Order Related Issue','Payment Related Issue','Delivery Related Issue','Incorrect Product Information','Account Related Issue','Technical Issue','Other'
] as const;

export default function SupportPage() {
  const [form, setForm] = useState({ customerName: '', customerEmail: '', mobileNumber: '', orderId: '', category: 'Order Related Issue', subject: '', description: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ ticket_number: string; emailDeliveryStatus: string } | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const order = params.get('order');
      if (order) setForm((f) => ({ ...f, orderId: order, category: 'Order Related Issue' }));
    } catch {}
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = getBrowserSupabaseClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      const { data: profile } = await supabase.from('profiles').select('full_name, email, mobile_number').eq('id', user.id).maybeSingle();
      setForm((f) => ({
        ...f,
        customerName: f.customerName || profile?.full_name || '',
        customerEmail: f.customerEmail || profile?.email || user.email || '',
        mobileNumber: f.mobileNumber || profile?.mobile_number || '',
      }));
      const { data } = await supabase.from('support_tickets').select('id,ticket_number,category,subject,status,email_delivery_status,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(20);
      setTickets((data as Ticket[]) ?? []);
    })().catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(null); setCreated(null);
    try {
      const res = await fetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          orderId: form.orderId.trim() || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Unable to submit support request.');
      setCreated({ ticket_number: json.ticket.ticket_number, emailDeliveryStatus: json.emailDeliveryStatus });
      setForm((f) => ({ ...f, orderId: '', subject: '', description: '', category: 'Order Related Issue' }));
      // refresh tickets
      if (isSupabaseConfigured() && userId) {
        const supabase = getBrowserSupabaseClient();
        const { data } = await supabase.from('support_tickets').select('id,ticket_number,category,subject,status,email_delivery_status,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(20);
        setTickets((data as Ticket[]) ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit support request.');
    } finally {
      setLoading(false);
    }
  }

  function copyTicket() {
    if (!created) return;
    navigator.clipboard?.writeText(created.ticket_number).catch(() => {});
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-ibz-gold">Help & Support</p>
        <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">Contact Support / Raise a Query</h1>
        <p className="mt-2 text-sm text-ibz-muted">Need help with an order, payment, delivery, or your account? Submit a ticket and our team will contact you.</p>
        <p className="mt-1 text-sm text-ibz-muted">Support email: <a className="text-ibz-gold hover:underline" href="mailto:indiabizz.co@gmail.com">indiabizz.co@gmail.com</a></p>
      </div>

      {created && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-100">
          <p className="font-semibold text-emerald-300">Your support request has been received successfully.</p>
          <p className="mt-2">Ticket ID: <span className="font-mono font-semibold text-white">{created.ticket_number}</span></p>
          <p className="mt-2 text-emerald-100/90">Our support team will review your request and contact you through your registered email address.</p>
          {created.emailDeliveryStatus !== 'SENT' && (
            <p className="mt-2 text-amber-200">Email notification status: {created.emailDeliveryStatus}. Your ticket is saved. If urgent, you can also email us directly.</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={copyTicket} className="rounded-lg border border-ibz-border px-3 py-2 text-xs font-medium text-white hover:border-ibz-gold">Copy Ticket ID</button>
            <a href="#my-tickets" className="rounded-lg border border-ibz-border px-3 py-2 text-xs font-medium text-white hover:border-ibz-gold">View My Tickets</a>
            <Link href="/products" className="rounded-lg bg-ibz-gold px-3 py-2 text-xs font-semibold text-black">Continue Shopping</Link>
          </div>
        </div>
      )}

      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-ibz-border bg-ibz-card p-4 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm text-ibz-muted">Customer Name *</span>
            <input required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2.5 text-sm text-white outline-none focus:border-ibz-gold" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-ibz-muted">Email Address *</span>
            <input required type="email" value={form.customerEmail} onChange={(e) => setForm({ ...form, customerEmail: e.target.value })} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2.5 text-sm text-white outline-none focus:border-ibz-gold" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-ibz-muted">Mobile Number</span>
            <input value={form.mobileNumber} onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2.5 text-sm text-white outline-none focus:border-ibz-gold" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-ibz-muted">Order ID (optional)</span>
            <input value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })} placeholder="Order number or ID (if applicable)" className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2.5 text-sm text-white outline-none focus:border-ibz-gold" />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm text-ibz-muted">Query Category *</span>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2.5 text-sm text-white outline-none focus:border-ibz-gold">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-ibz-muted">Subject *</span>
            <input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2.5 text-sm text-white outline-none focus:border-ibz-gold" />
          </label>
        </div>
        <label className="block">
          <span className="mb-1 block text-sm text-ibz-muted">Detailed Description *</span>
          <textarea required rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-ibz-border bg-ibz-secondary px-3 py-2.5 text-sm text-white outline-none focus:border-ibz-gold" />
        </label>
        <p className="text-xs text-ibz-muted">Screenshot attachment upload can be added after storage bucket setup; you can email attachments to <a className="text-ibz-gold hover:underline" href="mailto:indiabizz.co@gmail.com">indiabizz.co@gmail.com</a> with your Ticket ID.</p>
        {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}
        <button type="submit" disabled={loading} className="rounded-lg bg-ibz-gold px-5 py-2.5 text-sm font-semibold text-black hover:bg-ibz-gold-light disabled:opacity-60">
          {loading ? 'Submitting...' : 'Submit Query'}
        </button>
      </form>

      <section id="my-tickets" className="space-y-3 rounded-2xl border border-ibz-border bg-ibz-card p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">My Support Tickets</h2>
          {!userId && <Link href="/login" className="text-sm text-ibz-gold hover:underline">Sign in to view your tickets</Link>}
        </div>
        {userId && tickets.length === 0 && <p className="text-sm text-ibz-muted">No support tickets yet.</p>}
        {userId && tickets.length > 0 && (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-ibz-muted">
                <tr className="border-b border-ibz-border">
                  <th className="py-2 pr-3 font-medium">Ticket</th>
                  <th className="py-2 pr-3 font-medium">Category</th>
                  <th className="py-2 pr-3 font-medium">Subject</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr key={t.id} className="border-b border-ibz-border/60 text-ibz-muted">
                    <td className="py-2 pr-3 font-mono text-xs text-white">{t.ticket_number}</td>
                    <td className="py-2 pr-3">{t.category}</td>
                    <td className="py-2 pr-3 text-white">{t.subject}</td>
                    <td className="py-2 pr-3">{t.status}</td>
                    <td className="py-2">{new Date(t.created_at).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!userId && <p className="text-sm text-ibz-muted">Guests can submit general enquiries. Sign in to track ticket history and order-related issues.</p>}
      </section>
    </div>
  );
}
