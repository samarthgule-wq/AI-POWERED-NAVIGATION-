import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  HelpCircle,
  Maximize2,
  Navigation,
  Route,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import type { GeocodeResult, ScoredRouteOption } from '../types';
import { AppShell } from '../components/layout/AppShell';
import { InteractiveMap } from '../components/map/InteractiveMap';
import { VoiceAssistantWidget } from '../components/voice/VoiceAssistantWidget';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  Skeleton,
  ToggleSwitch,
} from '../components/ui/Primitives';
import {
  useAccessibility,
  useAccessibilityConfig,
  useNotificationEngine,
} from '../contexts/AccessibilityContext';
import { api } from '../lib/api';
import { formatDistance, formatDuration, requestBrowserLocation } from '../lib/geo';
import { offlineDb } from '../lib/offlineDb';
import { speakText } from '../lib/speech';

const ACTIVE_ROUTE_KEY = 'naviguide_active_route';

export function RoutePlannerPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { preferences, primaryMode, announce } = useAccessibility();
  const config = useAccessibilityConfig();
  const { notify } = useNotificationEngine();

  const [originLabel, setOriginLabel] = useState('');
  const [originCoords, setOriginCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [originSearchResults, setOriginSearchResults] = useState<GeocodeResult[]>([]);

  const [destQuery, setDestQuery] = useState(searchParams.get('q') ?? '');
  const [destLabel, setDestLabel] = useState(searchParams.get('destLabel') ?? '');
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number } | null>(() => {
    const lat = Number(searchParams.get('destLat'));
    const lng = Number(searchParams.get('destLng'));
    return Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0
      ? { lat, lng }
      : null;
  });
  const [destResults, setDestResults] = useState<GeocodeResult[]>([]);

  // Legitimate route-level mobility filters (separated from account accessibility profile)
  const [avoidStairs, setAvoidStairs] = useState(preferences.avoidStairs);
  const [avoidSteepSlopes, setAvoidSteepSlopes] = useState(preferences.avoidSteepSlopes);
  const [preferRampsElevators, setPreferRampsElevators] = useState(
    preferences.preferRampsElevators
  );
  const [showMobilityOptions, setShowMobilityOptions] = useState(false);

  const [routes, setRoutes] = useState<ScoredRouteOption[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [loadingRoutes, setLoadingRoutes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [commCardText, setCommCardText] = useState<string | null>(null);

  const facilitiesQuery = useQuery({
    queryKey: ['facilities'],
    queryFn: async () => {
      const res = await api.facilities.list();
      return res.facilities;
    },
  });
  const reportsQuery = useQuery({
    queryKey: ['reports'],
    queryFn: () => api.reports.list(),
  });

  useEffect(() => {
    setAvoidStairs(preferences.avoidStairs);
    setAvoidSteepSlopes(preferences.avoidSteepSlopes);
    setPreferRampsElevators(preferences.preferRampsElevators);
  }, [preferences.avoidStairs, preferences.avoidSteepSlopes, preferences.preferRampsElevators]);

  const useCurrentGps = useCallback(
    async (speak = true): Promise<{ lat: number; lng: number; label: string } | null> => {
      setLocationNotice('Requesting browser GPS...');
      const res = await requestBrowserLocation();
      if (res.state === 'GRANTED') {
        const label = `Current GPS (${res.coords.lat.toFixed(4)}, ${res.coords.lng.toFixed(4)})`;
        setOriginCoords({ lat: res.coords.lat, lng: res.coords.lng });
        setOriginLabel(label);
        setOriginSearchResults([]);
        setLocationNotice(null);
        if (speak) {
          announce('Using current GPS location as starting point.', {
            speak: config.spokenAlerts === 'enabled',
          });
        }
        return { lat: res.coords.lat, lng: res.coords.lng, label };
      }
      if (res.state === 'DENIED' || res.state === 'UNAVAILABLE') {
        setLocationNotice(res.reason);
        if (speak && config.isBlind) {
          announce(res.reason, { speak: true });
        }
      }
      return null;
    },
    [announce, config.isBlind, config.spokenAlerts]
  );

  // Only pre-fill current GPS on mount if location permission is ALREADY granted (never trigger unsolicited browser popups)
  useEffect(() => {
    if (!navigator.permissions?.query) return;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((perm) => {
        if (perm.state === 'granted') {
          void useCurrentGps(false);
        }
      })
      .catch(() => {
        // Ignore Permissions API unavailability
      });
  }, [useCurrentGps]);

  const searchAddress = useCallback(
    async (query: string, target: 'origin' | 'dest'): Promise<GeocodeResult[]> => {
      const clean = query.trim();
      if (clean.length < 2) return [];
      setError(null);
      try {
        const res = await api.routes.geocode(clean);
        if (target === 'origin') {
          setOriginSearchResults(res.results);
          if (res.results.length === 0) {
            setError(`No starting location matched "${clean}". Try adding city or street details.`);
          }
        } else {
          setDestResults(res.results);
          if (res.results.length === 0) {
            const msg = `Destination "${clean}" could not be found. Try another street, landmark, or pick on the map.`;
            setError(msg);
            if (config.isBlind) announce(msg, { speak: true });
          } else if (config.isBlind) {
            announce(
              `Found ${res.results.length} matching destination(s). Top match: ${res.results[0].label}.`,
              { speak: true }
            );
          }
        }
        return res.results;
      } catch {
        const msg = 'Address search failed. Check connectivity or pick a verified place below.';
        setError(msg);
        if (config.isBlind) announce(msg, { speak: true });
        return [];
      }
    },
    [announce, config.isBlind]
  );

  // Keep destination synced cleanly with URL searchParams (?destLat&destLng&destLabel or ?q=)
  useEffect(() => {
    const paramLat = Number(searchParams.get('destLat'));
    const paramLng = Number(searchParams.get('destLng'));
    const paramLabel = searchParams.get('destLabel');
    const q = searchParams.get('q');

    if (Number.isFinite(paramLat) && Number.isFinite(paramLng) && paramLat !== 0) {
      setDestCoords({ lat: paramLat, lng: paramLng });
      setDestLabel(paramLabel ?? `${paramLat.toFixed(4)}, ${paramLng.toFixed(4)}`);
      setDestQuery(paramLabel ?? '');
      setDestResults([]);
      setRoutes([]);
    } else if (q && q.trim().length >= 2) {
      setDestCoords(null);
      setDestLabel('');
      setDestQuery(q);
      setRoutes([]);
      void searchAddress(q, 'dest');
    }
  }, [searchParams, searchAddress]);

  const executeRoutePlan = useCallback(
    async (
      origin: { lat: number; lng: number; label: string },
      destination: { lat: number; lng: number; label: string }
    ) => {
      setLoadingRoutes(true);
      setError(null);
      try {
        const res = await api.routes.plan({
          origin,
          destination,
          mode: primaryMode,
          preferences: {
            avoidStairs,
            avoidSteepSlopes,
            preferRampsElevators,
          },
        });
        setRoutes(res.routes);
        if (res.routes[0]) {
          setSelectedRouteId(res.routes[0].id);
          await offlineDb.cacheRoutes(origin.label, destination.label, res.routes);
          await offlineDb.saveRecentDestination({
            label: destination.label,
            lat: destination.lat,
            lng: destination.lng,
          });
          notify({
            title: 'Accessible Routes Ready',
            message: `Route to ${destination.label}: ${formatDistance(res.routes[0].distanceMeters)}, ${formatDuration(res.routes[0].durationSeconds)}, score ${res.routes[0].accessibilityScore}/100.`,
            priority: 'MEDIUM',
            category: 'NAVIGATION',
            dedupeKey: `routes-planned-${destination.lat.toFixed(4)}-${destination.lng.toFixed(4)}`,
          });
        }
      } catch (err) {
        const cached = await offlineDb.getCachedRoutes();
        const exactMatch = cached.find(
          (c) =>
            c.originLabel === origin.label && c.destinationLabel === destination.label
        );
        if (exactMatch && exactMatch.routes.length > 0) {
          setRoutes(exactMatch.routes);
          setSelectedRouteId(exactMatch.routes[0]?.id ?? null);
          setError(
            `Live server unreachable. Showing cached route to ${destination.label} from offline storage.`
          );
        } else {
          setRoutes([]);
          const msg =
            err instanceof Error
              ? err.message
              : `Unable to generate a route to ${destination.label}.`;
          setError(msg);
          if (config.isBlind) announce(msg, { speak: true });
        }
      } finally {
        setLoadingRoutes(false);
      }
    },
    [
      announce,
      avoidStairs,
      avoidSteepSlopes,
      config.isBlind,
      notify,
      preferRampsElevators,
      primaryMode,
    ]
  );

  async function handlePlanRoutes(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    let resolvedOrigin: { lat: number; lng: number; label: string } | null = originCoords
      ? {
          lat: originCoords.lat,
          lng: originCoords.lng,
          label: originLabel || 'Origin',
        }
      : null;

    if (!resolvedOrigin && originLabel.trim().length >= 2) {
      const originMatches = await searchAddress(originLabel.trim(), 'origin');
      if (originMatches[0]) {
        resolvedOrigin = {
          lat: originMatches[0].lat,
          lng: originMatches[0].lng,
          label: originMatches[0].label,
        };
        setOriginCoords({ lat: resolvedOrigin.lat, lng: resolvedOrigin.lng });
        setOriginLabel(resolvedOrigin.label);
      } else {
        return;
      }
    } else if (!resolvedOrigin) {
      // Origin is empty: ask/offer GPS only when user submits without a starting address
      resolvedOrigin = await useCurrentGps(true);
      if (!resolvedOrigin) {
        const msg =
          'Please enter a starting address, click the GPS button, or tap on the map.';
        setError(msg);
        if (config.isBlind) announce(msg, { speak: true });
        return;
      }
    }

    let resolvedDest: { lat: number; lng: number; label: string } | null = destCoords
      ? {
          lat: destCoords.lat,
          lng: destCoords.lng,
          label: destLabel || destQuery || 'Destination',
        }
      : null;

    if (!resolvedDest) {
      const typedDest = (destLabel || destQuery).trim();
      if (typedDest.length < 2) {
        const msg = 'Please enter a valid destination address or landmark.';
        setError(msg);
        if (config.isBlind) announce(msg, { speak: true });
        return;
      }
      const destMatches = await searchAddress(typedDest, 'dest');
      if (destMatches[0]) {
        resolvedDest = {
          lat: destMatches[0].lat,
          lng: destMatches[0].lng,
          label: destMatches[0].label,
        };
        setDestCoords({ lat: resolvedDest.lat, lng: resolvedDest.lng });
        setDestLabel(resolvedDest.label);
        setDestQuery(resolvedDest.label);
      } else {
        return;
      }
    }

    await executeRoutePlan(resolvedOrigin, resolvedDest);
  }

  function startLiveNavigation(route: ScoredRouteOption) {
    localStorage.setItem(
      ACTIVE_ROUTE_KEY,
      JSON.stringify({
        route,
        origin: {
          lat: originCoords?.lat ?? route.coordinates[0][0],
          lng: originCoords?.lng ?? route.coordinates[0][1],
          label: originLabel || 'Starting Point',
        },
        destination: {
          lat: destCoords?.lat ?? route.coordinates[route.coordinates.length - 1][0],
          lng: destCoords?.lng ?? route.coordinates[route.coordinates.length - 1][1],
          label: destLabel || destQuery || 'Destination',
        },
        mode: primaryMode,
      })
    );
    navigate('/navigate');
  }

  const selectedRoute =
    routes.find((r) => r.id === selectedRouteId) ?? routes[0] ?? null;

  const mapCenter: [number, number] = originCoords
    ? [originCoords.lat, originCoords.lng]
    : destCoords
      ? [destCoords.lat, destCoords.lng]
      : [37.7785, -122.4175];

  const subtitleByProfile =
    config.navigationPresentation === 'AUDIO_FIRST'
      ? 'Audio-first accessible route planner — voice search & spoken route comparisons.'
      : config.navigationPresentation === 'VISUAL_FIRST'
        ? 'Visual-first route planner — barrier alerts, visual signage & vibration turn cues.'
        : config.navigationPresentation === 'COMMUNICATION_FIRST'
          ? 'Communication-first route planner — text search & shareable destination cards.'
          : 'Compare Safest, Fastest, and Balanced routes scored by verified barriers and infrastructure.';

  return (
    <AppShell title="Accessible Route Planner" subtitle={subtitleByProfile}>
      <div className="space-y-6">
        {/* Blind Audio-First Voice Search Bar */}
        {config.voiceNavigation === 'enabled' && (
          <VoiceAssistantWidget
            onSearchQuery={(q) => {
              setDestQuery(q);
              void searchAddress(q, 'dest');
            }}
          />
        )}

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Planning Form */}
          <Card variant="elevated" className={config.isBlind ? 'lg:col-span-12 space-y-5' : 'lg:col-span-5 space-y-5'}>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl brand-gradient-bg flex items-center justify-center text-white shadow-sm">
                  <Route className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-sm font-bold tracking-tight">Plan Accessible Trip</h2>
                  <p className="text-xs text-[var(--text-secondary)]">Safest, Balanced &amp; Fastest paths</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={config.isBlind ? 'purple' : config.isDeaf ? 'cyan' : config.isNonSpeaking ? 'teal' : 'blue'}>
                  {config.summaryLabel}
                </Badge>
                <Link
                  to="/settings"
                  className="text-xs font-semibold text-[#3867FF] hover:underline"
                >
                  Edit in Settings
                </Link>
              </div>
            </div>

            <form onSubmit={handlePlanRoutes} className="space-y-4">
              <div className="space-y-2">
                <FieldLabel htmlFor="origin-input">Starting Location</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    id="origin-input"
                    value={originLabel}
                    onChange={(e) => {
                      setOriginLabel(e.target.value);
                      setOriginCoords(null);
                      setOriginSearchResults([]);
                      setRoutes([]);
                    }}
                    placeholder="Enter starting address or click GPS button"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void searchAddress(originLabel, 'origin')}
                    aria-label="Search starting address"
                  >
                    <Search className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void useCurrentGps(true)}
                    aria-label="Use current GPS location"
                    title="Use Current GPS"
                  >
                    <Crosshair className="h-4 w-4 text-[#12BFA5]" />
                  </Button>
                </div>
                {locationNotice && (
                  <p className="text-xs rounded-xl bg-amber-500/12 border border-amber-500/25 px-3 py-2 text-amber-700 dark:text-amber-300">
                    {locationNotice} You can also search an address or pick a location on the map.
                  </p>
                )}
                {originSearchResults.length > 0 && (
                  <ul className="elevated-card rounded-xl p-1.5 space-y-1 max-h-40 overflow-y-auto" aria-label="Starting location matches">
                    {originSearchResults.map((r, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => {
                            setOriginCoords({ lat: r.lat, lng: r.lng });
                            setOriginLabel(r.label);
                            setOriginSearchResults([]);
                            setRoutes([]);
                            if (config.isBlind) announce(`Origin set to ${r.label}`, { speak: true });
                          }}
                          className="w-full text-left text-xs p-2.5 rounded-lg hover:bg-[#3867FF]/10 transition-colors cursor-pointer"
                        >
                          {r.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <FieldLabel htmlFor="dest-input">Destination</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    id="dest-input"
                    value={destLabel || destQuery}
                    onChange={(e) => {
                      setDestLabel('');
                      setDestCoords(null);
                      setDestResults([]);
                      setRoutes([]);
                      setError(null);
                      setDestQuery(e.target.value);
                    }}
                    placeholder="Enter hospital, transit station, street or landmark..."
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void searchAddress(destLabel || destQuery, 'dest')}
                    aria-label="Search destination"
                  >
                    <Search className="h-4 w-4" />
                  </Button>
                  {config.isNonSpeaking && (
                    <Button
                      type="button"
                      variant="outline"
                      aria-label="Show destination card to helper"
                      onClick={() =>
                        setCommCardText(
                          `Please take me to this destination: ${destLabel || destQuery || 'shown on my map'}.`
                        )
                      }
                    >
                      <Maximize2 className="h-4 w-4 text-[#12BFA5]" />
                    </Button>
                  )}
                </div>
                {destResults.length > 0 && (
                  <ul className="elevated-card rounded-xl p-1.5 space-y-1 max-h-44 overflow-y-auto" aria-label="Destination matches">
                    {destResults.map((r, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => {
                            const picked = { lat: r.lat, lng: r.lng, label: r.label };
                            setDestCoords({ lat: r.lat, lng: r.lng });
                            setDestLabel(r.label);
                            setDestQuery(r.label);
                            setDestResults([]);
                            if (config.isBlind) {
                              announce(`Destination set to ${r.label}`, { speak: true });
                            }
                            if (originCoords) {
                              void executeRoutePlan(
                                {
                                  lat: originCoords.lat,
                                  lng: originCoords.lng,
                                  label: originLabel || 'Origin',
                                },
                                picked
                              );
                            }
                          }}
                          className="w-full text-left text-xs p-2.5 rounded-lg hover:bg-[#3867FF]/10 transition-colors cursor-pointer"
                        >
                          {r.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Quick facility presets (works without interacting with map!) */}
                {(facilitiesQuery.data?.length ?? 0) > 0 && (
                  <div className="pt-1">
                    <p className="text-xs font-semibold text-[var(--text-secondary)] mb-2">
                      Quick Select Verified Accessible Destinations:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {facilitiesQuery.data!.slice(0, 4).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            const picked = {
                              lat: f.latitude,
                              lng: f.longitude,
                              label: f.name,
                            };
                            setDestCoords({ lat: f.latitude, lng: f.longitude });
                            setDestLabel(f.name);
                            setDestQuery(f.name);
                            setDestResults([]);
                            setRoutes([]);
                            if (config.isBlind) {
                              announce(`Selected ${f.name}`, { speak: true });
                            }
                            if (originCoords) {
                              void executeRoutePlan(
                                {
                                  lat: originCoords.lat,
                                  lng: originCoords.lng,
                                  label: originLabel || 'Origin',
                                },
                                picked
                              );
                            }
                          }}
                          className="text-xs font-medium rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 hover:border-[#3867FF] hover:text-[#3867FF] transition-colors cursor-pointer"
                        >
                          {f.name.split('—')[0].trim()}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Separate Route Surface / Mobility Restrictions */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3">
                <button
                  type="button"
                  onClick={() => setShowMobilityOptions((v) => !v)}
                  aria-expanded={showMobilityOptions}
                  className="w-full flex items-center justify-between text-xs font-bold text-[var(--text-primary)] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#3867FF]" aria-hidden="true" />
                    Route Surface &amp; Step-Free Filters
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    {showMobilityOptions ? 'Hide' : 'Customize'}
                  </span>
                </button>
                {showMobilityOptions && (
                  <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
                    <ToggleSwitch
                      id="route-avoid-stairs"
                      checked={avoidStairs}
                      onChange={setAvoidStairs}
                      label="Avoid Stairs"
                    />
                    <ToggleSwitch
                      id="route-avoid-slopes"
                      checked={avoidSteepSlopes}
                      onChange={setAvoidSteepSlopes}
                      label="Avoid Steep Slopes"
                    />
                    <ToggleSwitch
                      id="route-prefer-ramps"
                      checked={preferRampsElevators}
                      onChange={setPreferRampsElevators}
                      label="Prefer Ramps & Elevators"
                    />
                  </div>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-500/12 border border-red-500/25 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={loadingRoutes}>
                <Route className="h-5 w-5" aria-hidden="true" />
                {loadingRoutes ? 'Scoring Accessible Paths...' : 'Compare 3 Accessible Routes'}
              </Button>
            </form>
          </Card>

          {/* Interactive Map (Optional/Visual-First — never required for Blind users) */}
          {!config.isBlind && (
            <Card variant="elevated" className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--text-secondary)]">
                  Click anywhere on the map to pin origin (if unset) or destination.
                </p>
                <div className="flex items-center gap-2 text-xs">
                  <Badge tone="teal">Safest</Badge>
                  <Badge tone="blue">Balanced</Badge>
                  <Badge tone="orange">Fastest</Badge>
                </div>
              </div>

              <InteractiveMap
                center={mapCenter}
                userLocation={originCoords ? [originCoords.lat, originCoords.lng] : null}
                destination={
                  destCoords
                    ? {
                        lat: destCoords.lat,
                        lng: destCoords.lng,
                        label: destLabel || destQuery || 'Destination',
                      }
                    : null
                }
                facilities={facilitiesQuery.data ?? []}
                reports={reportsQuery.data?.reports ?? []}
                routes={routes}
                selectedRouteId={selectedRouteId}
                onSelectRoute={setSelectedRouteId}
                onMapClick={(lat, lng) => {
                  if (!originCoords) {
                    setOriginCoords({ lat, lng });
                    setOriginLabel(`Map Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
                  } else {
                    setDestCoords({ lat, lng });
                    setDestLabel(`Map Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
                  }
                }}
                heightClass="h-[370px] sm:h-[440px]"
              />
            </Card>
          )}
        </div>

        {/* Loading Skeleton during route comparison */}
        {loadingRoutes && (
          <div className="grid md:grid-cols-3 gap-4" aria-label="Calculating routes">
            <Skeleton className="h-56" />
            <Skeleton className="h-56" />
            <Skeleton className="h-56" />
          </div>
        )}

        {/* Route Comparison Cards */}
        {!loadingRoutes && routes.length > 0 ? (
          <section aria-label="Route Comparison Results" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold tracking-tight">Route Comparison</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Scored across slope, stairs, tactile crossings, and verified community reports
                </p>
              </div>
              {config.spokenAlerts !== 'disabled' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const summary = routes
                      .map(
                        (r) =>
                          `${r.profile} route: ${formatDistance(r.distanceMeters)}, ${formatDuration(r.durationSeconds)}, accessibility score ${r.accessibilityScore} out of 100.`
                      )
                      .join(' ');
                    speakText(summary, {
                      volume: preferences.alertVolume,
                      lang: preferences.preferredLanguage,
                    });
                  }}
                >
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                  Speak Route Options
                </Button>
              )}
            </div>
            <div className="grid md:grid-cols-3 gap-4">
              {routes.map((route) => {
                const isSelected = selectedRoute?.id === route.id;
                const scoreTone =
                  route.accessibilityScore >= 80
                    ? 'teal'
                    : route.accessibilityScore >= 60
                      ? 'orange'
                      : 'red';
                const profileAccent =
                  route.profile === 'SAFEST'
                    ? 'from-[#12BFA5] to-[#25C9E8]'
                    : route.profile === 'BALANCED'
                      ? 'from-[#3867FF] to-[#8057F5]'
                      : 'from-[#FF9B54] to-[#f59e0b]';
                return (
                  <Card
                    key={route.id}
                    variant={isSelected ? 'elevated' : 'default'}
                    className={`relative overflow-hidden space-y-4 transition-all ${
                      isSelected ? 'ring-2 ring-[#3867FF] border-[#3867FF]' : 'hover:-translate-y-0.5'
                    }`}
                  >
                    <div className={`h-1.5 -mx-5 -mt-5 mb-3 bg-gradient-to-r ${profileAccent}`} aria-hidden="true" />
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Badge tone={route.profile === 'SAFEST' ? 'teal' : route.profile === 'BALANCED' ? 'blue' : 'orange'}>
                          {route.profile}
                        </Badge>
                        <h3 className="text-base font-bold mt-2">{route.title}</h3>
                      </div>
                      <Badge tone={scoreTone}>{route.accessibilityScore}/100</Badge>
                    </div>

                    {/* Score progress bar */}
                    <div className="space-y-1">
                      <div className="h-1.5 rounded-full bg-[var(--border-subtle)] overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${profileAccent}`}
                          style={{ width: `${Math.min(100, Math.max(8, route.accessibilityScore))}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-sm">
                      <div className="elevated-card rounded-xl p-2.5">
                        <span className="block text-[11px] uppercase tracking-wide text-[var(--text-secondary)]">Distance</span>
                        <strong className="text-base">{formatDistance(route.distanceMeters)}</strong>
                      </div>
                      <div className="elevated-card rounded-xl p-2.5">
                        <span className="block text-[11px] uppercase tracking-wide text-[var(--text-secondary)]">Duration</span>
                        <strong className="text-base">{formatDuration(route.durationSeconds)}</strong>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {route.explanation}
                    </p>

                    {route.isFallbackEstimate && (
                      <div className="rounded-xl bg-amber-500/12 border border-amber-500/25 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200">
                        Estimated geometry: Live OSRM street graph was unreachable; physical street features may be unknown.
                      </div>
                    )}

                    <div className="flex gap-2 pt-1">
                      <Button
                        type="button"
                        variant={isSelected ? 'secondary' : 'outline'}
                        size="sm"
                        className="flex-1"
                        onClick={() => setSelectedRouteId(route.id)}
                      >
                        {isSelected ? 'Selected' : 'Inspect'}
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        onClick={() => startLiveNavigation(route)}
                      >
                        <Navigation className="h-4 w-4" aria-hidden="true" />
                        Start
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>
        ) : !loadingRoutes && !routes.length ? (
          <EmptyState
            icon={<Route className="h-6 w-6" />}
            title="Compare accessible paths before you walk"
            description="Choose a starting point and destination above (or tap one of the verified quick-select places) to score Safest, Balanced, and Fastest routes."
          />
        ) : null}

        {/* Selected Route Factor Breakdown */}
        {selectedRoute && (
          <Card variant="elevated" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Badge tone="purple" className="mb-1.5">Factor Provenance</Badge>
                <h2 className="text-lg font-bold tracking-tight">
                  Infrastructure &amp; Scoring Breakdown — {selectedRoute.title}
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {config.isNonSpeaking && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      setCommCardText(
                        `Please guide me to ${destLabel || destQuery || 'my destination'} (${formatDistance(selectedRoute.distanceMeters)}).`
                      )
                    }
                  >
                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                    Show Destination Card
                  </Button>
                )}
                <Button onClick={() => startLiveNavigation(selectedRoute)}>
                  <Navigation className="h-4 w-4" aria-hidden="true" />
                  Start Live Navigation
                </Button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
              {[
                {
                  label: 'Stairs',
                  value:
                    selectedRoute.factors.stairsCount === null
                      ? 'Unknown'
                      : `${selectedRoute.factors.stairsCount} segment(s)`,
                  source: selectedRoute.factors.stairsSource,
                },
                {
                  label: 'Ramps / Step-Free',
                  value:
                    selectedRoute.factors.rampsAvailable === null
                      ? 'Unknown'
                      : `${selectedRoute.factors.rampsAvailable} mapped`,
                  source: selectedRoute.factors.rampsSource,
                },
                {
                  label: 'Surface Condition',
                  value: selectedRoute.factors.surfaceCondition,
                  source: selectedRoute.factors.surfaceSource,
                },
                {
                  label: 'Max Slope',
                  value:
                    selectedRoute.factors.maxSlopePercent === null
                      ? 'Unknown'
                      : `${selectedRoute.factors.maxSlopePercent}%`,
                  source: selectedRoute.factors.slopeSource,
                },
                {
                  label: 'Reported Obstacles',
                  value: `${selectedRoute.factors.reportedObstaclesCount} nearby`,
                  source: selectedRoute.factors.obstaclesSource,
                },
                {
                  label: 'Tactile Crossings',
                  value:
                    selectedRoute.factors.accessibleCrossingsCount === null
                      ? 'Unknown'
                      : `${selectedRoute.factors.accessibleCrossingsCount} mapped`,
                  source: selectedRoute.factors.crossingsSource,
                },
              ].map((item) => (
                <div key={item.label} className="elevated-card rounded-xl p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">{item.label}</span>
                    <Badge tone={item.source === 'UNKNOWN' ? 'slate' : item.source === 'VERIFIED_REPORT' ? 'teal' : 'blue'}>
                      {item.source === 'UNKNOWN' ? (
                        <HelpCircle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      )}
                      {item.source.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                  <p className="font-bold text-base">{item.value}</p>
                </div>
              ))}
            </div>

            {selectedRoute.knownBarriers.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-bold flex items-center gap-1.5 text-red-600 dark:text-red-400">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Known Barriers Near Route
                </h3>
                <ul className="space-y-1.5">
                  {selectedRoute.knownBarriers.map((b) => (
                    <li
                      key={b.id}
                      className="elevated-card rounded-xl p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        <strong>{b.category.replace(/_/g, ' ')}:</strong> {b.description}
                      </span>
                      <Badge tone={b.verificationStatus === 'VERIFIED' ? 'red' : 'amber'}>
                        {b.verificationStatus}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selectedRoute.availableFacilities.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-bold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Accessible Facilities Along Route
                </h3>
                <div className="flex flex-wrap gap-2">
                  {selectedRoute.availableFacilities.map((f) => (
                    <Badge key={f.id} tone="teal">
                      {f.name}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </Card>
        )}

        {commCardText && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 hero-mesh-bg text-white p-6 flex flex-col items-center justify-center text-center gap-6"
          >
            <Badge tone="cyan">Destination Card</Badge>
            <p className="text-3xl sm:text-5xl font-extrabold max-w-3xl leading-tight">{commCardText}</p>
            <div className="flex gap-3">
              <Button size="lg" onClick={() => speakText(commCardText)}>
                <Volume2 className="h-5 w-5" aria-hidden="true" />
                Speak Aloud
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="bg-white/10 text-white border-white/25 hover:bg-white/20"
                onClick={() => setCommCardText(null)}
              >
                <X className="h-5 w-5" aria-hidden="true" />
                Close
              </Button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
