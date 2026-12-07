import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { StatusPill } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileVerifyHubScreen() {
  const router = useRouter();
  const [section, setSection] = useState<'payment' | 'delivery' | 'additional'>('payment');
  const [orders, setOrders] = useState<Order[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const client = new IndiabizzApiClient(getMobileSupabase());
      const statuses =
        section === 'payment'
          ? (['PAYMENT_UNDER_VERIFICATION'] as const)
          : section === 'delivery'
            ? (['DELIVERY_VERIFICATION_PENDING', 'DISPATCHED'] as const)
            : ([
                'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED',
                'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED',
                'DELIVERY_INVESTIGATION',
              ] as const);
      const res = await client.listOrders({ status: [...statuses], pageSize: 50 });
      setOrders(res.items);
    } finally {
      setRefreshing(false);
    }
  }, [section]);

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getMobileSupabase());
    return client.subscribeOrdersAndNotifications('mobile-verify', () => void load());
  }, [load]);

  return (
    <View style={commonStyles.screen}>
      <View style={styles.tabs}>
        {(
          [
            ['payment', 'Payment'],
            ['delivery', 'Delivery'],
            ['additional', 'Additional'],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            onPress={() => setSection(key)}
            style={[styles.tab, section === key && styles.tabActive]}
          >
            <Text style={[styles.tabText, section === key && { color: '#080808' }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <FlashList
        data={orders}
        estimatedItemSize={90}
        refreshing={refreshing}
        onRefresh={() => void load()}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 12 }}
        renderItem={({ item }) => {
          const isPay =
            item.status === 'PAYMENT_UNDER_VERIFICATION' ||
            item.status === 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED';
          return (
            <Pressable
              onPress={() =>
                router.push((isPay ? `/verify/payment/${item.id}` : `/verify/delivery/${item.id}`) as never)
              }
              style={[commonStyles.card, { marginBottom: 10 }]}
            >
              <View style={styles.row}>
                <Text style={styles.orderNum}>{item.order_number}</Text>
                <Text style={styles.amt}>{formatINR(item.total_paise)}</Text>
              </View>
              <Text style={styles.cust}>{item.shipping_address_snapshot.recipient_name}</Text>
              <View style={{ marginTop: 8 }}>
                <StatusPill status={item.status} />
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>No items in this verification queue.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8, padding: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  tab: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingVertical: 8, alignItems: 'center', backgroundColor: COLORS.cardBg },
  tabActive: { backgroundColor: COLORS.primaryGold, borderColor: COLORS.primaryGold },
  tabText: { color: COLORS.primaryText, fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  orderNum: { color: COLORS.primaryGold, fontWeight: '700', fontSize: 15 },
  amt: { color: COLORS.primaryText, fontWeight: '700', fontSize: 15 },
  cust: { color: COLORS.secondaryText, fontSize: 12, marginTop: 4 },
  empty: { color: COLORS.secondaryText, textAlign: 'center', marginTop: 40 },
});
