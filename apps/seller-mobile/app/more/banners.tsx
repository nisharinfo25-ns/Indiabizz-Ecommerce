import React, { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import type { Banner } from '@indiabizz/shared-types';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileBannersScreen() {
  const [banners, setBanners] = useState<Banner[]>([]);

  useEffect(() => {
    void new IndiabizzApiClient(getMobileSupabase()).listBanners(true).then(setBanners);
  }, []);

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 10 }}>
      {banners.length === 0 ? (
        <Text style={{ color: COLORS.secondaryText, textAlign: 'center', marginTop: 30 }}>No banners configured.</Text>
      ) : (
        banners.map((b) => (
          <View key={b.id} style={commonStyles.card}>
            <Image source={{ uri: b.image_url }} style={{ height: 130, borderRadius: 8, marginBottom: 8 }} />
            <Text style={styles.title}>{b.title}</Text>
            <Text style={styles.sub}>{b.subtitle || b.target_url} &bull; {b.is_active ? 'Active' : 'Disabled'}</Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { color: COLORS.primaryText, fontWeight: '700', fontSize: 14 },
  sub: { color: COLORS.secondaryText, fontSize: 12, marginTop: 2 },
});
