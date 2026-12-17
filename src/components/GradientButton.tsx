import React from 'react';
import { StyleSheet, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Fonts, FontSizes } from '../theme';

interface GradientButtonProps {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  loading?: boolean;
}

export default function GradientButton({
  label, onPress, secondary, disabled = false, loading = false,
}: GradientButtonProps) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled || loading}
    >
      <LinearGradient
        colors={disabled ? ['#384E67', '#384E67'] : secondary ? ['#112E49', '#112E49'] : ['#56F2B5', '#23D79C']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.gradient, secondary && styles.outline]}
      >
        {loading ? (
          <ActivityIndicator color={disabled || secondary ? Colors.white : Colors.backgroundDark} />
        ) : (
          <Text style={[styles.label, secondary && styles.secondary, disabled && styles.disabled]}>{label}</Text>
        )}
      </LinearGradient>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  gradient: {
    minHeight: 54,
    paddingVertical: 10,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  outline: { borderColor: '#A8C8E4', borderWidth: 1.5 },
  label: {
    fontSize: FontSizes.xxl,
    fontFamily: Fonts.vanguardBold,
    textTransform: 'uppercase',
    color: Colors.backgroundDark,
    letterSpacing: 1.5,
    textAlign: 'center',
  },
  secondary: { color: Colors.white },
  disabled: { color: '#E4EBF4' },
});
