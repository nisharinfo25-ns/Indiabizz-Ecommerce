import React, { useEffect } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { getMobileSupabase, isMobileBackendConfigured } from '@/lib/supabase';
import { COLORS } from '@/lib/theme';

void SplashScreen.preventAutoHideAsync();

export default function BrandedSplashGate() {
  const router = useRouter();

  useEffect(() => {
    let mounted = true;
    async function bootstrap() {
      try {
        if (!isMobileBackendConfigured()) {
          router.replace('/login');
          return;
        }
        const supabase = getMobileSupabase();
        const me = await new IndiabizzApiClient(supabase).getCurrentUserWithRole();
        if (!mounted) return;
        if (me.userId && me.isSeller) {
          router.replace('/(tabs)/dashboard');
        } else {
          router.replace('/login');
        }
      } catch {
        if (mounted) router.replace('/login');
      } finally {
        await SplashScreen.hideAsync().catch(() => undefined);
      }
    }
    void bootstrap();
    return () => {
      mounted = false;
    };
  }, [router]);

  return (
    <View style={styles.container}>
      <Image source={require('../assets/logo.png')} style={styles.logo} resizeMode="contain" />
      <Text style={styles.badge}>INDIABIZZ SELLER</Text>
      <ActivityIndicator color={COLORS.primaryGold} size="large" style={{ marginTop: 24 }} />
      <Text style={styles.footer}>Developed by Code &amp; Construct</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.mainBg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  logo: {
    width: 240,
    height: 120,
  },
  badge: {
    marginTop: 12,
    color: COLORS.primaryGold,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 2,
  },
  footer: {
    position: 'absolute',
    bottom: 32,
    color: COLORS.secondaryText,
    fontSize: 12,
  },
});
