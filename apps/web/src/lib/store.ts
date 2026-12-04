'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthUserSession, PropertySummaryDto } from '@aod/types';
import { AodApiClient } from '@aod/api-client';

interface MarketplaceStore {
  accessToken: string | null;
  user: AuthUserSession | null;
  compareList: PropertySummaryDto[];
  searchViewMode: 'grid' | 'list' | 'map';
  setSession: (token: string | null, user: AuthUserSession | null) => void;
  setAccessToken: (token: string | null) => void;
  toggleCompare: (item: PropertySummaryDto) => void;
  clearCompare: () => void;
  setSearchViewMode: (mode: 'grid' | 'list' | 'map') => void;
}

export const useMarketplaceStore = create<MarketplaceStore>()(
  persist(
    (set) => ({
      accessToken: null,
      user: null,
      compareList: [],
      searchViewMode: 'grid',
      setSession: (accessToken, user) => set({ accessToken, user }),
      setAccessToken: (accessToken) => set({ accessToken }),
      toggleCompare: (item) =>
        set((state) => {
          const exists = state.compareList.some((c) => c.id === item.id);
          if (exists) {
            return { compareList: state.compareList.filter((c) => c.id !== item.id) };
          }
          if (state.compareList.length >= 4) {
            return { compareList: [...state.compareList.slice(1), item] };
          }
          return { compareList: [...state.compareList, item] };
        }),
      clearCompare: () => set({ compareList: [] }),
      setSearchViewMode: (searchViewMode) => set({ searchViewMode }),
    }),
    {
      name: 'aod-web-store',
      partialize: (state) => ({
        compareList: state.compareList,
        searchViewMode: state.searchViewMode,
      }),
    },
  ),
);

export const apiClient = new AodApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL,
  getAccessToken: () => useMarketplaceStore.getState().accessToken,
  onTokensRefreshed: (token) => useMarketplaceStore.getState().setAccessToken(token),
  onUnauthorized: () => useMarketplaceStore.getState().setSession(null, null),
});
