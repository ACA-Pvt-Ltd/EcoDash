import { router, type Href } from 'expo-router';

/**
 * Back to wherever the user came from; `fallback` only when there is no history
 * (e.g. the screen was opened from a notification or a cold start).
 */
export function goBack(fallback: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}
