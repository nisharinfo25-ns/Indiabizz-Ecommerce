import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import type { Order } from '@indiabizz/shared-types';
import { GoldButton } from '@/components/UIPrimitives';
import { ZoomImageModal } from '@/components/ZoomImageModal';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileDeliveryVerifyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [zoomUri, setZoomUri] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [manualSource, setManualSource] = useState('Official Courier POD');
  const [manualDate, setManualDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const client = new IndiabizzApiClient(getMobileSupabase());
    const detail = await client.getOrderDetail(id);
    setOrder(detail);
    const latest = detail?.delivery_confirmations?.slice().sort((a, b) => b.submission_sequence - a.submission_sequence)[0];
    if (latest) {
      const urls = await Promise.all(
        (latest.delivery_confirmation_images ?? []).map((img) =>
          client.createSignedUrl('delivery-proofs', img.storage_path, 300)
        )
      );
      setPhotoUrls(urls.filter((u): u is string => Boolean(u)));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!order) {
    return (
      <View style={[commonStyles.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: COLORS.secondaryText }}>Loading delivery details...</Text>
      </View>
    );
  }

  const latest = order.delivery_confirmations?.slice().sort((a, b) => b.submission_sequence - a.submission_sequence)[0];
  const client = new IndiabizzApiClient(getMobileSupabase());

  async function decide(decision: 'VERIFIED' | 'NEED_MORE_VERIFICATION' | 'MANUAL_DELIVERED') {
    setBusy(true);
    try {
      await client.verifyDelivery({
        orderId: order!.id,
        decision,
        deliveryConfirmationId: latest?.id ?? null,
        verificationSource: decision === 'MANUAL_DELIVERED' ? manualSource : 'CUSTOMER_CONFIRMATION',
        confirmedDeliveryDate: manualDate,
        reasonOrRemarks: reason.trim() || (decision === 'VERIFIED' ? 'Customer delivery proof verified' : ''),
        source: 'seller_mobile',
      });
      Alert.alert('Updated', 'Delivery status updated.');
      router.replace('/(tabs)/verify');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, paddingBottom: 32, gap: 12 }}>
      <View style={commonStyles.card}>
        <Text style={styles.orderNum}>{order.order_number}</Text>
        <Text style={styles.meta}>Status: {order.status}</Text>
        {latest && <Text style={styles.meta}>Received Date: {latest.received_date}</Text>}
      </View>

      {photoUrls.length > 0 && (
        <View style={commonStyles.card}>
          <Text style={styles.sectionTitle}>Customer Product Photos (Tap to Zoom)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {photoUrls.map((u) => (
              <Pressable key={u} onPress={() => setZoomUri(u)}>
                <Image source={{ uri: u }} style={{ width: 96, height: 96, borderRadius: 8 }} />
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {order.status === 'DELIVERY_VERIFICATION_PENDING' && (
        <View style={[commonStyles.card, { gap: 10 }]}>
          <GoldButton title="Verify & Mark as Delivered" onPress={() => void decide('VERIFIED')} loading={busy} variant="success" />
          <TextInput
            style={commonStyles.input}
            placeholder="Reason if requesting more photos"
            placeholderTextColor={COLORS.secondaryText}
            value={reason}
            onChangeText={setReason}
          />
          <GoldButton title="Need More Verification" onPress={() => void decide('NEED_MORE_VERIFICATION')} loading={busy} variant="outline" />
        </View>
      )}

      <View style={[commonStyles.card, { gap: 8 }]}>
        <Text style={styles.sectionTitle}>Manual Delivery Confirmation (Backup)</Text>
        <TextInput style={commonStyles.input} placeholder="Verification source" value={manualSource} onChangeText={setManualSource} />
        <TextInput style={commonStyles.input} placeholder="Confirmed date YYYY-MM-DD" value={manualDate} onChangeText={setManualDate} />
        <TextInput
          style={commonStyles.input}
          placeholder="Mandatory remarks"
          placeholderTextColor={COLORS.secondaryText}
          value={reason}
          onChangeText={setReason}
        />
        <GoldButton title="Confirm Manual Delivery" onPress={() => void decide('MANUAL_DELIVERED')} loading={busy} />
      </View>

      <ZoomImageModal uri={zoomUri} visible={Boolean(zoomUri)} onClose={() => setZoomUri(null)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  orderNum: { color: COLORS.primaryGold, fontSize: 17, fontWeight: '700' },
  meta: { color: COLORS.secondaryText, fontSize: 12, marginTop: 4 },
  sectionTitle: { color: COLORS.primaryGold, fontSize: 13, fontWeight: '700' },
});
