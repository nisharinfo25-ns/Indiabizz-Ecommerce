import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR } from '@indiabizz/business-logic';
import type { Product } from '@indiabizz/shared-types';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileProductsScreen() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await new IndiabizzApiClient(getMobileSupabase()).listProducts({
        page: 1,
        pageSize: 60,
        includeInactive: true,
      });
      setProducts(res.items);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={commonStyles.screen}>
      <View style={styles.header}>
        <GoldButton title="+ Add Product" onPress={() => router.push('/products/add' as never)} />
      </View>

      <FlashList
        data={products}
        estimatedItemSize={88}
        refreshing={refreshing}
        onRefresh={() => void load()}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 12 }}
        renderItem={({ item }) => {
          const v = item.variants?.[0];
          const avail = (item.variants ?? []).reduce((s, vr) => s + (vr.inventory?.available_stock ?? 0), 0);
          return (
            <Pressable
              onPress={() => router.push(`/products/${item.id}` as never)}
              style={[commonStyles.card, { marginBottom: 10 }]}
            >
              <View style={styles.row}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.price}>{v ? formatINR(v.selling_price_paise) : '—'}</Text>
              </View>
              <Text style={styles.meta}>
                {item.brand} &bull; {v?.sku || 'No SKU'} &bull; Stock: {avail} &bull; {item.is_active ? 'Active' : 'Inactive'}
              </Text>
            </Pressable>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>No products added yet.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { padding: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { color: COLORS.primaryText, fontWeight: '700', fontSize: 14, flex: 1, marginRight: 8 },
  price: { color: COLORS.primaryGold, fontWeight: '700', fontSize: 14 },
  meta: { color: COLORS.secondaryText, fontSize: 12, marginTop: 6 },
  empty: { color: COLORS.secondaryText, textAlign: 'center', marginTop: 40 },
});
