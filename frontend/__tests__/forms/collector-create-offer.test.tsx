import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import CollectorOffersScreen from '@/app/(collector-tabs)/offers';
import api from '@/services/api';
import { MEDIA_UPLOAD_TIMEOUT_MS } from '@/constants/config';
import { apiHttpError, apiNetworkError } from '../setup/apiMock';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), setParams: jest.fn() },
  // Inventory's "Create Offer" opens the form already filled in
  useLocalSearchParams: () => ({ createType: 'Plastic', createQty: '5' }),
}));

jest.mock('@/context/AppConfigContext', () => ({
  useAppConfig: () => ({
    wasteCategories: [{ label: 'Plastic', value: 'Plastic', icon: '♻️', color: '#4ECDC4' }],
    maxOfferImages: 5,
  }),
}));

jest.mock('@/services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

const mockedApi = api as unknown as { get: jest.Mock; post: jest.Mock };

const openFormAndSubmit = async () => {
  render(<CollectorOffersScreen />);
  fireEvent.press(await screen.findByText('Create Offer'));
};

describe('Collector creates an offer', () => {
  beforeEach(() => {
    mockedApi.get.mockResolvedValue({ success: true, data: [] });
  });

  it('gives the upload time to reach Cloudinary instead of the usual 10 seconds', async () => {
    mockedApi.post.mockResolvedValue({ success: true, data: {} });
    await openFormAndSubmit();

    await waitFor(() => expect(mockedApi.post).toHaveBeenCalled());
    const [, , options] = mockedApi.post.mock.calls[0];
    expect(options.timeout).toBe(MEDIA_UPLOAD_TIMEOUT_MS);
    expect(MEDIA_UPLOAD_TIMEOUT_MS).toBeGreaterThanOrEqual(60_000);
  });

  it('says the offer may exist, and reloads the list, when no answer came back', async () => {
    mockedApi.post.mockImplementation(() => apiNetworkError('timeout of 180000ms exceeded'));
    await openFormAndSubmit();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith(
      'Upload not confirmed', expect.stringContaining('check My Offers')
    ));
    expect(Alert.alert).not.toHaveBeenCalledWith('Error', 'Failed to create offer');
    // Initial load + reload after the unconfirmed upload
    const offerLoads = mockedApi.get.mock.calls.filter(([path]) => path === '/collectors/offers');
    expect(offerLoads.length).toBe(2);
  });

  it('says the files are too large when Vercel refuses the upload, without suggesting it was created', async () => {
    mockedApi.post.mockImplementation(() =>
      Promise.reject('Request Entity Too Large\n\nFUNCTION_PAYLOAD_TOO_LARGE\n')
    );
    await openFormAndSubmit();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Files too large', expect.stringContaining('under 4 MB')));
    expect(Alert.alert).not.toHaveBeenCalledWith('Upload not confirmed', expect.anything());
  });

  it('shows the server\'s reason when the server refused the offer', async () => {
    mockedApi.post.mockImplementation(() => apiHttpError({ success: false, message: 'Not enough Plastic in inventory' }));
    await openFormAndSubmit();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Error', 'Not enough Plastic in inventory'));
  });
});
