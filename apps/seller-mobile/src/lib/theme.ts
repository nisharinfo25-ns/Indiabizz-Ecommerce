import { INDIABIZZ_COLORS } from '@indiabizz/shared-types';
import { StyleSheet } from 'react-native';

export const COLORS = INDIABIZZ_COLORS;

export const commonStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.mainBg,
  },
  card: {
    backgroundColor: COLORS.cardBg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  input: {
    backgroundColor: COLORS.secondaryBg,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.primaryText,
    fontSize: 14,
  },
  title: {
    color: COLORS.primaryText,
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    color: COLORS.secondaryText,
    fontSize: 12,
  },
});
