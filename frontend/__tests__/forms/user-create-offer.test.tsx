import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import CreateOfferScreen from '@/app/(tabs)/create-offer';
import { MediaUploadError, uploadOfferMedia } from '@/services/offerMedia';
import { mockFetchAlways } from '../setup/apiMock';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ token: 'test-token', user: { _id: 'u1', role: 'user' } }),
}));

jest.mock('@/context/AppConfigContext', () => ({
  useAppConfig: () => ({
    wasteCategories: [{ label: 'Plastic', value: 'Plastic', icon: '♻️', color: '#4ECDC4' }],
    maxOfferImages: 5,
  }),
}));

jest.mock('@/services/offerMedia', () => ({
  ...jest.requireActual('@/services/offerMedia'),
  uploadOfferMedia: jest.fn(),
}));

const mockedUpload = uploadOfferMedia as jest.Mock;

const fillAndSubmit = () => {
  render(<CreateOfferScreen />);
  fireEvent.press(screen.getByText('Plastic'));
  fireEvent.changeText(screen.getByPlaceholderText('Enter quantity'), '2');
  fireEvent.changeText(screen.getByPlaceholderText('Enter your asking price'), '150');
  fireEvent.changeText(screen.getByPlaceholderText('House/Street address'), '1 Main St');
  fireEvent.changeText(screen.getByPlaceholderText('City'), 'Colombo');
  fireEvent.press(screen.getByText('Create Offer'));
};

describe('User creates an offer', () => {
  beforeEach(() => {
    mockFetchAlways({ success: true, data: { _id: 'offer-1' } });
    mockedUpload.mockResolvedValue({
      imageUrls: [],
      videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/ecodash/offers/videos/v.mp4',
    });
  });

  it('sends the offer as JSON with the link of the video it uploaded to Cloudinary', async () => {
    fillAndSubmit();

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(mockedUpload).toHaveBeenCalledWith(expect.objectContaining({
      signatureEndpoint: '/users/offers/media-signature',
    }));
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toMatch(/\/users\/offers$/);
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toMatchObject({
      wasteType: 'Plastic',
      quantity: { value: 2, unit: 'kg' },
      expectedPrice: 150,
      location: { address: '1 Main St', city: 'Colombo' },
      imageUrls: [],
      videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/ecodash/offers/videos/v.mp4',
    });
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Offer created', expect.any(String)));
  });

  it('goes back to My Offers once the offer is created, with the form cleared', async () => {
    fillAndSubmit();

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/(tabs)/offers'));
    expect(screen.getByPlaceholderText('Enter quantity').props.value).toBe('');
  });

  it('stays on the form, keeping what was typed, when the server refuses the offer', async () => {
    mockFetchAlways({ success: false, message: 'Please provide valid quantity' });
    fillAndSubmit();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Error', 'Please provide valid quantity'));
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Enter quantity').props.value).toBe('2');
  });

  it('sends the files with the offer to a server without direct uploads', async () => {
    mockedUpload.mockResolvedValue(null);
    fillAndSubmit();

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('explains an upload problem and does not create the offer', async () => {
    mockedUpload.mockRejectedValue(new MediaUploadError('The video is 150 MB. Please choose one under 100 MB.'));
    fillAndSubmit();

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith(
      'Upload failed', 'The video is 150 MB. Please choose one under 100 MB.'
    ));
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
