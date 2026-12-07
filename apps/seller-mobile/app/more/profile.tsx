import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileSellerProfileScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    void new IndiabizzApiClient(getMobileSupabase()).getCurrentUserWithRole().then((me) => {
      setEmail(me.email || '');
      setName(me.profile?.full_name || 'Seller Administrator');
    });
  }, []);

  async function logout() {
    await getMobileSupabase().auth.signOut();
    router.replace('/login');
  }

  return (
    <View style={[commonStyles.screen, { padding: 14, gap: 14 }]}>
      <View style={commonStyles.card}>
        <Text style={styles.title}>{name}</Text>
        <Text style={styles.sub}>{email}</Text>
        <Text style={styles.role}>Role: Seller Administrator (Shared Web & Android Account)</Text>
      </View>
      <GoldButton title="Logout Securely" variant="danger" onPress={() => void logout()} />
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: COLORS.primaryText, fontSize: 17, fontWeight: '700' },
  sub: { color: COLORS.secondaryText, fontSize: 13, marginTop: 4 },
  role: { color: COLORS.primaryGold, fontSize: 12, marginTop: 8, fontWeight: '600' },
});
