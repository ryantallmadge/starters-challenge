import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../src/stores/authStore';
import FullLoading from '../../src/components/FullLoading';
import AuthInput from '../../src/components/AuthInput';
import AuthScreen from '../../src/components/AuthScreen';

export default function LoginScreen() {
  const router = useRouter();
  const signIn = useAuthStore((s) => s.signIn);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    if (!email || !password) return;
    setLoading(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (e: any) {
      setError(e.message);
      setLoading(false);
    }
  };

  if (loading) return <FullLoading />;

  return (
    <AuthScreen
      mode="login"
      error={error}
      disabled={!email || !password}
      onSubmit={handleSignIn}
      onSwitch={() => router.replace('/(auth)/signup')}
    >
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
        placeholder="Enter your password"
        secureTextEntry
        autoComplete="current-password"
        returnKeyType="done"
        onChangeText={setPassword}
        value={password}
      />
    </AuthScreen>
  );
}
