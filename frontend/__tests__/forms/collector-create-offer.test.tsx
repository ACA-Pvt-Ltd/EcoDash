import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import CollectorOffersScreen from '@/app/(collector-tabs)/offers';
import api from '@/services/api';
import { MEDIA_UPLOAD_TIMEOUT_MS } from '@/constants/config';
import { apiHttpError, apiNetworkError } from '../setup/apiMock';
import { MediaUploadError, uploadOfferMedia } from '@/services/offerMedia';

jest.mock('@/services/offerMedia', () => ({
  ...jest.requireActual('@/services/offerMedia'),
  uploadOfferMedia: jest.fn(),
}));

const mockedUpload = uploadOfferMedia as jest.Mock;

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
    // Photos and video are already on Cloudinary; the offer gets their links
    mockedUpload.mockResolvedValue({
      imageUrls: ['https://res.cloudinary.com/demo/image/upload/v1/ecodash/offers/images/p.jpg'],
      videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/ecodash/offers/videos/v.mp4',
    });
  });

  it('sends the offer with the links of the files it uploaded to Cloudinary', async () => {
    mockedApi.post.mockResolvedValue({ success: true, data: {} });
    await openFormAndSubmit();

    await waitFor(() => expect(mockedApi.post).toHaveBeenCalled());
    expect(mockedUpload).toHaveBeenCalledWith(expect.objectContaining({
      signatureEndpoint: '/collectors/offers/media-signature',
    }));
    const [path, body] = mockedApi.post.mock.calls[0];
    expect(path).toBe('/collectors/offers');
    expect(body).toEqual({
      wasteType: 'Plastic',
      quantity: '5',
      minPricePerKg: '0',
      imageUrls: ['https://res.cloudinary.com/demo/image/upload/v1/ecodash/offers/images/p.jpg'],
      videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/ecodash/offers/videos/v.mp4',
    });
  });

  it('sends the files with the offer, with a long timeout, to a server without direct uploads', async () => {
    mockedUpload.mockResolvedValue(null);
    mockedApi.post.mockResolvedValue({ success: true, data: {} });
    await openFormAndSubmit();

    await waitFor(() => expect(mockedApi.post).toHaveBeenCalled());
    const [, body, options] = mockedApi.post.mock.calls[0];
    expect(body).toBeInstanceOf(FormData);
    expect(options.timeout).toBe(MEDIA_UPLOAD_TIMEOUT_MS);
  });

  it('explains an upload problem and does not create the offer', async () => {
    mockedUpload.mockRejectedValue(new MediaUploadError("Couldn't upload the video: Video format avi not allowed"));
    await openFormAndSubmit();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith(
      'Upload failed', "Couldn't upload the video: Video format avi not allowed"
    ));
    expect(mockedApi.post).not.toHaveBeenCalled();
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

  it('says the files are too large when an old server refuses the upload, without suggesting it was created', async () => {
    mockedUpload.mockResolvedValue(null);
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
