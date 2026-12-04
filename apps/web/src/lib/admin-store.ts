'use client';

import { create } from 'zustand';
import type { AuthUserSession } from '@aod/types';
import { AodApiClient } from '@aod/api-client';

interface AdminStore {
  accessToken: string | null;
  user: AuthUserSession | null;
  setSession: (token: string | null, user: AuthUserSession | null) => void;
  setAccessToken: (token: string | null) => void;
}

export const useAdminStore = create<AdminStore>((set) => ({
  accessToken: null,
  user: null,
  setSession: (accessToken, user) => set({ accessToken, user }),
  setAccessToken: (accessToken) => set({ accessToken }),
}));

export const adminApi = new AodApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL,
  getAccessToken: () => useAdminStore.getState().accessToken,
  onTokensRefreshed: (token) => useAdminStore.getState().setAccessToken(token),
  onUnauthorized: () => useAdminStore.getState().setSession(null, null),
});
