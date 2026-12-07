'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatISTDateTime } from '@indiabizz/business-logic';
import type { NotificationItem } from '@indiabizz/shared-types';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';

export default function SellerNotificationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);

  async function load() {
    const list = await new IndiabizzApiClient(getBrowserSupabaseClient()).listNotifications(100);
    setItems(list);
  }

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getBrowserSupabaseClient());
    return client.subscribeOrdersAndNotifications('seller-notif-page', () => void load());
  }, []);

  async function markAll() {
    await new IndiabizzApiClient(getBrowserSupabaseClient()).markAllNotificationsRead('seller_admin');
    void load();
  }

  async function openNotif(n: NotificationItem) {
    if (!n.is_read) {
      await new IndiabizzApiClient(getBrowserSupabaseClient()).markNotificationRead(n.id);
    }
    if (n.order_id) router.push(`/seller/orders/${n.order_id}`);
    else void load();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-white">Seller Notifications</h1>
        {items.some((i) => !i.is_read) && (
          <button type="button" onClick={() => void markAll()} className="text-xs font-semibold text-ibz-gold hover:underline">
            Mark all as read
          </button>
        )}
      </div>
      <div className="space-y-2.5">
        {items.length === 0 ? (
          <div className="rounded-xl border border-ibz-border bg-ibz-card p-8 text-center text-sm text-ibz-muted">No notifications.</div>
        ) : items.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => void openNotif(n)}
            className={`w-full rounded-xl border p-4 text-left ${
              n.is_read ? 'border-ibz-border bg-ibz-card' : 'border-ibz-gold/60 bg-ibz-gold/5'
            }`}
          >
            <div className="flex justify-between text-sm font-semibold text-white">
              <span>{n.title}</span>
              <span className="text-[11px] font-normal text-ibz-muted">{formatISTDateTime(n.created_at)}</span>
            </div>
            <p className="mt-1 text-xs text-ibz-muted">{n.body}</p>
          </button>
        ))}
      </div>
    </div>
  );
}
