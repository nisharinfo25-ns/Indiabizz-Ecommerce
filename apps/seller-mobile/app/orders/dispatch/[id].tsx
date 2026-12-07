import React, { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { COURIER_COMPANIES } from '@indiabizz/shared-types';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase, uploadPrivateImageFromUri } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileDispatchOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [courier, setCourier] = useState<(typeof COURIER_COMPANIES)[number]>('ST Courier');
  const [customCourier, setCustomCourier] = useState('');
  const [awb, setAwb] = useState('');
  const [dispatchDate, setDispatchDate] = useState(new Date().toISOString().slice(0, 10));
  const [expectedDate, setExpectedDate] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [remarks, setRemarks] = useState('');
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function captureReceiptCamera() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera Permission', 'Camera access is needed only to photograph the courier receipt.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (!res.canceled && res.assets[0]) setReceiptUri(res.assets[0].uri);
  }

  async function pickReceiptGallery() {
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 });
    if (!res.canceled && res.assets[0]) setReceiptUri(res.assets[0].uri);
  }

  async function submitDispatch() {
    if (!id || !awb.trim()) {
      Alert.alert('Required', 'Please enter the AWB / tracking number.');
      return;
    }
    setBusy(true);
    try {
      let receiptPath: string | null = null;
      if (receiptUri) {
        const up = await uploadPrivateImageFromUri('courier-receipts', receiptUri, false);
        receiptPath = up.path;
      }

      await new IndiabizzApiClient(getMobileSupabase()).dispatchOrder({
        orderId: id,
        courierCompany: courier,
        customCourierName: courier === 'Other' ? customCourier.trim() : null,
        awbNumber: awb.trim(),
        dispatchDate,
        expectedDeliveryDate: expectedDate.trim() || null,
        trackingUrl: trackingUrl.trim() || null,
        courierReceiptPath: receiptPath,
        remarks: remarks.trim(),
        source: 'seller_mobile',
      });

      Alert.alert('Dispatched', 'Order dispatched and synchronized.');
      router.replace(`/orders/${id}` as never);
    } catch (e) {
      Alert.alert('Dispatch Failed', e instanceof Error ? e.message : 'Unable to dispatch order.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, paddingBottom: 32, gap: 10 }}>
      <Text style={styles.label}>Courier Company</Text>
      <View style={styles.chips}>
        {COURIER_COMPANIES.map((c) => (
          <Pressable
            key={c}
            onPress={() => setCourier(c)}
            style={[styles.chip, courier === c && styles.chipActive]}
          >
            <Text style={[styles.chipText, courier === c && { color: '#080808' }]}>{c}</Text>
          </Pressable>
        ))}
      </View>

      {courier === 'Other' && (
        <TextInput
          style={commonStyles.input}
          placeholder="Custom Courier Name"
          placeholderTextColor={COLORS.secondaryText}
          value={customCourier}
          onChangeText={setCustomCourier}
        />
      )}

      <Text style={styles.label}>AWB / Tracking Number</Text>
      <TextInput
        style={commonStyles.input}
        placeholder="Enter AWB number"
        placeholderTextColor={COLORS.secondaryText}
        value={awb}
        onChangeText={setAwb}
      />

      <Text style={styles.label}>Dispatch Date (YYYY-MM-DD)</Text>
      <TextInput style={commonStyles.input} value={dispatchDate} onChangeText={setDispatchDate} />

      <Text style={styles.label}>Expected Delivery Date (Optional, YYYY-MM-DD)</Text>
      <TextInput
        style={commonStyles.input}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={COLORS.secondaryText}
        value={expectedDate}
        onChangeText={setExpectedDate}
      />

      <Text style={styles.label}>Official Tracking URL (Optional)</Text>
      <TextInput
        style={commonStyles.input}
        placeholder="https://..."
        placeholderTextColor={COLORS.secondaryText}
        autoCapitalize="none"
        value={trackingUrl}
        onChangeText={setTrackingUrl}
      />

      <Text style={styles.label}>Remarks</Text>
      <TextInput
        style={commonStyles.input}
        placeholder="Dispatch remarks"
        placeholderTextColor={COLORS.secondaryText}
        value={remarks}
        onChangeText={setRemarks}
      />

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        <GoldButton title="Camera Receipt" variant="outline" onPress={() => void captureReceiptCamera()} style={{ flex: 1 }} />
        <GoldButton title="Gallery Receipt" variant="outline" onPress={() => void pickReceiptGallery()} style={{ flex: 1 }} />
      </View>

      {receiptUri && <Image source={{ uri: receiptUri }} style={{ height: 150, borderRadius: 10, marginTop: 6 }} resizeMode="cover" />}

      <GoldButton title="Confirm Courier Dispatch" onPress={() => void submitDispatch()} loading={busy} style={{ marginTop: 10 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  label: { color: COLORS.secondaryText, fontSize: 12, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: COLORS.cardBg },
  chipActive: { backgroundColor: COLORS.primaryGold, borderColor: COLORS.primaryGold },
  chipText: { color: COLORS.primaryText, fontSize: 12, fontWeight: '600' },
});
