import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import RewardsScreen, { rewardsFromResponse } from '@/app/(tabs)/rewards';
import { makeReward, ok } from '../setup/factories';
import { confirmAlert, lastAlert } from '../setup/alert';
import api from '@/services/api';

jest.mock('@/services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

const mockUpdateUser = jest.fn();
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { _id: 'user-1', points: 0 }, updateUser: mockUpdateUser }),
}));

const mockedApi = api as unknown as { get: jest.Mock; post: jest.Mock };

// REGRESSION: the screen expected an array, but GET /users/rewards answers
// { affordable, comingSoon, userPoints }, so it always said "No rewards available".
function serve(rewards: Record<string, any>, redemptions: any[] = []) {
  mockedApi.get.mockImplementation((url: string) =>
    Promise.resolve(url.includes('redemptions') ? ok(redemptions) : ok(rewards))
  );
}

beforeEach(() => {
  mockedApi.get.mockReset();
  mockedApi.post.mockReset();
  mockUpdateUser.mockReset();
});

it('merges affordable and coming-soon rewards', () => {
  expect(rewardsFromResponse({ affordable: [{ _id: 'a' }], comingSoon: [{ _id: 'b' }] })).toHaveLength(2);
  expect(rewardsFromResponse(undefined)).toEqual([]);
});

it('lists rewards from both groups with their title, cost and vendor', async () => {
  serve({
    affordable: [makeReward({ _id: 'r1', title: 'Coffee', pointsRequired: 50 })],
    comingSoon: [makeReward({ _id: 'r2', title: '10% off', pointsRequired: 500 })],
    userPoints: 120,
  });

  render(<RewardsScreen />);

  await waitFor(() => expect(screen.getByText('Coffee')).toBeTruthy());
  expect(screen.getByText('10% off')).toBeTruthy();
  expect(screen.getByText('50 pts')).toBeTruthy();
  expect(screen.getAllByText('EcoMart').length).toBe(2);
  // Points come from the server, not the copy saved at sign-in (0 here).
  expect(screen.getByText('120')).toBeTruthy();
  expect(screen.getByText('Redeem')).toBeTruthy();
  expect(screen.getByText('Not Enough Points')).toBeTruthy();
  expect(screen.queryByText('No rewards available')).toBeNull();
});

it('treats a reward with no stock limit as available', async () => {
  serve({ affordable: [makeReward({ stockAvailable: null, pointsRequired: 10 })], comingSoon: [], userPoints: 10 });

  render(<RewardsScreen />);

  await waitFor(() => expect(screen.getByText('Redeem')).toBeTruthy());
  expect(screen.queryByText(/left$/)).toBeNull();
});

it('redeems, shows the code and updates the points', async () => {
  serve({ affordable: [makeReward({ pointsRequired: 100 })], comingSoon: [], userPoints: 150 });
  mockedApi.post.mockResolvedValue(ok({ redemption: { redemptionCode: 'ABC123' }, remainingPoints: 50 }));

  render(<RewardsScreen />);
  await waitFor(() => expect(screen.getByText('Redeem')).toBeTruthy());

  fireEvent.press(screen.getByText('Redeem'));
  confirmAlert();

  await waitFor(() => expect(lastAlert().title).toBe('Success!'));
  expect(lastAlert().message).toContain('ABC123');
  expect(mockUpdateUser).toHaveBeenCalledWith({ points: 50 });
});

it('shows redemption history with the reward title', async () => {
  serve(
    { affordable: [], comingSoon: [], userPoints: 0 },
    [{ _id: 'x', reward: { title: 'Coffee' }, redemptionCode: 'XYZ', status: 'active', createdAt: '2026-12-01T00:00:00Z' }]
  );

  render(<RewardsScreen />);
  await waitFor(() => expect(screen.getByText('My Redemptions')).toBeTruthy());
  fireEvent.press(screen.getByText('My Redemptions'));

  expect(screen.getByText('Coffee')).toBeTruthy();
  expect(screen.getByText('XYZ')).toBeTruthy();
  expect(screen.getByText('Ready to use')).toBeTruthy();
});
