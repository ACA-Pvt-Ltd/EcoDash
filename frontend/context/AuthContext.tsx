import React, { createContext, useState, useContext, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '@/services/api';
import { ENDPOINTS, STORAGE_KEYS } from '@/constants/config';
import { signOutOfChat } from '@/services/firebase';

export interface User {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  points?: number;
  cashEarned?: number;
  qrCode?: string;
  role: string;
  profileImage?: string | null; // Cloudinary URL (vendors' /me returns it as `logo`)
  logo?: string | null;
  totalWasteDisposed?: number;
  totalWasteCollected?: number;
  totalTransactions?: number;
  acceptedWasteTypes?: string[];
  isVerified?: boolean; // collectors and vendors: false until an admin approves the account
  address?: { street?: string; city?: string; state?: string; zipCode?: string };
  description?: string;
  businessType?: string;
  website?: string;
  badges?: any[];
  averageRating?: number;
  ratingCount?: number;
  performance?: CollectorPerformance;
}

// Metrics-derived collector score, separate from the star rating above
export interface CollectorPerformance {
  score: number | null;
  collectionsLast30Days: number;
  completionRate: number | null;
  avgResponseHours: number | null;
  computedAt?: string | null;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string, role: string) => Promise<void>;
  register: (data: any) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (userData: Partial<User>) => void;
  updateToken: (token: string) => Promise<void>;
  refreshUser: () => Promise<User | undefined>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  loading: true,
  login: async () => {},
  register: async () => {},
  logout: async () => {},
  updateUser: () => {},
  updateToken: async () => {},
  refreshUser: async () => undefined,
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Load user from storage on mount
  useEffect(() => {
    loadUser();
  }, []);

  const loadUser = async () => {
    try {
      const [storedToken, storedUser] = await AsyncStorage.multiGet([
        STORAGE_KEYS.TOKEN,
        STORAGE_KEYS.USER,
      ]);

      if (storedToken[1] && storedUser[1]) {
        setToken(storedToken[1]);
        setUser(JSON.parse(storedUser[1]));
      }
    } catch (error) {
      console.error('Error loading user:', error);
    } finally {
      // Reduce initial loading time
      setTimeout(() => setLoading(false), 100);
    }
  };

  const login = async (email: string, password: string, role: string) => {
    try {
      const response: any = await api.post(ENDPOINTS.LOGIN, { email, password, role });

      if (response.success) {
        const { data, token: authToken } = response;
        await AsyncStorage.multiSet([
          [STORAGE_KEYS.TOKEN, authToken],
          [STORAGE_KEYS.USER, JSON.stringify(data)],
          [STORAGE_KEYS.USER_ROLE, role],
        ]);
        setToken(authToken);
        setUser(data);
      } else {
        throw new Error(response.message || 'Login failed');
      }
    } catch (error: any) {
      throw new Error(error.message || 'Login failed');
    }
  };

  const register = async (userData: any) => {
    try {
      const response: any = await api.post(ENDPOINTS.REGISTER, userData);

      if (response.success) {
        const { data, token: authToken } = response;
        await AsyncStorage.multiSet([
          [STORAGE_KEYS.TOKEN, authToken],
          [STORAGE_KEYS.USER, JSON.stringify(data)],
          [STORAGE_KEYS.USER_ROLE, userData.role || 'user'],
        ]);
        setToken(authToken);
        setUser(data);
      } else {
        throw new Error(response.message || 'Registration failed');
      }
    } catch (error: any) {
      throw new Error(error.message || 'Registration failed');
    }
  };

  const logout = async () => {
    signOutOfChat();
    try {
      await AsyncStorage.multiRemove([
        STORAGE_KEYS.TOKEN,
        STORAGE_KEYS.USER,
        STORAGE_KEYS.USER_ROLE,
      ]);
    } catch (error) {
      console.error('Error logging out:', error);
    } finally {
      // Always drop the in-memory session, even if clearing storage failed.
      // Previously these sat after the await inside try, so a storage error
      // left the user fully signed in while the UI had already navigated away.
      setToken(null);
      setUser(null);
    }
  };

  const updateUser = (userData: Partial<User>) => {
    if (user) {
      const updatedUser = { ...user, ...userData };
      setUser(updatedUser);
      AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(updatedUser));
    }
  };

  // Replaces the stored session token (e.g. the fresh one issued after a password change)
  const updateToken = async (newToken: string) => {
    setToken(newToken);
    await AsyncStorage.setItem(STORAGE_KEYS.TOKEN, newToken);
  };

  const refreshUser = async () => {
    try {
      const response: any = await api.get(ENDPOINTS.ME);
      if (response.success && response.data) {
        const updatedUser = response.data;
        setUser(updatedUser);
        await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(updatedUser));
        return updatedUser;
      }
    } catch (error) {
      console.error('Error refreshing user data:', error);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        register,
        logout,
        updateUser,
        updateToken,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
