import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatISTDateTime } from '@indiabizz/business-logic';
import type { NotificationItem } from '@indiabizz/shared-types';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileNotificationsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);

  async function load() {
    setItems(await new IndiabizzApiClient(getMobileSupabase()).listNotifications(80));
  }

  useEffect(() => {
    void load();
  }, []);

  async function markAll() {
    await new IndiabizzApiClient(getMobileSupabase()).markAllNotificationsRead('seller_admin');
    void load();
  }

  async function open(n: NotificationItem) {
    if (!n.is_read) {
      await new IndiabizzApiClient(getMobileSupabase()).markNotificationRead(n.id);
    }
    if (n.order_id) router.push(`/orders/${n.order_id}` as never);
    else void load();
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 10 }}>
      {items.some((i) => !i.is_read) && (
        <GoldButton title="Mark All as Read" variant="outline" onPress={() => void markAll()} />
      )}
      {items.map((n) => (
        <Pressable
          key={n.id}
          onPress={() => void open(n)}
          style={[commonStyles.card, !n.is_read && { borderColor: COLORS.primaryGold }]}
        >
          <Text style={styles.title}>{n.title}</Text>
          <Text style={styles.body}>{n.body}</Text>
          <Text style={styles.date}>{formatISTDateTime(n.created_at)}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { color: COLORS.primaryText, fontSize: 13, fontWeight: '700' },
  body: { color: COLORS.secondaryText, fontSize: 12, marginTop: 3 },
  date: { color: COLORS.primaryGold, fontSize: 10, marginTop: 6 },
});
