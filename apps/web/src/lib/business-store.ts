'use client';

import { create } from 'zustand';
import type { AuthUserSession } from '@aod/types';
import { AodApiClient } from '@aod/api-client';

interface BusinessStore {
  accessToken: string | null;
  user: AuthUserSession | null;
  activeOrganisationId: string | null;
  setSession: (token: string | null, user: AuthUserSession | null) => void;
  setAccessToken: (token: string | null) => void;
  setActiveOrganisationId: (orgId: string | null) => void;
}

export const useBusinessStore = create<BusinessStore>((set) => ({
  accessToken: null,
  user: null,
  activeOrganisationId: null,
  setSession: (accessToken, user) =>
    set((prev) => ({
      accessToken,
      user,
      activeOrganisationId:
        prev.activeOrganisationId && user?.organisations.some((o) => o.organisationId === prev.activeOrganisationId)
          ? prev.activeOrganisationId
          : (user?.organisations[0]?.organisationId ?? null),
    })),
  setAccessToken: (accessToken) => set({ accessToken }),
  setActiveOrganisationId: (activeOrganisationId) => set({ activeOrganisationId }),
}));

export const businessApi = new AodApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL,
  getAccessToken: () => useBusinessStore.getState().accessToken,
  onTokensRefreshed: (token) => useBusinessStore.getState().setAccessToken(token),
  onUnauthorized: () => useBusinessStore.getState().setSession(null, null),
});
