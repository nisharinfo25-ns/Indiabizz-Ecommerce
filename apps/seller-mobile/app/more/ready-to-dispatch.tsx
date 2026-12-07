import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileReadyToDispatchScreen() {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    void new IndiabizzApiClient(getMobileSupabase())
      .listOrders({ status: 'READY_TO_DISPATCH', pageSize: 50 })
      .then((r) => setOrders(r.items.filter((o) => o.payment_status === 'VERIFIED')));
  }, []);

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 10 }}>
      {orders.length === 0 ? (
        <Text style={{ color: COLORS.secondaryText, textAlign: 'center', marginTop: 30 }}>No orders ready to dispatch.</Text>
      ) : (
        orders.map((o) => (
          <Pressable
            key={o.id}
            onPress={() => router.push(`/orders/dispatch/${o.id}` as never)}
            style={commonStyles.card}
          >
            <Text style={styles.num}>{o.order_number}</Text>
            <Text style={styles.meta}>{o.shipping_address_snapshot.recipient_name} &bull; {formatINR(o.total_paise)}</Text>
            <Text style={styles.cta}>Tap to Enter Courier &amp; Dispatch &rarr;</Text>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  num: { color: COLORS.primaryGold, fontSize: 15, fontWeight: '700' },
  meta: { color: COLORS.primaryText, fontSize: 12, marginTop: 4 },
  cta: { color: COLORS.success, fontSize: 12, fontWeight: '600', marginTop: 6 },
});
