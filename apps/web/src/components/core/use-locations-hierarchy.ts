'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { businessApi } from '@/lib/business-store';

export interface HierarchyLocality {
  id: string;
  name: string;
  slug: string;
}

export interface HierarchyCity {
  id: string;
  name: string;
  slug: string;
  stateId: string;
  stateName: string;
  localities: HierarchyLocality[];
}

export interface HierarchyState {
  id: string;
  name: string;
  code: string;
  cities: HierarchyCity[];
}

interface RawHierarchyPayload {
  countries: Array<{
    states: Array<{
      id: string;
      name: string;
      code: string;
      cities: Array<{
        id: string;
        name: string;
        slug: string;
        localities: Array<{ id: string; name: string; slug: string }>;
      }>;
    }>;
  }>;
}

export function useLocationsHierarchy() {
  const query = useQuery({
    queryKey: ['business-locations-hierarchy'],
    queryFn: async () => {
      const res = await businessApi.get<RawHierarchyPayload>('/locations/hierarchy');
      const states: HierarchyState[] = [];
      const cities: HierarchyCity[] = [];
      for (const country of res.data.countries ?? []) {
        for (const state of country.states ?? []) {
          const stateCities: HierarchyCity[] = (state.cities ?? []).map((city) => ({
            id: city.id,
            name: city.name,
            slug: city.slug,
            stateId: state.id,
            stateName: state.name,
            localities: city.localities ?? [],
          }));
          states.push({
            id: state.id,
            name: state.name,
            code: state.code,
            cities: stateCities,
          });
          cities.push(...stateCities);
        }
      }
      return { states, cities };
    },
    staleTime: 5 * 60 * 1000,
    retry: 3,
    retryDelay: 500,
  });

  const citiesById = React.useMemo(() => {
    const map = new Map<string, HierarchyCity>();
    for (const city of query.data?.cities ?? []) {
      map.set(city.id, city);
    }
    return map;
  }, [query.data?.cities]);

  return {
    ...query,
    states: query.data?.states ?? [],
    cities: query.data?.cities ?? [],
    citiesById,
  };
}
