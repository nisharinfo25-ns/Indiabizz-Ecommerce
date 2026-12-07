import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Profile } from '@indiabizz/shared-types';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileCustomersScreen() {
  const [customers, setCustomers] = useState<Profile[]>([]);

  useEffect(() => {
    void getMobileSupabase()
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(60)
      .then(({ data }) => setCustomers((data ?? []) as Profile[]));
  }, []);

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 10 }}>
      {customers.map((c) => (
        <View key={c.id} style={commonStyles.card}>
          <Text style={styles.name}>{c.full_name || 'Customer'}</Text>
          <Text style={styles.sub}>{c.email}</Text>
          {c.phone && <Text style={styles.sub}>{c.phone}</Text>}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  name: { color: COLORS.primaryText, fontSize: 14, fontWeight: '700' },
  sub: { color: COLORS.secondaryText, fontSize: 12, marginTop: 2 },
});
