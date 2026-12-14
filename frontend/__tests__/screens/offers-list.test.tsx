import React from 'react';
import { Image } from 'react-native';
import { render, screen, waitFor } from '@testing-library/react-native';
import MyOffersScreen from '@/app/(tabs)/offers';
import { mockFetchAlways } from '../setup/apiMock';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({}),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ token: 'test-token', user: { _id: 'u1', role: 'user' } }),
}));

jest.mock('@/context/AppConfigContext', () => ({
  useAppConfig: () => ({
    wasteCategories: [{ label: 'Plastic', value: 'Plastic', icon: '♻️', color: '#4ECDC4' }],
  }),
}));

const offer = (id: string, media: { images?: string[]; video?: string }) => ({
  _id: id,
  wasteType: 'Plastic',
  quantity: { value: 1, unit: 'kg' },
  expectedPrice: 10,
  location: { address: 'x', city: 'Colombo' },
  status: 'available',
  availableFrom: '2026-12-01T00:00:00Z',
  createdAt: '2026-12-01T00:00:00Z',
  images: [],
  ...media,
});

describe('My Offers list', () => {
  it("shows a video-only offer with the video's first frame, not the placeholder", async () => {
    mockFetchAlways({
      success: true,
      data: [offer('o1', { video: 'https://res.cloudinary.com/demo/video/upload/v1/ecodash/offers/videos/v.mp4' })],
    });
    const { UNSAFE_getAllByType } = render(<MyOffersScreen />);

    await waitFor(() => expect(UNSAFE_getAllByType(Image).length).toBeGreaterThan(0));
    const sources = UNSAFE_getAllByType(Image).map(i => i.props.source?.uri);
    expect(sources).toContain('https://res.cloudinary.com/demo/video/upload/so_0/v1/ecodash/offers/videos/v.jpg');
    expect(screen.queryByText('♻️', { exact: true })).toBeNull();
  });
});
