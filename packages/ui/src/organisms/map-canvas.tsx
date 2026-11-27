'use client';

import * as React from 'react';
import 'leaflet/dist/leaflet.css';
import { Compass } from 'lucide-react';
import type { PropertySummaryDto } from '@aod/types';
import { formatCurrencyAmount } from '@aod/design-system';
import { Badge } from '../atoms/primitives';

export function InteractiveMapCanvas({
  properties,
  selectedId,
  onSelectProperty,
  mapsConfigured = true,
  providerName = 'OpenStreetMap + Leaflet',
  tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution = '© OpenStreetMap contributors',
}: {
  properties: PropertySummaryDto[];
  selectedId?: string | null;
  onSelectProperty?: (property: PropertySummaryDto) => void;
  mapsConfigured?: boolean;
  providerName?: string;
  tileUrl?: string;
  attribution?: string;
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = React.useRef<unknown>(null);

  const geoPoints = React.useMemo(
    () =>
      properties.filter(
        (p): p is PropertySummaryDto & { latitude: number; longitude: number } =>
          typeof p.latitude === 'number' && typeof p.longitude === 'number',
      ),
    [properties],
  );

  React.useEffect(() => {
    let active = true;
    const container = containerRef.current;
    if (!container || typeof window === 'undefined') return;

    let cleanupMap: (() => void) | undefined;

    (async () => {
      const L = (await import('leaflet')).default;
      if (!active || !containerRef.current) return;

      if (mapInstanceRef.current) {
        (mapInstanceRef.current as { remove: () => void }).remove();
        mapInstanceRef.current = null;
      }

      const defaultCenter: [number, number] = geoPoints.length
        ? [geoPoints[0]!.latitude, geoPoints[0]!.longitude]
        : [12.9716, 77.5946];

      const map = L.map(containerRef.current, {
        center: defaultCenter,
        zoom: geoPoints.length === 1 ? 14 : 11,
        maxZoom: 18,
        minZoom: 3,
      });
      mapInstanceRef.current = map;

      L.tileLayer(tileUrl, {
        attribution,
        maxZoom: 18,
      }).addTo(map);

      const markers: Array<[number, number]> = [];
      for (const item of geoPoints) {
        const isSelected = selectedId === item.id;
        const labelText = formatCurrencyAmount(item.price, item.currency, true);
        const icon = L.divIcon({
          className: 'aod-leaflet-pin',
          html: `<div style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:9999px;font-size:11px;font-weight:800;white-space:nowrap;border:1.5px solid ${
            isSelected ? '#FFFFFF' : '#101010'
          };background:${isSelected ? '#DC2626' : '#FFFFFF'};color:${
            isSelected ? '#FFFFFF' : '#101010'
          };box-shadow:0 2px 6px rgba(16,16,16,0.28);transform:translate(-50%,-50%);cursor:pointer;">${labelText}</div>`,
          iconSize: [0, 0],
        });

        const marker = L.marker([item.latitude, item.longitude], { icon }).addTo(map);
        marker.bindTooltip(`${item.title} • ${item.localityName}`, { direction: 'top', offset: [0, -14] });
        if (onSelectProperty) {
          marker.on('click', () => onSelectProperty(item));
        }
        markers.push([item.latitude, item.longitude]);
      }

      if (markers.length > 1) {
        map.fitBounds(markers, { padding: [36, 36], maxZoom: 15 });
      }

      cleanupMap = () => {
        map.remove();
        mapInstanceRef.current = null;
      };
    })();

    return () => {
      active = false;
      cleanupMap?.();
    };
  }, [geoPoints, selectedId, tileUrl, attribution, onSelectProperty]);

  return (
    <div className="relative flex h-full min-h-[420px] flex-col overflow-hidden rounded-xl border border-[#E5E5E5] bg-white text-[#101010]">
      <div className="flex items-center justify-between border-b border-[#222222] bg-[#101010] px-4 py-2.5 text-xs text-white">
        <div className="flex items-center gap-2 font-semibold">
          <Compass className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
          <span>PostGIS Spatial Map View ({geoPoints.length} pinned properties)</span>
        </div>
        <Badge tone={mapsConfigured ? 'success' : 'warning'}>
          {mapsConfigured ? `${providerName} Live` : `${providerName} Local Spatial View`}
        </Badge>
      </div>

      <div className="relative flex-1 min-h-[360px] bg-[#F7F7F8]">
        {geoPoints.length === 0 ? (
          <div className="flex h-full min-h-[360px] items-center justify-center p-6 text-sm text-[#525252]">
            No public coordinates matched the current selection (exact street coordinates hidden or unpinned).
          </div>
        ) : (
          <div ref={containerRef} className="h-full min-h-[360px] w-full z-10" aria-label="Interactive OpenStreetMap property map" />
        )}
      </div>

      <div className="border-t border-[#E5E5E5] bg-[#F7F7F8] px-4 py-2 text-[11px] text-[#525252] flex flex-wrap items-center justify-between gap-2">
        <span>Map tiles: {attribution}</span>
        <span>Search & locality matching served from PostgreSQL + PostGIS</span>
      </div>
    </div>
  );
}
