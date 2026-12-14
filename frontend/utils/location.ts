import * as Location from 'expo-location';

export type LatLng = { lat: number; lng: number };

/**
 * `denied`: the user said no, so only Settings can fix it.
 * `unavailable`: allowed, but the phone has no fix yet (GPS warming up, indoors,
 * location turned off); trying again later can work.
 */
export type UserLocation =
  | { status: 'ok'; coords: LatLng }
  | { status: 'denied' }
  | { status: 'unavailable' };

const toLatLng = (pos: Location.LocationObject): LatLng => ({
  lat: pos.coords.latitude,
  lng: pos.coords.longitude,
});

/** A fix this recent is as good as a fresh one for showing distances. */
export const RECENT_FIX_MS = 5 * 60 * 1000;

/**
 * Asks for permission, then uses a recent last known position if there is one
 * (instant), otherwise waits for the current position (can take 10-30 s on a
 * cold GPS), falling back to any last known one.
 */
export async function getUserLocation(): Promise<UserLocation> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return { status: 'denied' };

  try {
    const recent = await Location.getLastKnownPositionAsync({ maxAge: RECENT_FIX_MS });
    if (recent) return { status: 'ok', coords: toLatLng(recent) };
  } catch {
    // ask for a fresh fix instead
  }
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { status: 'ok', coords: toLatLng(pos) };
  } catch {
    // No fresh fix: a recent one is good enough for distances
  }
  try {
    const last = await Location.getLastKnownPositionAsync();
    if (last) return { status: 'ok', coords: toLatLng(last) };
  } catch {
    // fall through
  }
  return { status: 'unavailable' };
}
