import { Stack } from 'expo-router';
import { useAuthStore } from '../../src/stores/authStore';

export default function AuthLayout() {
  const { user, needsAvatar, needsUpgrade } = useAuthStore();
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" />
        <Stack.Screen name="signup" />
      </Stack.Protected>
      <Stack.Protected guard={needsAvatar && !needsUpgrade}>
        <Stack.Screen name="pick-avatar" />
      </Stack.Protected>
      <Stack.Protected guard={needsUpgrade}>
        <Stack.Screen name="upgrade" />
      </Stack.Protected>
    </Stack>
  );
}
