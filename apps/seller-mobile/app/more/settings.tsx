import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { GoldButton } from '@/components/UIPrimitives';
import { API_BASE_URL, getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileSettingsScreen() {
  const [upiId, setUpiId] = useState('');
  const [holder, setHolder] = useState('INDIABIZZ');
  const [hours, setHours] = useState('24');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void new IndiabizzApiClient(getMobileSupabase()).getPaymentSettings().then((ps) => {
      if (ps) {
        setUpiId(ps.upi_id);
        setHolder(ps.account_holder_name);
        setHours(String(ps.payment_validity_hours));
        setInstructions(ps.payment_instructions);
      }
    });
  }, []);

  async function saveUpi() {
    setBusy(true);
    try {
      const { data: { session } } = await getMobileSupabase().auth.getSession();
      const res = await fetch(`${API_BASE_URL}/api/seller/settings`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({
          target: 'payment',
          source: 'seller_mobile',
          data: {
            upi_id: upiId.trim(),
            account_holder_name: holder.trim(),
            payment_instructions: instructions.trim(),
            payment_validity_hours: Number(hours || 24),
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Unable to update UPI settings.');
      Alert.alert('Saved', 'UPI payment settings updated.');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 12 }}>
      <View style={[commonStyles.card, { gap: 10 }]}>
        <Text style={styles.heading}>Business UPI Payment Settings</Text>
        <TextInput style={commonStyles.input} placeholder="UPI ID" placeholderTextColor={COLORS.secondaryText} value={upiId} onChangeText={setUpiId} />
        <TextInput style={commonStyles.input} placeholder="Account Holder Name" placeholderTextColor={COLORS.secondaryText} value={holder} onChangeText={setHolder} />
        <TextInput style={commonStyles.input} placeholder="Validity Hours" keyboardType="number-pad" value={hours} onChangeText={setHours} />
        <TextInput style={commonStyles.input} placeholder="Payment Instructions" multiline value={instructions} onChangeText={setInstructions} />
        <GoldButton title="Update UPI Settings" onPress={() => void saveUpi()} loading={busy} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heading: { color: COLORS.primaryGold, fontSize: 14, fontWeight: '700' },
});
