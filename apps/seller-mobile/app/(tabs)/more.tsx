import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

const MORE_ROUTES = [
  { label: 'Ready to Dispatch', route: '/more/ready-to-dispatch' },
  { label: 'Shipments', route: '/more/shipments' },
  { label: 'Categories', route: '/more/categories' },
  { label: 'Inventory Management', route: '/more/inventory' },
  { label: 'Customers', route: '/more/customers' },
  { label: 'Coupons', route: '/more/coupons' },
  { label: 'Banners', route: '/more/banners' },
  { label: 'Reports & PDF Share', route: '/more/reports' },
  { label: 'Notifications', route: '/more/notifications' },
  { label: 'Settings (Store & UPI)', route: '/more/settings' },
  { label: 'Audit Logs', route: '/more/audit-logs' },
  { label: 'Seller Profile', route: '/more/profile' },
] as const;

export default function MobileMoreScreen() {
  const router = useRouter();

  async function logout() {
    await getMobileSupabase().auth.signOut();
    router.replace('/login');
  }

  return (
    <ScrollView style={commonStyles.screen} contentContainerStyle={{ padding: 14, paddingBottom: 32 }}>
      {MORE_ROUTES.map((item) => (
        <Pressable
          key={item.route}
          onPress={() => router.push(item.route as never)}
          style={[commonStyles.card, styles.item]}
        >
          <Text style={styles.label}>{item.label}</Text>
          <Text style={styles.arrow}>&rsaquo;</Text>
        </Pressable>
      ))}
      <GoldButton
        title="Logout"
        variant="danger"
        onPress={() => void logout()}
        style={{ marginTop: 12 }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  label: { color: COLORS.primaryText, fontSize: 14, fontWeight: '600' },
  arrow: { color: COLORS.primaryGold, fontSize: 20, fontWeight: '700' },
});
