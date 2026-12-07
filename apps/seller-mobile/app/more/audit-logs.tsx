import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { formatISTDateTime } from '@indiabizz/business-logic';
import type { AuditLog } from '@indiabizz/shared-types';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileAuditLogsScreen() {
  const [logs, setLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    void new IndiabizzApiClient(getMobileSupabase()).listAuditLogs(1, 50).then((r) => setLogs(r.items));
  }, []);

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 8 }}>
      {logs.map((l) => (
        <View key={l.id} style={commonStyles.card}>
          <Text style={styles.action}>{l.action}</Text>
          <Text style={styles.sub}>{l.entity_type}: {l.entity_id} &bull; {l.source_interface}</Text>
          <Text style={styles.time}>{formatISTDateTime(l.created_at)}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  action: { color: COLORS.primaryGold, fontSize: 13, fontWeight: '700' },
  sub: { color: COLORS.primaryText, fontSize: 12, marginTop: 2 },
  time: { color: COLORS.secondaryText, fontSize: 11, marginTop: 2 },
});
