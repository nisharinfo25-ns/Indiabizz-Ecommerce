import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { ORDER_STATUS_META } from '@indiabizz/business-logic';
import type { OrderStatus } from '@indiabizz/shared-types';
import { COLORS } from '@/lib/theme';

export function GoldButton({
  title,
  onPress,
  loading,
  disabled,
  variant = 'gold',
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'gold' | 'outline' | 'danger' | 'success';
  style?: ViewStyle;
}) {
  const bg =
    variant === 'gold'
      ? COLORS.primaryGold
      : variant === 'danger'
        ? COLORS.error
        : variant === 'success'
          ? COLORS.success
          : 'transparent';
  const textColor =
    variant === 'gold' || variant === 'success'
      ? '#080808'
      : variant === 'danger'
        ? '#FFFFFF'
        : COLORS.primaryGold;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        {
          backgroundColor: bg,
          borderColor: variant === 'outline' ? COLORS.primaryGold : 'transparent',
          borderWidth: variant === 'outline' ? 1 : 0,
          opacity: disabled || loading ? 0.55 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <Text style={[styles.buttonText, { color: textColor }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function StatusPill({ status }: { status: OrderStatus }) {
  const meta = ORDER_STATUS_META[status];
  const color =
    meta.tone === 'success'
      ? COLORS.success
      : meta.tone === 'error'
        ? COLORS.error
        : meta.tone === 'warning'
          ? COLORS.warning
          : meta.tone === 'info'
            ? COLORS.info
            : COLORS.primaryGold;

  return (
    <View style={[styles.pill, { borderColor: color }]}>
      <Text style={[styles.pillText, { color }]}>{meta.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  pill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  pillText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
