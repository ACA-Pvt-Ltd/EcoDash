import { Alert } from 'react-native';
import Constants from 'expo-constants';

/** The version in app.json, so the footer and About can't drift from the build. */
export const APP_VERSION: string = Constants.expoConfig?.version ?? '1.0.0';

/** Android build code (app.json android.versionCode), set by `npm run release`. */
export const APP_BUILD: number | undefined = Constants.expoConfig?.android?.versionCode;

/** "EcoDash v2.0.0 (build 20000)": lets testers say exactly which APK they have. */
export const APP_VERSION_LABEL = `EcoDash v${APP_VERSION}${APP_BUILD ? ` (build ${APP_BUILD})` : ''}`;

export function showAbout() {
  Alert.alert(
    'About EcoDash',
    `Version ${APP_VERSION}${APP_BUILD ? ` (build ${APP_BUILD})` : ''}\n\nEcoDash connects households, waste collectors and recycling vendors, and rewards everyone for recycling.`
  );
}
