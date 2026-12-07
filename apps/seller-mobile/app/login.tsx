import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { IndiabizzApiClient } from '@indiabizz/api-client';
import { loginSchema } from '@indiabizz/validation';
import { GoldButton } from '@/components/UIPrimitives';
import { getMobileSupabase, isMobileBackendConfigured } from '@/lib/supabase';
import { COLORS, commonStyles } from '@/lib/theme';

export default function SellerMobileLoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onLogin() {
    setError(null);
    if (!isMobileBackendConfigured()) {
      setError('Production Supabase URL and Anon Key are not configured in build environment.');
      return;
    }

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Enter valid seller credentials.');
      return;
    }

    setBusy(true);
    try {
      const supabase = getMobileSupabase();
      const { error: authErr } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (authErr) throw authErr;

      const me = await new IndiabizzApiClient(supabase).getCurrentUserWithRole();
      if (!me.isSeller) {
        await supabase.auth.signOut();
        throw new Error('Seller administrator privileges are required.');
      }

      const { data: factors } = await supabase.auth.mfa.listFactors();
      const verified = (factors?.totp ?? []).find((f) => f.status === 'verified');
      if (verified) {
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal?.currentLevel !== 'aal2') {
          setMfaFactorId(verified.id);
          setBusy(false);
          return;
        }
      }

      router.replace('/(tabs)/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function onVerifyMfa() {
    if (!mfaFactorId) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = getMobileSupabase();
      const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: mfaFactorId });
      if (chErr) throw chErr;
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: ch.id,
        code: totpCode.trim(),
      });
      if (verErr) throw verErr;
      router.replace('/(tabs)/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid authenticator code.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Image source={require('../assets/logo.png')} style={styles.logo} resizeMode="contain" />
        <Text style={styles.heading}>INDIABIZZ Seller</Text>
        <Text style={styles.sub}>Authorized Seller Administration Only</Text>

        <View style={[commonStyles.card, styles.card]}>
          {!mfaFactorId ? (
            <>
              <Text style={styles.label}>Seller Email</Text>
              <TextInput
                style={commonStyles.input}
                placeholder="seller@indiabizz.in"
                placeholderTextColor={COLORS.secondaryText}
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />

              <Text style={[styles.label, { marginTop: 12 }]}>Password</Text>
              <TextInput
                style={commonStyles.input}
                placeholder="Enter password"
                placeholderTextColor={COLORS.secondaryText}
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />

              {error && <Text style={styles.err}>{error}</Text>}
              <GoldButton
                title="Sign In"
                onPress={() => void onLogin()}
                loading={busy}
                style={{ marginTop: 18 }}
              />
            </>
          ) : (
            <>
              <Text style={styles.label}>6-Digit Authenticator Code (MFA)</Text>
              <TextInput
                style={[commonStyles.input, { textAlign: 'center', fontSize: 18, letterSpacing: 4 }]}
                placeholder="123456"
                placeholderTextColor={COLORS.secondaryText}
                keyboardType="number-pad"
                maxLength={6}
                value={totpCode}
                onChangeText={setTotpCode}
              />
              {error && <Text style={styles.err}>{error}</Text>}
              <GoldButton
                title="Verify & Enter Dashboard"
                onPress={() => void onVerifyMfa()}
                loading={busy}
                style={{ marginTop: 18 }}
              />
            </>
          )}
        </View>

        <Text style={styles.credit}>Developed by Code &amp; Construct</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.mainBg },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  logo: { width: 200, height: 90, alignSelf: 'center' },
  heading: { color: COLORS.primaryText, fontSize: 22, fontWeight: '700', textAlign: 'center', marginTop: 10 },
  sub: { color: COLORS.primaryGold, fontSize: 12, textAlign: 'center', marginTop: 4, marginBottom: 20 },
  card: { padding: 18 },
  label: { color: COLORS.secondaryText, fontSize: 12, marginBottom: 6 },
  err: { color: COLORS.error, fontSize: 12, marginTop: 10 },
  credit: { color: COLORS.secondaryText, fontSize: 11, textAlign: 'center', marginTop: 24 },
});
