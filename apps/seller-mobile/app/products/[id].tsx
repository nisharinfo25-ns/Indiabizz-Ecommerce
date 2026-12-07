import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileEditProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getMobileSupabase()
      .from('products')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setName(data.name);
          setBrand(data.brand);
          setIsActive(data.is_active);
        }
      });
  }, [id]);

  async function save() {
    setBusy(true);
    const { error } = await getMobileSupabase()
      .from('products')
      .update({ name: name.trim(), brand: brand.trim(), is_active: isActive })
      .eq('id', id);
    setBusy(false);
    if (error) Alert.alert('Error', error.message);
    else {
      Alert.alert('Updated', 'Product updated.');
      router.back();
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 12 }}>
      <TextInput style={commonStyles.input} value={name} onChangeText={setName} placeholder="Product Name" />
      <TextInput style={commonStyles.input} value={brand} onChangeText={setBrand} placeholder="Brand" />
      <View style={[commonStyles.card, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
        <Text style={{ color: COLORS.primaryText }}>Active in Storefront</Text>
        <Switch value={isActive} onValueChange={setIsActive} thumbColor={COLORS.primaryGold} />
      </View>
      <GoldButton title="Save Changes" onPress={() => void save()} loading={busy} />
    </ScrollView>
  );
}
