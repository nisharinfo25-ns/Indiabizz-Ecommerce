import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Shipment } from '@indiabizz/shared-types';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileShipmentsScreen() {
  const [shipments, setShipments] = useState<Array<Shipment & { order?: { order_number: string; status: string } }>>([]);

  useEffect(() => {
    void getMobileSupabase()
      .from('shipments')
      .select('*, order:orders(order_number, status)')
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => setShipments((data ?? []) as unknown as typeof shipments));
  }, []);

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 10 }}>
      {shipments.map((s) => (
        <View key={s.id} style={commonStyles.card}>
          <Text style={styles.num}>{s.order?.order_number || s.order_id}</Text>
          <Text style={styles.text}>{s.custom_courier_name || s.courier_company} &bull; AWB: {s.awb_number}</Text>
          <Text style={styles.sub}>Dispatched: {s.dispatch_date} &bull; {s.order?.status}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  num: { color: COLORS.primaryGold, fontWeight: '700', fontSize: 14 },
  text: { color: COLORS.primaryText, fontSize: 13, marginTop: 4 },
  sub: { color: COLORS.secondaryText, fontSize: 12, marginTop: 2 },
});
