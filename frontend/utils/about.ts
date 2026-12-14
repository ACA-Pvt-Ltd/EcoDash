import { Alert } from 'react-native';
import Constants from 'expo-constants';

/** The version in app.json, so the footer and About can't drift from the build. */
export const APP_VERSION: string = Constants.expoConfig?.version ?? '1.0.0';

export function showAbout() {
  Alert.alert(
    'About EcoDash',
    `Version ${APP_VERSION}\n\nEcoDash connects households, waste collectors and recycling vendors, and rewards everyone for recycling.`
  );
}
