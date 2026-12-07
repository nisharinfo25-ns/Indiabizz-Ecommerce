import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR, formatISTDateTime } from '@indiabizz/business-logic';
import type { Order } from '@indiabizz/shared-types';
import { GoldButton, StatusPill } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [validityHours, setValidityHours] = useState('24');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const detail = await new IndiabizzApiClient(getMobileSupabase()).getOrderDetail(id);
    setOrder(detail);
  }, [id]);

  useEffect(() => {
    void load();
    const client = new IndiabizzApiClient(getMobileSupabase());
    return client.subscribeOrdersAndNotifications(`mob-order-${id}`, () => void load());
  }, [id, load]);

  if (!order) {
    return (
      <View style={[commonStyles.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: COLORS.secondaryText }}>Loading order...</Text>
      </View>
    );
  }

  const addr = order.shipping_address_snapshot;
  const client = new IndiabizzApiClient(getMobileSupabase());

  async function acceptOrder() {
    setBusy(true);
    try {
      await client.acceptOrder(order!.id, 'seller_mobile');
      await load();
    } catch (e) {
      Alert.alert('Cannot Accept Order', e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  async function rejectOrder() {
    if (!rejectReason.trim()) {
      Alert.alert('Reason Required', 'Please enter a rejection reason.');
      return;
    }
    setBusy(true);
    try {
      await client.rejectOrder(order!.id, rejectReason.trim(), 'seller_mobile');
      await load();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Could not reject order.');
    } finally {
      setBusy(false);
    }
  }

  async function initiatePayment() {
    setBusy(true);
    try {
      await client.initiatePayment(order!.id, Number(validityHours) || 24, 'seller_mobile');
      await load();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Could not initiate payment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, paddingBottom: 32 }}>
      <View style={[commonStyles.card, { marginBottom: 12 }]}>
        <View style={styles.row}>
          <Text style={styles.orderNum}>{order.order_number}</Text>
          <StatusPill status={order.status} />
        </View>
        <Text style={styles.meta}>Placed: {formatISTDateTime(order.created_at)}</Text>
        <Text style={styles.total}>Total: {formatINR(order.total_paise)}</Text>
      </View>

      {/* Contextual Actions */}
      {order.status === 'ORDER_PLACED' && (
        <View style={[commonStyles.card, { marginBottom: 12, gap: 10 }]}>
          <GoldButton title="Accept Order & Reserve Stock" onPress={() => void acceptOrder()} loading={busy} variant="success" />
          <TextInput
            style={commonStyles.input}
            placeholder="Rejection reason (required to reject)"
            placeholderTextColor={COLORS.secondaryText}
            value={rejectReason}
            onChangeText={setRejectReason}
          />
          <GoldButton title="Reject Order" onPress={() => void rejectOrder()} loading={busy} variant="danger" />
        </View>
      )}

      {order.status === 'ORDER_ACCEPTED' && (
        <View style={[commonStyles.card, { marginBottom: 12, gap: 10 }]}>
          <Text style={styles.sectionTitle}>Initiate UPI Payment Request</Text>
          <TextInput
            style={commonStyles.input}
            keyboardType="number-pad"
            value={validityHours}
            onChangeText={setValidityHours}
            placeholder="Validity hours (default 24)"
            placeholderTextColor={COLORS.secondaryText}
          />
          <GoldButton title="Initiate Payment" onPress={() => void initiatePayment()} loading={busy} />
        </View>
      )}

      {(order.status === 'PAYMENT_UNDER_VERIFICATION' ||
        order.status === 'ADDITIONAL_PAYMENT_VERIFICATION_REQUIRED') && (
        <GoldButton
          title="Open Payment Verification"
          onPress={() => router.push(`/verify/payment/${order.id}` as never)}
          style={{ marginBottom: 12 }}
        />
      )}

      {order.status === 'READY_TO_DISPATCH' && (
        <GoldButton
          title="Dispatch Order (Enter Courier & AWB)"
          onPress={() => router.push(`/orders/dispatch/${order.id}` as never)}
          style={{ marginBottom: 12 }}
        />
      )}

      {(order.status === 'DELIVERY_VERIFICATION_PENDING' ||
        order.status === 'DISPATCHED' ||
        order.status === 'ADDITIONAL_DELIVERY_VERIFICATION_REQUIRED') && (
        <GoldButton
          title="Open Delivery Verification"
          onPress={() => router.push(`/verify/delivery/${order.id}` as never)}
          style={{ marginBottom: 12 }}
        />
      )}

      <View style={[commonStyles.card, { marginBottom: 12 }]}>
        <Text style={styles.sectionTitle}>Customer &amp; Shipping Address</Text>
        <Text style={styles.bodyText}>{addr.recipient_name}</Text>
        <Text style={styles.meta}>{addr.mobile_number} | {addr.email}</Text>
        <Text style={styles.meta}>{addr.door_number}, {addr.street}, {addr.area}, {addr.city}, {addr.state} - {addr.pincode}</Text>
      </View>

      <View style={commonStyles.card}>
        <Text style={styles.sectionTitle}>Items</Text>
        {(order.order_items ?? []).map((item) => (
          <View key={item.id} style={styles.itemRow}>
            <Text style={styles.bodyText}>{item.product_name} ({item.sku}) &times; {item.quantity}</Text>
            <Text style={styles.goldText}>{formatINR(item.line_total_paise + item.line_tax_paise)}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderNum: { color: COLORS.primaryGold, fontSize: 17, fontWeight: '700' },
  meta: { color: COLORS.secondaryText, fontSize: 12, marginTop: 4 },
  total: { color: COLORS.primaryText, fontSize: 18, fontWeight: '700', marginTop: 8 },
  sectionTitle: { color: COLORS.primaryGold, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  bodyText: { color: COLORS.primaryText, fontSize: 13, flex: 1 },
  goldText: { color: COLORS.primaryGold, fontSize: 13, fontWeight: '700' },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 1, borderTopColor: COLORS.border },
});
