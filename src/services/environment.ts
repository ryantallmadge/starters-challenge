import { Platform } from 'react-native';

export const firebaseProjectId = 'starters-challenge';

const configuredEnvironment = process.env.EXPO_PUBLIC_APP_ENV;
if (configuredEnvironment && configuredEnvironment !== 'local' && configuredEnvironment !== 'prod') {
  throw new Error('EXPO_PUBLIC_APP_ENV must be local or prod.');
}

export const appEnvironment = configuredEnvironment || (__DEV__ ? 'local' : 'prod');
export const useEmulators = appEnvironment === 'local';

// Physical devices can use the Mac's LAN address. The Android emulator has its own host alias.
export const emulatorHost = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST?.trim()
  || (Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1');

export const functionsUrl = useEmulators
  ? `http://${emulatorHost}:5001/${firebaseProjectId}/us-central1`
  : `https://us-central1-${firebaseProjectId}.cloudfunctions.net`;
