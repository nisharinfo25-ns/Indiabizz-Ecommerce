import React, { useEffect, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { rupeesToPaise, slugify } from '@indiabizz/business-logic';
import type { Category } from '@indiabizz/shared-types';
import { GoldButton } from '@/components/UIPrimitives';
import { API_BASE_URL, getMobileSupabase, uploadPrivateImageFromUri } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function MobileAddProductScreen() {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [sku, setSku] = useState('');
  const [mrp, setMrp] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('10');
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void new IndiabizzApiClient(getMobileSupabase()).listCategories(true).then((cats) => {
      setCategories(cats);
      if (cats[0]) setCategoryId(cats[0].id);
    });
  }, []);

  async function pickPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 });
    if (!res.canceled && res.assets[0]) setLocalUri(res.assets[0].uri);
  }

  async function save() {
    if (!categoryId || !name.trim() || !brand.trim() || !sku.trim() || !mrp || !price) {
      Alert.alert('Missing Fields', 'Fill all required product fields.');
      return;
    }
    setBusy(true);
    try {
      const images: Array<{ storagePath: string; publicUrl: string }> = [];
      if (localUri) {
        const up = await uploadPrivateImageFromUri('product-images', localUri, true);
        if (up.publicUrl) images.push({ storagePath: up.path, publicUrl: up.publicUrl });
      }
      const { data: { session } } = await getMobileSupabase().auth.getSession();
      const res = await fetch(`${API_BASE_URL}/api/seller/products`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token ?? ''}`,
        },
        body: JSON.stringify({
          category_id: categoryId,
          name: name.trim(),
          slug: `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`,
          brand: brand.trim(),
          images,
          source: 'seller_mobile',
          variants: [
            {
              sku: sku.trim(),
              mrp_paise: rupeesToPaise(mrp),
              selling_price_paise: rupeesToPaise(price),
              physical_stock: Number(stock || 0),
              low_stock_threshold: 5,
              is_active: true,
              attributes: {},
            },
          ],
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create product.');
      Alert.alert('Saved', 'Product created.');
      router.back();
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, gap: 10 }}>
      <Text style={styles.label}>Category ({categories.find((c) => c.id === categoryId)?.name || 'Select'})</Text>
      <TextInput style={commonStyles.input} placeholder="Product Name" placeholderTextColor={COLORS.secondaryText} value={name} onChangeText={setName} />
      <TextInput style={commonStyles.input} placeholder="Brand" placeholderTextColor={COLORS.secondaryText} value={brand} onChangeText={setBrand} />
      <TextInput style={commonStyles.input} placeholder="Unique SKU" placeholderTextColor={COLORS.secondaryText} value={sku} onChangeText={setSku} />
      <TextInput style={commonStyles.input} placeholder="MRP (INR)" placeholderTextColor={COLORS.secondaryText} keyboardType="numeric" value={mrp} onChangeText={setMrp} />
      <TextInput style={commonStyles.input} placeholder="Selling Price (INR)" placeholderTextColor={COLORS.secondaryText} keyboardType="numeric" value={price} onChangeText={setPrice} />
      <TextInput style={commonStyles.input} placeholder="Initial Stock" placeholderTextColor={COLORS.secondaryText} keyboardType="number-pad" value={stock} onChangeText={setStock} />
      <GoldButton title="Select Product Image" variant="outline" onPress={() => void pickPhoto()} />
      {localUri && <Image source={{ uri: localUri }} style={{ height: 140, borderRadius: 10 }} />}
      <GoldButton title="Create Product" onPress={() => void save()} loading={busy} style={{ marginTop: 8 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  label: { color: COLORS.primaryGold, fontSize: 12, fontWeight: '600' },
});
