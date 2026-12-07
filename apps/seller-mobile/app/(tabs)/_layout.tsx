import React, { useEffect, useState } from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { getMobileSupabase } from '@/lib/supabase';
import { COLORS } from '@/lib/theme';

export default function SellerTabsLayout() {
  const [verifyBadge, setVerifyBadge] = useState(0);

  useEffect(() => {
    const supabase = getMobileSupabase();
    const client = new IndiabizzApiClient(supabase);

    async function loadBadge() {
      try {
        const m = await client.getSellerDashboardMetrics();
        setVerifyBadge(
          m.payment_verification_pending +
            m.additional_payment_verification_required +
            m.delivery_verification_pending +
            m.additional_delivery_verification_required
        );
      } catch {
        // ignore if unauthenticated
      }
    }

    void loadBadge();
    return client.subscribeOrdersAndNotifications('mobile-tab-badge', () => void loadBadge());
  }, []);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: COLORS.secondaryBg },
        headerTintColor: COLORS.primaryText,
        tabBarStyle: {
          backgroundColor: COLORS.secondaryBg,
          borderTopColor: COLORS.border,
          height: 62,
          paddingBottom: 6,
          paddingTop: 6,
        },
        tabBarActiveTintColor: COLORS.primaryGold,
        tabBarInactiveTintColor: COLORS.secondaryText,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color, size }) => <Ionicons name="grid-outline" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
          tabBarIcon: ({ color, size }) => <Ionicons name="receipt-outline" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="verify"
        options={{
          title: 'Verify',
          tabBarBadge: verifyBadge > 0 ? verifyBadge : undefined,
          tabBarBadgeStyle: { backgroundColor: COLORS.primaryGold, color: '#080808', fontSize: 10 },
          tabBarIcon: ({ color, size }) => <Ionicons name="shield-checkmark-outline" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="products"
        options={{
          title: 'Products',
          tabBarIcon: ({ color, size }) => <Ionicons name="cube-outline" size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => <Ionicons name="apps-outline" size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
