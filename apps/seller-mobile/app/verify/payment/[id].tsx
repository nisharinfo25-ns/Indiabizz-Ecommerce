import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR } from '@indiabizz/business-logic';
import { PAYMENT_MORE_VERIFICATION_REASONS, type Order } from '@indiabizz/shared-types';
import { GoldButton } from '@/components/UIPrimitives';
import { ZoomImageModal } from '@/components/ZoomImageModal';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobilePaymentVerifyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [bankConfirmed, setBankConfirmed] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const client = new IndiabizzApiClient(getMobileSupabase());
    const detail = await client.getOrderDetail(id);
    setOrder(detail);
    const latest = detail?.payment_submissions?.slice().sort((a, b) => b.submission_sequence - a.submission_sequence)[0];
    if (latest) {
      setSignedUrl(await client.createSignedUrl('payment-proofs', latest.screenshot_path, 300));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!order) {
    return (
      <View style={[commonStyles.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: COLORS.secondaryText }}>Loading submission...</Text>
      </View>
    );
  }

  const latest = order.payment_submissions?.slice().sort((a, b) => b.submission_sequence - a.submission_sequence)[0];
  if (!latest) {
    return (
      <View style={[commonStyles.screen, { justifyContent: 'center', alignItems: 'center', padding: 20 }]}>
        <Text style={{ color: COLORS.secondaryText }}>No payment submission found for this order.</Text>
      </View>
    );
  }

  const client = new IndiabizzApiClient(getMobileSupabase());

  async function approve() {
    if (!bankConfirmed) {
      Alert.alert('Bank Credit Required', 'Confirm actual bank account credit before approving payment.');
      return;
    }
    setBusy(true);
    try {
      await client.verifyPaymentAndCommitStock({
        orderId: order!.id,
        submissionId: latest!.id,
        bankCreditConfirmed: true,
        verifiedUtr: latest!.utr_number,
        verifiedAmountPaise: latest!.paid_amount_paise,
        source: 'seller_mobile',
      });
      Alert.alert('Verified', 'Payment verified & moved to Ready to Dispatch.');
      router.replace('/(tabs)/verify');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  }

  async function issue(decision: 'NEED_MORE_VERIFICATION' | 'REJECTED') {
    if (!reason.trim()) {
      Alert.alert('Reason Required', 'Please select or enter a reason.');
      return;
    }
    setBusy(true);
    try {
      await client.reviewPaymentIssue({
        orderId: order!.id,
        submissionId: latest!.id,
        decision,
        reason: reason.trim(),
        source: 'seller_mobile',
      });
      Alert.alert('Updated', 'Customer has been notified.');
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
        <Text style={styles.text}>Expected: {formatINR(latest.expected_amount_paise)}</Text>
        <Text style={styles.gold}>Reported Paid: {formatINR(latest.paid_amount_paise)}</Text>
        <Text style={styles.text}>UTR: {latest.utr_number}</Text>
        <Text style={styles.text}>Payer: {latest.payer_name} ({latest.payment_app})</Text>
        <Text style={styles.text}>Date/Time: {latest.payment_date} {latest.payment_time}</Text>
        {latest.warning_flags.length > 0 && (
          <Text style={styles.warn}>Flags: {latest.warning_flags.join(', ')}</Text>
        )}
      </View>

      {signedUrl && (
        <Pressable onPress={() => setZoomOpen(true)} style={commonStyles.card}>
          <Image source={{ uri: signedUrl }} style={{ height: 240, width: '100%' }} resizeMode="contain" />
          <Text style={styles.tapZoom}>Tap screenshot for fullscreen &amp; pinch-to-zoom</Text>
        </Pressable>
      )}

      <View style={commonStyles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Switch value={bankConfirmed} onValueChange={setBankConfirmed} thumbColor={COLORS.primaryGold} />
          <Text style={{ color: COLORS.primaryText, fontSize: 12, flex: 1 }}>
            I confirm {formatINR(latest.paid_amount_paise)} is credited to the business bank account.
          </Text>
        </View>
        <GoldButton title="Verify Payment & Ready to Dispatch" onPress={() => void approve()} loading={busy} variant="success" style={{ marginTop: 12 }} />
      </View>

      <View style={[commonStyles.card, { gap: 8 }]}>
        <Text style={{ color: COLORS.primaryGold, fontSize: 12, fontWeight: '700' }}>Issue / Rejection Reason</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {PAYMENT_MORE_VERIFICATION_REASONS.map((r) => (
            <Pressable key={r} onPress={() => setReason(r)} style={[styles.chip, reason === r && { borderColor: COLORS.primaryGold }]}>
              <Text style={{ color: COLORS.primaryText, fontSize: 11 }}>{r}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={commonStyles.input}
          placeholder="Or custom reason..."
          placeholderTextColor={COLORS.secondaryText}
          value={reason}
          onChangeText={setReason}
        />
        <GoldButton title="Need More Verification" onPress={() => void issue('NEED_MORE_VERIFICATION')} loading={busy} variant="outline" />
        <GoldButton title="Reject Payment Proof" onPress={() => void issue('REJECTED')} loading={busy} variant="danger" />
      </View>

      <ZoomImageModal uri={signedUrl} visible={zoomOpen} onClose={() => setZoomOpen(false)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  orderNum: { color: COLORS.primaryGold, fontSize: 17, fontWeight: '700', marginBottom: 4 },
  text: { color: COLORS.primaryText, fontSize: 13, marginTop: 2 },
  gold: { color: COLORS.primaryGold, fontSize: 14, fontWeight: '700', marginTop: 2 },
  warn: { color: COLORS.warning, fontSize: 12, fontWeight: '700', marginTop: 8 },
  tapZoom: { color: COLORS.primaryGold, fontSize: 11, textAlign: 'center', marginTop: 6 },
  chip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 },
});
