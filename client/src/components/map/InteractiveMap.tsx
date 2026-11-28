import { useEffect } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  Circle,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import type {
  AccessibilityFacility,
  AccessibilityReport,
  ScoredRouteOption,
} from '../../types';

function createDivIcon(color: string, label: string, size = 28) {
  return L.divIcon({
    className: 'naviguide-map-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

const userIcon = createDivIcon('#2563EB', 'You', 32);
const destIcon = createDivIcon('#0F213E', 'Dst', 30);
const facilityIcon = createDivIcon('#059669', 'A', 26);
const reportVerifiedIcon = createDivIcon('#DC2626', '!', 26);
const reportPendingIcon = createDivIcon('#D97706', '?', 24);

function MapCenterUpdater({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom, { animate: false });
  }, [center, zoom, map]);
  return null;
}

function MapClickHandler({
  onMapClick,
}: {
  onMapClick?: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (onMapClick) {
        onMapClick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
}

interface InteractiveMapProps {
  center: [number, number];
  zoom?: number;
  heightClass?: string;
  userLocation?: [number, number] | null;
  destination?: { lat: number; lng: number; label: string } | null;
  facilities?: AccessibilityFacility[];
  reports?: AccessibilityReport[];
  routes?: ScoredRouteOption[];
  selectedRouteId?: string | null;
  onSelectRoute?: (routeId: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  ariaLabel?: string;
}

export function InteractiveMap({
  center,
  zoom = 15,
  heightClass = 'h-[360px] sm:h-[440px]',
  userLocation,
  destination,
  facilities = [],
  reports = [],
  routes = [],
  selectedRouteId,
  onSelectRoute,
  onMapClick,
  ariaLabel = 'Interactive accessibility map powered by OpenStreetMap',
}: InteractiveMapProps) {
  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] ${heightClass}`}
      role="region"
      aria-label={ariaLabel}
    >
      <MapContainer
        center={center}
        zoom={zoom}
        scrollWheelZoom
        className="h-full w-full"
      >
        <MapCenterUpdater center={center} zoom={zoom} />
        {onMapClick && <MapClickHandler onMapClick={onMapClick} />}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {userLocation && (
          <>
            <Circle
              center={userLocation}
              radius={35}
              pathOptions={{ color: '#2563EB', fillColor: '#3B82F6', fillOpacity: 0.18 }}
            />
            <Marker position={userLocation} icon={userIcon}>
              <Popup>
                <strong>Current Location</strong>
                <div className="text-xs">
                  {userLocation[0].toFixed(5)}, {userLocation[1].toFixed(5)}
                </div>
              </Popup>
            </Marker>
          </>
        )}

        {destination && (
          <Marker position={[destination.lat, destination.lng]} icon={destIcon}>
            <Popup>
              <strong>Destination</strong>
              <div className="text-xs">{destination.label}</div>
            </Popup>
          </Marker>
        )}

        {routes.map((route) => {
          const isSelected = selectedRouteId ? route.id === selectedRouteId : route.profile === 'SAFEST';
          const color =
            route.profile === 'SAFEST'
              ? '#059669'
              : route.profile === 'BALANCED'
                ? '#2563EB'
                : '#D97706';
          return (
            <Polyline
              key={route.id}
              positions={route.coordinates}
              pathOptions={{
                color,
                weight: isSelected ? 6 : 4,
                opacity: isSelected ? 0.95 : 0.45,
                dashArray: route.isFallbackEstimate ? '8 8' : undefined,
              }}
              eventHandlers={{
                click: () => onSelectRoute?.(route.id),
              }}
            >
              <Popup>
                <strong>{route.title}</strong>
                <div className="text-xs">
                  Score: {route.accessibilityScore}/100 &bull; {route.distanceMeters} m
                </div>
              </Popup>
            </Polyline>
          );
        })}

        {facilities.map((fac) => (
          <Marker
            key={fac.id}
            position={[fac.latitude, fac.longitude]}
            icon={facilityIcon}
          >
            <Popup>
              <div className="space-y-1 max-w-[220px]">
                <strong className="block text-sm">{fac.name}</strong>
                <div className="text-xs font-semibold text-emerald-700">
                  {fac.category.replace(/_/g, ' ')} ({fac.verificationStatus})
                </div>
                <p className="text-xs">{fac.details}</p>
              </div>
            </Popup>
          </Marker>
        ))}

        {reports
          .filter((r) => r.verificationStatus !== 'RESOLVED' && r.verificationStatus !== 'REJECTED')
          .map((rep) => (
            <Marker
              key={rep.id}
              position={[rep.latitude, rep.longitude]}
              icon={
                rep.verificationStatus === 'VERIFIED'
                  ? reportVerifiedIcon
                  : reportPendingIcon
              }
            >
              <Popup>
                <div className="space-y-1 max-w-[220px]">
                  <strong className="block text-sm text-red-700">
                    {rep.category.replace(/_/g, ' ')}
                  </strong>
                  <div className="text-xs font-semibold">
                    Status: {rep.verificationStatus}
                  </div>
                  <p className="text-xs">{rep.description}</p>
                </div>
              </Popup>
            </Marker>
          ))}
      </MapContainer>
    </div>
  );
}
