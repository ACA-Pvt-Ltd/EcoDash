import { countLabel, formatDateTime, pickupPreferenceLabel, titleCase } from '@/utils/labels';

describe('countLabel', () => {
  // REGRESSION: inventory read "1 drop-offs • 1 pickups • 1 points".
  it('uses the singular for one', () => {
    expect(countLabel(1, 'pickup')).toBe('1 pickup');
  });
  it('uses the plural otherwise', () => {
    expect(countLabel(0, 'point')).toBe('0 points');
    expect(countLabel(3, 'drop-off')).toBe('3 drop-offs');
  });
});

describe('labels', () => {
  it('shows a readable pickup preference', () => {
    expect(pickupPreferenceLabel('morning')).not.toBe('morning');
  });
  it('title-cases a status', () => {
    expect(titleCase('available')).toBe('Available');
  });
  it('shows a dash when there is no date', () => {
    expect(formatDateTime(null)).toBe('—');
  });
});
