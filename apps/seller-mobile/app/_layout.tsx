import 'react-native-gesture-handler';
import React, { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { COLORS } from '@/lib/theme';
import { NetworkBanner } from '@/components/NetworkBanner';

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) {
        router.back();
        return true;
      }
      // If on nested tab screen other than dashboard, let default or navigate to dashboard
      const segs = segments as string[];
      if (segs[0] === '(tabs)' && segs[1] !== 'dashboard') {
        router.replace('/(tabs)/dashboard');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [router, segments]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.mainBg }}>
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor={COLORS.mainBg} />
        <NetworkBanner />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: COLORS.secondaryBg },
            headerTintColor: COLORS.primaryGold,
            headerTitleStyle: { color: COLORS.primaryText, fontWeight: '700' },
            contentStyle: { backgroundColor: COLORS.mainBg },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="orders/[id]" options={{ title: 'Order Details' }} />
          <Stack.Screen name="orders/dispatch/[id]" options={{ title: 'Dispatch Order' }} />
          <Stack.Screen name="verify/payment/[id]" options={{ title: 'Verify Payment' }} />
          <Stack.Screen name="verify/delivery/[id]" options={{ title: 'Verify Delivery' }} />
          <Stack.Screen name="products/add" options={{ title: 'Add Product' }} />
          <Stack.Screen name="products/[id]" options={{ title: 'Edit Product' }} />
          <Stack.Screen name="more/categories" options={{ title: 'Categories' }} />
          <Stack.Screen name="more/inventory" options={{ title: 'Inventory' }} />
          <Stack.Screen name="more/ready-to-dispatch" options={{ title: 'Ready to Dispatch' }} />
          <Stack.Screen name="more/shipments" options={{ title: 'Shipments' }} />
          <Stack.Screen name="more/customers" options={{ title: 'Customers' }} />
          <Stack.Screen name="more/coupons" options={{ title: 'Coupons' }} />
          <Stack.Screen name="more/banners" options={{ title: 'Banners' }} />
          <Stack.Screen name="more/reports" options={{ title: 'Reports & PDF' }} />
          <Stack.Screen name="more/notifications" options={{ title: 'Notifications' }} />
          <Stack.Screen name="more/settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="more/audit-logs" options={{ title: 'Audit Logs' }} />
          <Stack.Screen name="more/profile" options={{ title: 'Seller Profile' }} />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
