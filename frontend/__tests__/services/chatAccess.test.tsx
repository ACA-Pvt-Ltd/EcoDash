import React from 'react';
import { render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { onValue } from 'firebase/database';
import { signInWithCustomToken } from 'firebase/auth';
import api from '@/services/api';
import { ensureChatAccess } from '@/services/firebase';
import CollectorChatScreen from '@/app/(collector-tabs)/chat';
import PendingApprovalBanner from '@/components/PendingApprovalBanner';

jest.mock('@/services/api', () => ({
  __esModule: true,
  default: { post: jest.fn() },
}));

const mockRefreshUser = jest.fn(() => Promise.resolve(undefined));
let mockUser: Record<string, unknown> = { _id: 'col-1', name: 'Collector', role: 'collector' };
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, refreshUser: mockRefreshUser }),
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ purchaseId: 'a'.repeat(24), userName: 'Vendor' }),
}));

const mockedPost = api.post as jest.Mock;
const mockedOnValue = onValue as jest.Mock;
const mockedSignIn = signInWithCustomToken as jest.Mock;

beforeEach(() => {
  mockUser = { _id: 'col-1', name: 'Collector', role: 'collector' };
  mockedPost.mockReset();
});

describe('ensureChatAccess', () => {
  it('signs in with the server token, then joins the room', async () => {
    mockedPost.mockResolvedValue({ success: true, data: { token: 'tok' } });

    await ensureChatAccess('pur_x', { _id: 'col-1', role: 'collector' });

    expect(mockedPost).toHaveBeenNthCalledWith(1, '/chat/firebase-token');
    expect(mockedSignIn).toHaveBeenCalledWith(expect.anything(), 'tok');
    expect(mockedPost).toHaveBeenNthCalledWith(2, '/chat/rooms/pur_x/join');
  });

  it('carries on unauthenticated while the server has no Firebase key', async () => {
    mockedPost.mockRejectedValue({ success: false, code: 'CHAT_AUTH_NOT_CONFIGURED' });
    await expect(ensureChatAccess('pur_x', { _id: 'col-1', role: 'collector' })).resolves.toBeUndefined();
  });

  it('rejects when the server refuses access to the room', async () => {
    mockedPost
      .mockResolvedValueOnce({ success: true, data: { token: 'tok' } })
      .mockRejectedValueOnce({ success: false, message: 'Not authorized to access this chat' });
    await expect(ensureChatAccess('pur_x', { _id: 'col-1', role: 'collector' }))
      .rejects.toMatchObject({ message: 'Not authorized to access this chat' });
  });
});

describe('chat screen', () => {
  it('only subscribes to the room after access is granted', async () => {
    mockedPost.mockResolvedValue({ success: true, data: { token: 'tok' } });
    mockedOnValue.mockClear();

    render(<CollectorChatScreen />);

    await waitFor(() => expect(mockedOnValue).toHaveBeenCalledTimes(1));
    expect(mockedPost).toHaveBeenCalledWith(`/chat/rooms/pur_${'a'.repeat(24)}/join`);
  });

  it('shows an error and never subscribes when access is refused', async () => {
    mockedPost
      .mockResolvedValueOnce({ success: true, data: { token: 'tok' } })
      .mockRejectedValueOnce({ success: false, message: 'Not authorized to access this chat' });
    mockedOnValue.mockClear();

    render(<CollectorChatScreen />);

    await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith('Chat unavailable', 'Not authorized to access this chat'));
    expect(mockedOnValue).not.toHaveBeenCalled();
  });
});

describe('PendingApprovalBanner', () => {
  it('tells an unverified collector they are waiting for approval', () => {
    mockUser = { _id: 'col-1', role: 'collector', isVerified: false };
    render(<PendingApprovalBanner />);
    expect(screen.getByText('Waiting for approval')).toBeTruthy();
    expect(mockRefreshUser).toHaveBeenCalledTimes(1);
  });

  it('stays hidden for verified collectors and for household users', () => {
    mockUser = { _id: 'col-1', role: 'collector', isVerified: true };
    const { rerender } = render(<PendingApprovalBanner />);
    expect(screen.queryByText('Waiting for approval')).toBeNull();

    mockUser = { _id: 'u-1', role: 'user' };
    rerender(<PendingApprovalBanner />);
    expect(screen.queryByText('Waiting for approval')).toBeNull();
  });
});
