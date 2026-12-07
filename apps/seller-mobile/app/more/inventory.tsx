import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

interface InvRow {
  variant_id: string;
  physical_stock: number;
  reserved_stock: number;
  available_stock: number;
  variant?: { sku: string; product?: { name: string } };
}

export default function MobileInventoryScreen() {
  const [rows, setRows] = useState<InvRow[]>([]);
  const [delta, setDelta] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});

  async function load() {
    const { data } = await getMobileSupabase()
      .from('inventory')
      .select('*, variant:product_variants(sku, product:products(name))')
      .order('available_stock', { ascending: true })
      .limit(60);
    setRows((data ?? []) as unknown as InvRow[]);
  }

  useEffect(() => {
    void load();
  }, []);

  async function adjust(variantId: string) {
    const d = Number(delta[variantId] || 0);
    const r = (reason[variantId] || '').trim();
    if (!d || !r) {
      Alert.alert('Required', 'Enter stock delta (+/-) and reason.');
      return;
    }
    try {
      await new IndiabizzApiClient(getMobileSupabase()).adjustInventory(variantId, d, r, 'seller_mobile');
      Alert.alert('Updated', 'Inventory adjusted.');
      setDelta((m) => ({ ...m, [variantId]: '' }));
      setReason((m) => ({ ...m, [variantId]: '' }));
      void load();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Adjustment failed.');
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 10 }}>
      {rows.map((r) => (
        <View key={r.variant_id} style={[commonStyles.card, { gap: 8 }]}>
          <Text style={styles.title}>{r.variant?.product?.name}</Text>
          <Text style={styles.sub}>
            SKU: {r.variant?.sku} &bull; Phys: {r.physical_stock} | Res: {r.reserved_stock} | Avail: {r.available_stock}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[commonStyles.input, { width: 80 }]}
              placeholder="+/-"
              placeholderTextColor={COLORS.secondaryText}
              keyboardType="numbers-and-punctuation"
              value={delta[r.variant_id] || ''}
              onChangeText={(t) => setDelta((m) => ({ ...m, [r.variant_id]: t }))}
            />
            <TextInput
              style={[commonStyles.input, { flex: 1 }]}
              placeholder="Reason"
              placeholderTextColor={COLORS.secondaryText}
              value={reason[r.variant_id] || ''}
              onChangeText={(t) => setReason((m) => ({ ...m, [r.variant_id]: t }))}
            />
          </View>
          <GoldButton title="Apply Adjustment" onPress={() => void adjust(r.variant_id)} />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { color: COLORS.primaryText, fontSize: 14, fontWeight: '700' },
  sub: { color: COLORS.primaryGold, fontSize: 12 },
});
