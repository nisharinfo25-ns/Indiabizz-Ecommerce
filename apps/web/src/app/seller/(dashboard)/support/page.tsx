'use client';

import { useEffect, useMemo, useState } from 'react';
import { getBrowserSupabaseClient, isSupabaseConfigured } from '@/lib/supabase/browser';

type Ticket = {
  id: string; ticket_number: string; customer_name: string; customer_email: string; mobile_number: string;
  order_number: string | null; category: string; subject: string; description: string; status: string;
  email_delivery_status: string; created_at: string;
};

const STATUSES = ['OPEN','IN_PROGRESS','RESOLVED','CLOSED'] as const;

export default function SellerSupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    if (!isSupabaseConfigured()) { setLoading(false); return; }
    setLoading(true); setError(null);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data, error } = await supabase
        .from('support_tickets')
        .select('id,ticket_number,customer_name,customer_email,mobile_number,order_number,category,subject,description,status,email_delivery_status,created_at')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      setTickets((data as Ticket[]) ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load support tickets. Ensure migration 0011 is applied.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const counts = useMemo(() => ({
    total: tickets.length,
    open: tickets.filter(t => t.status === 'OPEN').length,
    inProgress: tickets.filter(t => t.status === 'IN_PROGRESS').length,
    resolved: tickets.filter(t => t.status === 'RESOLVED').length,
    closed: tickets.filter(t => t.status === 'CLOSED').length,
    failedEmail: tickets.filter(t => t.email_delivery_status === 'FAILED').length,
  }), [tickets]);

  async function updateStatus(ticket: Ticket, status: string) {
    if (!isSupabaseConfigured()) return;
    setSaving(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from('support_tickets').update({ status }).eq('id', ticket.id);
      if (error) throw error;
      await supabase.from('support_ticket_status_history').insert({
        ticket_id: ticket.id, old_status: ticket.status, new_status: status, changed_by: user?.id ?? null, note: 'Status updated by seller'
      }).then(() => {}, () => {});
      setTickets((prev) => prev.map((t) => t.id === ticket.id ? { ...t, status } : t));
      setSelected((prev) => prev?.id === ticket.id ? { ...prev, status } : prev);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update ticket status.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-white">Customer Support</h1>
        <p className="mt-1 text-sm text-ibz-muted">View and manage customer support tickets. Support email: indiabizz.co@gmail.com</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {[
          ['Total', counts.total], ['Open', counts.open], ['In Progress', counts.inProgress], ['Resolved', counts.resolved], ['Closed', counts.closed], ['Email Failed', counts.failedEmail],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border border-ibz-border bg-ibz-card p-4">
            <p className="text-xs text-ibz-muted">{label}</p>
            <p className="mt-1 text-2xl font-bold text-white">{value}</p>
          </div>
        ))}
      </div>

      {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}
      {loading ? <p className="text-sm text-ibz-muted">Loading tickets...</p> : (
        <div className="overflow-x-auto rounded-xl border border-ibz-border bg-ibz-card">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-ibz-secondary text-ibz-muted">
              <tr>
                <th className="px-3 py-3 font-medium">Ticket</th>
                <th className="px-3 py-3 font-medium">Customer</th>
                <th className="px-3 py-3 font-medium">Category</th>
                <th className="px-3 py-3 font-medium">Subject</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 font-medium">Email</th>
                <th className="px-3 py-3 font-medium">Created</th>
                <th className="px-3 py-3 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {tickets.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-8 text-center text-ibz-muted">No support tickets found.</td></tr>
              )}
              {tickets.map((t) => (
                <tr key={t.id} className="border-t border-ibz-border/60 align-top">
                  <td className="px-3 py-3 font-mono text-xs text-white">{t.ticket_number}</td>
                  <td className="px-3 py-3 text-ibz-muted">
                    <div className="text-white">{t.customer_name}</div>
                    <div className="text-xs">{t.customer_email}</div>
                    <div className="text-xs">{t.mobile_number || '-'}</div>
                    {t.order_number && <div className="text-xs text-ibz-gold">Order: {t.order_number}</div>}
                  </td>
                  <td className="px-3 py-3 text-ibz-muted">{t.category}</td>
                  <td className="px-3 py-3 text-white">{t.subject}</td>
                  <td className="px-3 py-3">
                    <select value={t.status} disabled={saving} onChange={(e) => void updateStatus(t, e.target.value)} className="rounded-md border border-ibz-border bg-ibz-secondary px-2 py-1 text-xs text-white">
                      {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-3 text-xs text-ibz-muted">{t.email_delivery_status}</td>
                  <td className="px-3 py-3 text-xs text-ibz-muted">{new Date(t.created_at).toLocaleString('en-IN')}</td>
                  <td className="px-3 py-3">
                    <button type="button" onClick={() => setSelected(t)} className="rounded-md border border-ibz-border px-2 py-1 text-xs text-white hover:border-ibz-gold">View</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-white">{selected.ticket_number} — {selected.subject}</h2>
              <p className="mt-1 text-sm text-ibz-muted">{selected.category} • {selected.customer_name} ({selected.customer_email})</p>
            </div>
            <button type="button" onClick={() => setSelected(null)} className="text-sm text-ibz-muted hover:text-white">Close</button>
          </div>
          <p className="mt-4 whitespace-pre-wrap text-sm text-ibz-muted">{selected.description}</p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <a href={`mailto:${selected.customer_email}?subject=${encodeURIComponent(`Re: ${selected.ticket_number} - ${selected.subject}`)}`} className="rounded-md border border-ibz-gold/50 px-3 py-2 text-ibz-gold hover:bg-ibz-gold hover:text-black">Reply by Email</a>
            {selected.order_number && <span className="rounded-md border border-ibz-border px-3 py-2 text-ibz-muted">Order: {selected.order_number}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
