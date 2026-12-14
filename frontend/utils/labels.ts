/** Pickup-time choices on Create Offer; the value is what the API stores. */
export const PICKUP_PREFERENCES = [
  { value: 'anytime', label: 'Any Time', icon: '🕐' },
  { value: 'morning', label: 'Morning', icon: '🌅' },
  { value: 'afternoon', label: 'Afternoon', icon: '☀️' },
  { value: 'evening', label: 'Evening', icon: '🌆' },
  { value: 'weekend', label: 'Weekend', icon: '📅' },
] as const;

/** "morning" → "Morning"; missing → "Any Time". */
export function pickupPreferenceLabel(value?: string | null): string {
  if (!value) return 'Any Time';
  return PICKUP_PREFERENCES.find((p) => p.value === value)?.label ?? titleCase(value);
}

/** API status words for display: "available" → "Available", "in_progress" → "In progress". */
export function titleCase(value?: string | null): string {
  if (!value) return '—';
  const words = value.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Date and time, e.g. "12/14/2026, 2:30 PM". */
export function formatDateTime(value?: string | number | Date | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString()}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

/** "1 pickup", "2 pickups". */
export function countLabel(n: number, singular: string, plural = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}
