'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapContainer, Marker, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';

export interface UbLeafletStation {
  id: string;
  name: string;
  subtitle: string;
  aqi: number;
  level: string;
  updatedAt: string;
  lat: number;
  lon: number;
  labelText: string;
  isTempLayer: boolean;
}

interface UlaanbaatarLeafletMapProps {
  stations: UbLeafletStation[];
  selectedId: string | null;
  focusTrigger: number;
  onSelectStation: (id: string) => void;
  variant?: 'light' | 'dark';
  showLabels?: boolean;
  showLegend?: boolean;
  initialZoom?: number;
}

const UB_CENTER: [number, number] = [47.92, 106.92];
const UB_ZOOM = 12;

export function getAqiMarkerColor(aqi: number): { bg: string; fg: string } {
  if (aqi <= 50) return { bg: '#00E400', fg: '#080F20' };
  if (aqi <= 100) return { bg: '#FFDE33', fg: '#080F20' };
  if (aqi <= 150) return { bg: '#FF7E00', fg: '#080F20' };
  if (aqi <= 200) return { bg: '#FF0000', fg: '#FFFFFF' };
  if (aqi <= 300) return { bg: '#8F3F97', fg: '#FFFFFF' };
  return { bg: '#7E0023', fg: '#FFFFFF' };
}

function createCircleMarkerIcon(
  text: string,
  bg: string,
  fg: string,
  isSelected: boolean,
  stationLabel?: string
): L.DivIcon {
  const safeText = String(text).replace(/[<>&"']/g, '');
  const safeLabel = stationLabel
    ? String(stationLabel)
        .replace(/[<>&"']/g, '')
        .split(',')[0]
        .trim()
        .slice(0, 14)
    : '';
  const size = isSelected ? 36 : 30;
  const ring = isSelected
    ? 'box-shadow: 0 0 0 2.5px #FFFFFF, 0 4px 12px rgba(8,15,32,0.55); transform: scale(1.06);'
    : 'box-shadow: 0 0 0 2px rgba(255,255,255,0.85), 0 3px 8px rgba(8,15,32,0.4);';

  if (safeLabel) {
    return L.divIcon({
      className: 'araap-ub-aqi-marker',
      html: `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;transform:translate(-50%,-50%);pointer-events:auto;">
        <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:${fg};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;font-variant-numeric:tabular-nums;line-height:1;${ring}">${safeText}</div>
        <span style="padding:1px 5px;border-radius:6px;background:rgba(8,15,32,0.84);color:#F8FAFC;font-size:10px;font-weight:600;line-height:1.25;white-space:nowrap;border:1px solid rgba(148,163,184,0.28);">${safeLabel}</span>
      </div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
      popupAnchor: [0, -(size / 2) - 4],
    });
  }

  return L.divIcon({
    className: 'araap-ub-aqi-marker',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:${fg};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;font-variant-numeric:tabular-nums;line-height:1;${ring}">${safeText}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2) - 4],
  });
}

const AQI_LEGEND_ITEMS = [
  { color: '#00E400', label: '0–50 Сайн' },
  { color: '#FFDE33', label: '51–100 Дунд' },
  { color: '#FF7E00', label: '101–150 Мэдрэг' },
  { color: '#FF0000', label: '151–200 Муу' },
  { color: '#8F3F97', label: '201–300 Маш муу' },
  { color: '#7E0023', label: '301+ Аюултай' },
];

function MapFocusController({
  targetStation,
  focusTrigger,
  markerRefs,
}: {
  targetStation: UbLeafletStation | null;
  focusTrigger: number;
  markerRefs: React.MutableRefObject<Record<string, L.Marker | null>>;
}) {
  const map = useMap();

  useEffect(() => {
    if (!targetStation || focusTrigger === 0) return;

    const targetZoom = Math.max(map.getZoom(), 13);
    map.flyTo([targetStation.lat, targetStation.lon], targetZoom, {
      duration: 0.65,
    });

    const timer = window.setTimeout(() => {
      const marker = markerRefs.current[targetStation.id];
      if (marker) {
        marker.openPopup();
      }
    }, 320);

    return () => window.clearTimeout(timer);
  }, [map, targetStation, focusTrigger, markerRefs]);

  return null;
}

export default function UlaanbaatarLeafletMap({
  stations,
  selectedId,
  focusTrigger,
  onSelectStation,
  variant = 'light',
  showLabels = false,
  showLegend = false,
  initialZoom = UB_ZOOM,
}: UlaanbaatarLeafletMapProps) {
  const markerRefs = useRef<Record<string, L.Marker | null>>({});

  const targetStation = useMemo(
    () => stations.find((s) => s.id === selectedId) ?? null,
    [stations, selectedId]
  );

  const tileUrl =
    variant === 'dark'
      ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

  return (
    <div className="relative w-full h-full">
      <MapContainer
        center={UB_CENTER}
        zoom={initialZoom}
        minZoom={5}
        maxZoom={18}
        scrollWheelZoom={true}
        dragging={true}
        className="w-full h-full z-0"
      >
        <TileLayer
          url={tileUrl}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          subdomains="abcd"
          maxZoom={20}
        />

        <MapFocusController
          targetStation={targetStation}
          focusTrigger={focusTrigger}
          markerRefs={markerRefs}
        />

        {stations.map((station) => {
          const isSelected = station.id === selectedId;
          const colors = station.isTempLayer
            ? { bg: '#2563EB', fg: '#FFFFFF' }
            : getAqiMarkerColor(station.aqi);

          const icon = createCircleMarkerIcon(
            station.labelText,
            colors.bg,
            colors.fg,
            isSelected,
            showLabels ? station.name : undefined
          );

          return (
            <Marker
              key={station.id}
              position={[station.lat, station.lon]}
              icon={icon}
              ref={(instance) => {
                markerRefs.current[station.id] = instance;
              }}
              eventHandlers={{
                click: () => {
                  onSelectStation(station.id);
                },
              }}
            >
              <Tooltip direction="top" offset={[0, -20]} opacity={0.95}>
                <div className="text-[11px] font-medium leading-tight text-slate-900">
                  <strong>{station.name}</strong>
                  <br />
                  AQI {station.aqi} · {station.level}
                </div>
              </Tooltip>
              <Popup>
                <div className="min-w-[190px] text-slate-900">
                  <p className="font-semibold text-[14px] leading-snug m-0">
                    {station.name}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <span
                      className="inline-flex items-center justify-center min-w-[36px] h-[26px] px-2 rounded-full text-[12px] font-bold tabular-nums"
                      style={{ backgroundColor: colors.bg, color: colors.fg }}
                    >
                      {station.aqi}
                    </span>
                    <span className="text-[12px] font-medium text-slate-700">
                      {station.level}
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500 m-0">
                    Шинэчилсэн: {station.updatedAt || 'Тодорхойгүй'}
                  </p>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      {showLegend && (
        <div className="pointer-events-none absolute bottom-6 left-2 right-2 z-[400] flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-[10px] bg-dark-surface-container/90 backdrop-blur-xs border border-dark-outline-variant/80 px-2.5 py-1.5 text-[10px] font-medium text-dark-on-surface">
          {AQI_LEGEND_ITEMS.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1 whitespace-nowrap">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              {item.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
