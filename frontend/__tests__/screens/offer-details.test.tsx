import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import OfferDetailsScreen from '@/app/(tabs)/offer-details';
import CollectorOfferDetailsScreen from '@/app/(collector-tabs)/user-offer-details';
import CollectorOwnOfferScreen from '@/app/(collector-tabs)/my-offer-details';
import VendorOfferDetailsScreen from '@/app/(vendor-tabs)/offer-details';
import api from '@/services/api';
import { fetchResponse } from '../setup/apiMock';

let mockParams: Record<string, unknown> = {};
let mockRefocus: (() => void) | null = null;

jest.mock('expo-router', () => {
  const { useEffect } = require('react');
  return {
    router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
    useLocalSearchParams: () => mockParams,
    // Runs on mount like the real hook; mockRefocus simulates coming back to the screen
    useFocusEffect: (cb: () => void | (() => void)) => {
      mockRefocus = () => { cb(); };
      useEffect(cb, [cb]);
    },
  };
});

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ token: 'test-token', user: { _id: 'u1', role: 'user' } }),
}));

jest.mock('@/context/AppConfigContext', () => ({
  useAppConfig: () => ({
    wasteCategories: [{ label: 'Plastic', value: 'Plastic', icon: '♻️', color: '#4ECDC4' }],
  }),
}));

jest.mock('@/services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));

const mockedApi = api as unknown as { get: jest.Mock };

const OFFER_ID = 'offer-1';

const offer = (status: string) => ({
  _id: OFFER_ID,
  wasteType: 'Plastic',
  quantity: { value: 2, unit: 'kg' },
  expectedPrice: 100,
  location: { address: '1 Main St', city: 'Colombo' },
  status,
  availableFrom: '2026-12-01T09:00:00Z',
  createdAt: '2026-12-01T00:00:00Z',
});

const pendingRequest = {
  _id: 'req-1',
  userOffer: { _id: OFFER_ID },
  collector: { _id: 'c1', name: 'Green Recyclers' },
  proposedPrice: 90,
  offeredPrice: 90,
  status: 'pending',
  createdAt: '2026-12-02T00:00:00Z',
};

const serve = (status: string, requests: unknown[]) =>
  (global.fetch as jest.Mock).mockImplementation((url: string) =>
    fetchResponse({
      success: true,
      data: String(url).includes('purchase-requests') ? requests : [offer(status)],
    })
  );

describe('User offer details', () => {
  beforeEach(() => {
    mockParams = { id: OFFER_ID };
    mockRefocus = null;
  });

  it('shows a request that arrived while the screen was away, without reopening the app', async () => {
    serve('available', []);
    render(<OfferDetailsScreen />);
    await waitFor(() => expect(screen.getByText('Purchase Requests (0)')).toBeTruthy());
    expect(screen.queryByText('Accept')).toBeNull();

    // A collector sends a request; the user comes back to the same offer
    serve('pending', [pendingRequest]);
    await act(async () => { mockRefocus!(); });

    await waitFor(() => expect(screen.getByText('Purchase Requests (1)')).toBeTruthy());
    expect(screen.getAllByText('PENDING').length).toBe(2); // offer badge + request badge
    expect(screen.getByText('Accept')).toBeTruthy();
    expect(screen.getByText('Reject')).toBeTruthy();
  });

  it('does not show the previous offer while another one loads', async () => {
    serve('available', []);
    const { rerender } = render(<OfferDetailsScreen />);
    await waitFor(() => expect(screen.getByText('LKR 100')).toBeTruthy());

    // Open a different offer; its data hasn't arrived yet
    (global.fetch as jest.Mock).mockImplementation(() => new Promise(() => {}));
    mockParams = { id: 'offer-2' };
    rerender(<OfferDetailsScreen />);

    expect(screen.queryByText('LKR 100')).toBeNull();
    expect(screen.getByText('Offer Details')).toBeTruthy(); // the loading view's title
  });
});

describe('Collector offer details', () => {
  beforeEach(() => {
    mockParams = { offerId: OFFER_ID };
    mockRefocus = null;
  });

  it('keeps showing an offer after this collector requested it and it left the browse list', async () => {
    const seller = { _id: 'u1', name: 'Avi', phone: '0771234567' };
    (global.fetch as jest.Mock).mockImplementation((url: string) =>
      fetchResponse({
        success: true,
        data: String(url).includes('user-purchase-requests')
          ? [{ _id: 'req-1', userOffer: offer('pending'), user: seller, status: 'pending' }]
          : [], // browse lists available offers only
      })
    );

    render(<CollectorOfferDetailsScreen />);

    await waitFor(() => expect(screen.getByLabelText('Chat with Avi')).toBeTruthy());
    expect(screen.getByText('LKR 100')).toBeTruthy();
    expect(Alert.alert).not.toHaveBeenCalledWith('Error', 'Offer not found');
  });
});

describe('Offers sold to vendors', () => {
  const collectorOffer = {
    _id: OFFER_ID,
    collector: { _id: 'c1', name: 'Green Recyclers' },
    wasteType: 'Plastic',
    quantity: { value: 20, unit: 'kg' },
    minPricePerKg: 40,
    status: 'available',
    createdAt: '2026-12-01T00:00:00Z',
  };

  // Serves the offer list and the purchase list from the axios client
  const serve = (purchases: unknown[]) =>
    mockedApi.get.mockImplementation((path: string) =>
      Promise.resolve({
        success: true,
        data: /purchase/.test(String(path)) ? purchases : [collectorOffer],
      })
    );

  beforeEach(() => {
    mockParams = { offerId: OFFER_ID };
    mockRefocus = null;
  });

  it("collector sees a vendor's new request when coming back to the offer", async () => {
    serve([]);
    render(<CollectorOwnOfferScreen />);
    await waitFor(() => expect(screen.getByText('No requests yet')).toBeTruthy());

    serve([{
      _id: 'p1', vendor: { _id: 'v1', name: 'EcoStore' }, offer: OFFER_ID,
      pricePerUnit: 45, quantity: { value: 20, unit: 'kg' }, totalAmount: 900,
      status: 'pending', collectorRated: false, createdAt: '2026-12-02T00:00:00Z',
    }]);
    await act(async () => { mockRefocus!(); });

    await waitFor(() => expect(screen.getByText('EcoStore')).toBeTruthy());
    expect(screen.queryByText('No requests yet')).toBeNull();
  });

  it("vendor sees the collector's answer when coming back to the offer", async () => {
    serve([{ _id: 'p1', offer: OFFER_ID, status: 'pending' }]);
    render(<VendorOfferDetailsScreen />);
    await waitFor(() => expect(screen.getByText('Requested')).toBeTruthy());

    serve([{ _id: 'p1', offer: OFFER_ID, status: 'accepted' }]);
    await act(async () => { mockRefocus!(); });

    await waitFor(() => expect(screen.getByText('Accepted')).toBeTruthy());
  });
});
