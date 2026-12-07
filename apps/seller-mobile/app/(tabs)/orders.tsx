import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { Order, OrderStatus } from '@indiabizz/shared-types';
import { StatusPill } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileOrdersScreen() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [onlyNew, setOnlyNew] = useState(false);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await new IndiabizzApiClient(getMobileSupabase()).listOrders({
        page: 1,
        pageSize: 60,
        status: onlyNew ? ('ORDER_PLACED' as OrderStatus) : undefined,
        search: search || undefined,
      });
      setOrders(res.items);
    } finally {
      setRefreshing(false);
    }
  }, [onlyNew, search]);

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getMobileSupabase());
    return client.subscribeOrdersAndNotifications('mobile-orders', () => void load());
  }, [load]);

  return (
    <View style={commonStyles.screen}>
      <View style={styles.toolbar}>
        <TextInput
          style={[commonStyles.input, { flex: 1 }]}
          placeholder="Search Order #..."
          placeholderTextColor={COLORS.secondaryText}
          value={search}
          onChangeText={setSearch}
        />
        <Pressable
          onPress={() => setOnlyNew((v) => !v)}
          style={[styles.filterBtn, onlyNew && styles.filterActive]}
        >
          <Text style={[styles.filterText, onlyNew && { color: '#080808' }]}>
            {onlyNew ? 'New Only' : 'All Orders'}
          </Text>
        </Pressable>
      </View>

      <FlashList
        data={orders}
        estimatedItemSize={100}
        refreshing={refreshing}
        onRefresh={() => void load()}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 12 }}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/orders/${item.id}` as never)}
            style={[commonStyles.card, { marginBottom: 10 }]}
          >
            <View style={styles.rowBetween}>
              <Text style={styles.orderNum}>{item.order_number}</Text>
              <Text style={styles.amount}>{formatINR(item.total_paise)}</Text>
            </View>
            <Text style={styles.custName}>{item.shipping_address_snapshot.recipient_name}</Text>
            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <StatusPill status={item.status} />
              <Text style={styles.date}>{formatISTDateTime(item.created_at)}</Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No orders found.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', gap: 8, padding: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  filterBtn: { borderWidth: 1, borderColor: COLORS.primaryGold, borderRadius: 10, justifyContent: 'center', paddingHorizontal: 12 },
  filterActive: { backgroundColor: COLORS.primaryGold },
  filterText: { color: COLORS.primaryGold, fontSize: 12, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderNum: { color: COLORS.primaryGold, fontSize: 15, fontWeight: '700' },
  amount: { color: COLORS.primaryText, fontSize: 15, fontWeight: '700' },
  custName: { color: COLORS.secondaryText, fontSize: 12, marginTop: 4 },
  date: { color: COLORS.secondaryText, fontSize: 11 },
  empty: { color: COLORS.secondaryText, textAlign: 'center', marginTop: 40 },
});
