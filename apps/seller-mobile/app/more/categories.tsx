import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { slugify } from '@indiabizz/business-logic';
import type { Category } from '@indiabizz/shared-types';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileCategoriesScreen() {
  const [cats, setCats] = useState<Category[]>([]);
  const [name, setName] = useState('');

  async function load() {
    setCats(await new IndiabizzApiClient(getMobileSupabase()).listCategories(true));
  }

  useEffect(() => {
    void load();
  }, []);

  async function add() {
    if (!name.trim()) return;
    const { error } = await getMobileSupabase().from('categories').insert({
      name: name.trim(),
      slug: slugify(name),
      is_active: true,
    });
    if (error) Alert.alert('Error', error.message);
    else {
      setName('');
      void load();
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 10 }}>
      <View style={[commonStyles.card, { gap: 8 }]}>
        <TextInput style={commonStyles.input} placeholder="New category name" placeholderTextColor={COLORS.secondaryText} value={name} onChangeText={setName} />
        <GoldButton title="Add Category" onPress={() => void add()} />
      </View>
      {cats.map((c) => (
        <View key={c.id} style={commonStyles.card}>
          <Text style={styles.title}>{c.name}</Text>
          <Text style={styles.sub}>{c.slug} &bull; {c.is_active ? 'Active' : 'Inactive'}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { color: COLORS.primaryText, fontSize: 14, fontWeight: '700' },
  sub: { color: COLORS.secondaryText, fontSize: 12, marginTop: 2 },
});
