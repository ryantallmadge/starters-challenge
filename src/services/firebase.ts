import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeAuth, getReactNativePersistence, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import ReactNativeAsyncStorage from '@react-native-async-storage/async-storage';
import { emulatorHost, firebaseProjectId, useEmulators } from './environment';

const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
const appId = process.env.EXPO_PUBLIC_FIREBASE_APP_ID;
const messagingSenderId = process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID;

if (!useEmulators && (!apiKey || !appId || !messagingSenderId)) {
  throw new Error('Production Firebase client settings are missing. See the local setup guide.');
}

const app = getApps().length === 0
  ? initializeApp({
      apiKey: useEmulators ? 'local-starters-challenge' : apiKey,
      authDomain: `${firebaseProjectId}.firebaseapp.com`,
      projectId: firebaseProjectId,
      storageBucket: `${firebaseProjectId}.firebasestorage.app`,
      ...(useEmulators ? {} : { appId, messagingSenderId }),
    })
  : getApp();

const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(ReactNativeAsyncStorage),
});
const firestore = getFirestore(app);

if (useEmulators) {
  connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(firestore, emulatorHost, 8080);
}

export { app, auth, firestore };
