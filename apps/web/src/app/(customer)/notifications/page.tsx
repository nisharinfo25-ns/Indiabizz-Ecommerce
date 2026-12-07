'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatISTDateTime } from '@indiabizz/business-logic';
import type { NotificationItem } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function CustomerNotificationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login?next=/notifications');
      return;
    }
    const client = new IndiabizzApiClient(supabase);
    const list = await client.listNotifications(100);
    setItems(list);
    setLoading(false);
  }

  useEffect(() => {
    void load();
    const supabase = getBrowserSupabaseClient();
    const client = new IndiabizzApiClient(supabase);
    const unsub = client.subscribeOrdersAndNotifications('cust-notif', () => void load());
    return unsub;
  }, []);

  async function markAllRead() {
    const supabase = getBrowserSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await new IndiabizzApiClient(supabase).markAllNotificationsRead('customer', user.id);
    await load();
  }

  async function openNotification(n: NotificationItem) {
    if (!n.is_read) {
      await new IndiabizzApiClient(getBrowserSupabaseClient()).markNotificationRead(n.id);
    }
    if (n.order_id) router.push(`/orders/${n.order_id}`);
    else await load();
  }

  if (loading) return <div className="py-10 text-center text-sm text-ibz-muted">Loading notifications...</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Notifications</h1>
        {items.some((i) => !i.is_read) && (
          <button type="button" onClick={() => void markAllRead()} className="text-xs font-semibold text-ibz-gold hover:underline">
            Mark all as read
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-ibz-border bg-ibz-card p-8 text-center text-sm text-ibz-muted">
          You have no notifications yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => void openNotification(n)}
              className={`w-full rounded-xl border p-4 text-left transition ${
                n.is_read ? 'border-ibz-border bg-ibz-card' : 'border-ibz-gold/60 bg-ibz-gold/5'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">{n.title}</span>
                <span className="text-[11px] text-ibz-muted">{formatISTDateTime(n.created_at)}</span>
              </div>
              <p className="mt-1 text-xs text-ibz-muted">{n.body}</p>
              {n.order_id && <span className="mt-2 inline-block text-[11px] text-ibz-gold">View Order &rarr;</span>}
            </button>
          ))}
        </div>
      )}
      <div className="pt-2">
        <Link href="/orders" className="text-xs text-ibz-gold hover:underline">Go to My Orders</Link>
      </div>
    </div>
  );
}
