import React, { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR } from '@indiabizz/business-logic';
import type { SellerDashboardMetrics } from '@indiabizz/shared-types';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileDashboardScreen() {
  const router = useRouter();
  const [metrics, setMetrics] = useState<SellerDashboardMetrics | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await new IndiabizzApiClient(getMobileSupabase()).getSellerDashboardMetrics();
      setMetrics(data);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getMobileSupabase());
    return client.subscribeOrdersAndNotifications('mobile-dashboard', () => void load());
  }, [load]);

  const cards = metrics
    ? [
        { label: 'New Orders', val: metrics.new_orders, route: '/(tabs)/orders?filter=ORDER_PLACED', hot: metrics.new_orders > 0 },
        { label: 'Payment Verify', val: metrics.payment_verification_pending + metrics.additional_payment_verification_required, route: '/(tabs)/verify', hot: metrics.payment_verification_pending > 0 },
        { label: 'Ready Dispatch', val: metrics.ready_to_dispatch, route: '/more/ready-to-dispatch', hot: metrics.ready_to_dispatch > 0 },
        { label: 'Delivery Verify', val: metrics.delivery_verification_pending + metrics.additional_delivery_verification_required, route: '/(tabs)/verify', hot: metrics.delivery_verification_pending > 0 },
        { label: 'Verified Sales', val: formatINR(metrics.verified_sales_paise), route: '/more/reports' },
        { label: 'Delivered Value', val: formatINR(metrics.delivered_order_value_paise), route: '/more/reports' },
        { label: 'Dispatched', val: metrics.dispatched_orders, route: '/more/shipments' },
        { label: 'Delivered', val: metrics.delivered_orders, route: '/(tabs)/orders' },
        { label: 'Low Stock SKUs', val: metrics.low_stock_products, route: '/more/inventory', hot: metrics.low_stock_products > 0 },
        { label: 'Total Products', val: metrics.total_products, route: '/(tabs)/products' },
      ]
    : [];

  return (
    <ScrollView
      style={commonStyles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} tintColor={COLORS.primaryGold} />}
    >
      <View style={styles.headerRow}>
        <Image source={require('../../assets/logo.png')} style={styles.logo} resizeMode="contain" />
        <Pressable onPress={() => router.push('/more/notifications')} style={styles.notifBtn}>
          <Text style={styles.notifText}>Notifications</Text>
        </Pressable>
      </View>

      <Text style={styles.sectionTitle}>Live Business Overview</Text>
      <View style={styles.grid}>
        {cards.map((c) => (
          <Pressable
            key={c.label}
            onPress={() => router.push(c.route as never)}
            style={[commonStyles.card, styles.kpiCard, c.hot && { borderColor: COLORS.primaryGold }]}
          >
            <Text style={styles.kpiLabel}>{c.label}</Text>
            <Text style={styles.kpiValue}>{c.val}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 28 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  logo: { width: 120, height: 42 },
  notifBtn: { borderWidth: 1, borderColor: COLORS.primaryGold, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  notifText: { color: COLORS.primaryGold, fontSize: 12, fontWeight: '600' },
  sectionTitle: { color: COLORS.primaryText, fontSize: 16, fontWeight: '700', marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: { width: '48.5%' },
  kpiLabel: { color: COLORS.secondaryText, fontSize: 11, textTransform: 'uppercase' },
  kpiValue: { color: COLORS.primaryText, fontSize: 18, fontWeight: '700', marginTop: 6 },
});
