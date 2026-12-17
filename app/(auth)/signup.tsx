import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../src/stores/authStore';
import AuthInput from '../../src/components/AuthInput';
import AuthScreen from '../../src/components/AuthScreen';

export default function SignupScreen() {
  const router = useRouter();
  const signUp = useAuthStore((s) => s.signUp);
  const error = useAuthStore((s) => s.error);
  const loading = useAuthStore((s) => s.loading);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSignUp = async () => {
    if (!displayName.trim() || !email.trim() || !password) return;
    try {
      await signUp(displayName, email, password);
    } catch {
      // error is displayed via store state
    }
  };

  return (
    <AuthScreen
      mode="signup"
      error={error}
      disabled={!displayName.trim() || !email.trim() || !password}
      loading={loading}
      onSubmit={handleSignUp}
      onSwitch={() => router.replace('/(auth)/login')}
    >
      <AuthInput
        icon="person-outline"
        label="Display name"
        placeholder="Choose a name"
        autoComplete="nickname"
        onChangeText={setDisplayName}
        value={displayName}
      />
      <AuthInput
        icon="mail-outline"
        label="Email"
        placeholder="you@example.com"
        keyboardType="email-address"
        autoComplete="email"
        onChangeText={setEmail}
        value={email}
      />
      <AuthInput
        icon="lock-outline"
        label="Password"
        placeholder="Create a password"
        secureTextEntry
        autoComplete="new-password"
        returnKeyType="done"
        onChangeText={setPassword}
        value={password}
      />
    </AuthScreen>
  );
}
