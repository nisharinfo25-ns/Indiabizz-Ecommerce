import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatINR } from '@indiabizz/business-logic';
import type { Coupon } from '@indiabizz/shared-types';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileCouponsScreen() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [code, setCode] = useState('');
  const [pct, setPct] = useState('10');

  async function load() {
    setCoupons(await new IndiabizzApiClient(getMobileSupabase()).listCoupons());
  }

  useEffect(() => {
    void load();
  }, []);

  async function add() {
    if (!code.trim()) return;
    const { error } = await getMobileSupabase().from('coupons').insert({
      code: code.trim().toUpperCase(),
      discount_type: 'PERCENTAGE',
      discount_value: Number(pct || 10),
      is_active: true,
    });
    if (error) Alert.alert('Error', error.message);
    else {
      setCode('');
      void load();
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 10 }}>
      <View style={[commonStyles.card, { gap: 8 }]}>
        <TextInput style={commonStyles.input} placeholder="Coupon Code" placeholderTextColor={COLORS.secondaryText} autoCapitalize="characters" value={code} onChangeText={setCode} />
        <TextInput style={commonStyles.input} placeholder="Discount %" placeholderTextColor={COLORS.secondaryText} keyboardType="number-pad" value={pct} onChangeText={setPct} />
        <GoldButton title="Create % Coupon" onPress={() => void add()} />
      </View>
      {coupons.map((c) => (
        <View key={c.id} style={commonStyles.card}>
          <Text style={styles.code}>{c.code}</Text>
          <Text style={styles.sub}>
            {c.discount_type === 'PERCENTAGE' ? `${c.discount_value}%` : formatINR(c.discount_value)} &bull; Used: {c.used_count} &bull; {c.is_active ? 'Active' : 'Disabled'}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  code: { color: COLORS.primaryGold, fontWeight: '700', fontSize: 15 },
  sub: { color: COLORS.secondaryText, fontSize: 12, marginTop: 2 },
});
