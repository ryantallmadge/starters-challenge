import React from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Colors, Fonts, FontSizes } from '../theme';
import FloatingAvatarMarquee from './FloatingAvatarMarquee';
import GradientButton from './GradientButton';

interface AuthScreenProps {
  mode: 'login' | 'signup';
  children: React.ReactNode;
  error: string | null;
  disabled: boolean;
  loading?: boolean;
  onSubmit: () => void;
  onSwitch: () => void;
}

export default function AuthScreen({
  mode, children, error, disabled, loading, onSubmit, onSwitch,
}: AuthScreenProps) {
  const router = useRouter();
  const signingUp = mode === 'signup';

  return (
    <LinearGradient
      colors={[signingUp ? '#104897' : '#07584F', '#0B233D', '#07192A']}
      locations={[0, 0.52, 1]}
      style={styles.fill}
    >
      <StatusBar style="light" />
      <FloatingAvatarMarquee opacity={0.09} />
      <SafeAreaView style={styles.fill}>
        <TouchableOpacity
          accessibilityRole="button"
          style={styles.lobbyLink}
          onPress={() => router.dismissTo('/(app)/(tabs)')}
        >
          <MaterialIcons name="arrow-back" size={20} color={Colors.white} />
          <Text style={styles.lobbyLabel}>Back to lobby</Text>
        </TouchableOpacity>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <View style={styles.form}>
              <Image
                accessibilityLabel="Starters Challenge"
                source={require('../../assets/images/starterslogo.png')}
                style={[styles.logo, signingUp && styles.compactLogo]}
              />
              <Text accessibilityRole="header" style={styles.heading}>
                {signingUp ? 'JOIN THE DRAFT' : 'DRAFT. COMPETE. WIN.'}
              </Text>
              <View style={styles.fields}>{children}</View>
              {error ? (
                <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
              ) : null}
              <GradientButton
                label={signingUp ? 'Sign Up' : 'Sign In'}
                onPress={onSubmit}
                disabled={disabled}
                loading={loading}
              />
              <Text style={styles.prompt}>
                {signingUp ? 'Already have an account?' : "Don’t have an account?"}
              </Text>
              <GradientButton
                secondary
                label={signingUp ? 'Return to Sign In' : 'Create Account'}
                onPress={onSwitch}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lobbyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 24,
    gap: 8,
  },
  lobbyLabel: { fontFamily: Fonts.robotoCondensedBold, color: Colors.white, fontSize: FontSizes.base },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 20,
  },
  form: { width: '100%', maxWidth: 440 },
  logo: {
    width: 200,
    height: 154,
    resizeMode: 'contain',
    alignSelf: 'center',
  },
  compactLogo: { width: 156, height: 120 },
  heading: {
    fontFamily: Fonts.vanguardExtraBold,
    fontSize: FontSizes.title,
    letterSpacing: 3,
    color: Colors.white,
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 22,
  },
  fields: { gap: 14, marginBottom: 22 },
  prompt: {
    fontFamily: Fonts.robotoCondensedRegular,
    fontSize: FontSizes.base,
    textAlign: 'center',
    color: '#E3EEFF',
    marginTop: 22,
    marginBottom: 10,
  },
  error: {
    backgroundColor: '#FFE6E7',
    color: '#801729',
    fontFamily: Fonts.robotoCondensedBold,
    fontSize: FontSizes.base,
    padding: 12,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16,
  },
});
