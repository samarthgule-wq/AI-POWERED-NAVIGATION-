import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
  Volume2,
  X,
} from 'lucide-react';
import type {
  AccessibilityMode,
  GeocodeResult,
  ScoredRouteOption,
} from '../types';
import { AppShell } from '../components/layout/AppShell';
import { InteractiveMap } from '../components/map/InteractiveMap';
import { VoiceAssistantWidget } from '../components/voice/VoiceAssistantWidget';
import {
  Badge,
  Button,
  Card,
  FieldLabel,
  Input,
  Select,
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

  const [mode, setMode] = useState<AccessibilityMode>(primaryMode);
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
    setMode(primaryMode);
  }, [primaryMode]);

  useEffect(() => {
    void useCurrentGps(false);
  }, []);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q) {
      setDestQuery(q);
      void searchAddress(q, 'dest');
    }
  }, [searchParams]);

  async function useCurrentGps(speak = true) {
    setLocationNotice('Requesting browser GPS...');
    const res = await requestBrowserLocation();
    if (res.state === 'GRANTED') {
      setOriginCoords({ lat: res.coords.lat, lng: res.coords.lng });
      setOriginLabel(
        `Current GPS (${res.coords.lat.toFixed(4)}, ${res.coords.lng.toFixed(4)})`
      );
      setLocationNotice(null);
      if (speak) {
        announce('Using current GPS location as starting point.', {
          speak: config.spokenAlerts === 'enabled',
        });
      }
    } else if (res.state === 'DENIED' || res.state === 'UNAVAILABLE') {
      setLocationNotice(res.reason);
      if (speak && config.isBlind) {
        announce(res.reason, { speak: true });
      }
    }
  }

  async function searchAddress(query: string, target: 'origin' | 'dest') {
    if (query.trim().length < 2) return;
    try {
      const res = await api.routes.geocode(query.trim());
      if (target === 'origin') {
        setOriginSearchResults(res.results);
      } else {
        setDestResults(res.results);
        if (config.isBlind && res.results.length > 0) {
          announce(`Found ${res.results.length} matching destination(s). First match: ${res.results[0].label}.`, {
            speak: true,
          });
        }
      }
    } catch {
      const msg = 'Address search failed. Check connectivity or pick a facility below.';
      setError(msg);
      if (config.isBlind) announce(msg, { speak: true });
    }
  }

  async function handlePlanRoutes(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!originCoords) {
      const msg = 'Please allow GPS or search/click on the map to set your starting location.';
      setError(msg);
      if (config.isBlind) announce(msg, { speak: true });
      return;
    }
    if (!destCoords) {
      const msg = 'Please search and select a destination first.';
      setError(msg);
      if (config.isBlind) announce(msg, { speak: true });
      return;
    }

    setLoadingRoutes(true);
    try {
      const res = await api.routes.plan({
        origin: {
          lat: originCoords.lat,
          lng: originCoords.lng,
          label: originLabel || 'Origin',
        },
        destination: {
          lat: destCoords.lat,
          lng: destCoords.lng,
          label: destLabel || destQuery || 'Destination',
        },
        mode,
        preferences: {
          avoidStairs: preferences.avoidStairs,
          avoidSteepSlopes: preferences.avoidSteepSlopes,
          preferRampsElevators: preferences.preferRampsElevators,
        },
      });
      setRoutes(res.routes);
      if (res.routes[0]) {
        setSelectedRouteId(res.routes[0].id);
        await offlineDb.cacheRoutes(
          originLabel || 'Origin',
          destLabel || destQuery || 'Destination',
          res.routes
        );
        await offlineDb.saveRecentDestination({
          label: destLabel || destQuery || 'Destination',
          lat: destCoords.lat,
          lng: destCoords.lng,
        });
        notify({
          title: 'Accessible Routes Ready',
          message: `Found ${res.routes.length} routes. Safest route has accessibility score ${res.routes[0].accessibilityScore}/100 and distance ${formatDistance(res.routes[0].distanceMeters)}.`,
          priority: 'MEDIUM',
          category: 'NAVIGATION',
          dedupeKey: `routes-planned-${destCoords.lat}-${destCoords.lng}`,
        });
      }
    } catch (err) {
      const cached = await offlineDb.getCachedRoutes();
      if (cached.length > 0) {
        setRoutes(cached[0].routes);
        setSelectedRouteId(cached[0].routes[0]?.id ?? null);
        setError(
          'Live server unreachable. Showing your most recent cached route from offline storage.'
        );
      } else {
        const msg = err instanceof Error ? err.message : 'Unable to plan routes.';
        setError(msg);
        if (config.isBlind) announce(msg, { speak: true });
      }
    } finally {
      setLoadingRoutes(false);
    }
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
        mode,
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
          <Card className={config.isBlind ? 'lg:col-span-12 space-y-4' : 'lg:col-span-5 space-y-4'}>
            <form onSubmit={handlePlanRoutes} className="space-y-4">
              <div>
                <FieldLabel htmlFor="route-mode">Accessibility Mode</FieldLabel>
                <Select
                  id="route-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as AccessibilityMode)}
                >
                  <option value="DEAF">Deaf / Hard of Hearing (Visual + Vibration)</option>
                  <option value="BLIND">Blind / Low Vision (Audio Pedestrian)</option>
                  <option value="NON_SPEAKING">Non-Speaking (Text + Accessible Places)</option>
                  <option value="WHEELCHAIR">Wheelchair Accessible</option>
                  <option value="VISUALLY_IMPAIRED">Visually Impaired</option>
                  <option value="MOBILITY_ASSISTANCE">General Mobility Assistance</option>
                  <option value="OTHER">Other Accessibility Requirements</option>
                  <option value="STANDARD">Standard Navigation</option>
                </Select>
              </div>

              <div className="space-y-2">
                <FieldLabel htmlFor="origin-input">Starting Location</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    id="origin-input"
                    value={originLabel}
                    onChange={(e) => setOriginLabel(e.target.value)}
                    placeholder="Search start address or use GPS"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => searchAddress(originLabel, 'origin')}
                    aria-label="Search starting address"
                  >
                    <Search className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => useCurrentGps(true)}
                    aria-label="Use current GPS location"
                    title="Use Current GPS"
                  >
                    <Crosshair className="h-4 w-4" />
                  </Button>
                </div>
                {locationNotice && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {locationNotice} You can also search an address or pick a verified place below.
                  </p>
                )}
                {originSearchResults.length > 0 && (
                  <ul className="elevated-card rounded-xl p-1.5 space-y-1 max-h-40 overflow-y-auto">
                    {originSearchResults.map((r, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => {
                            setOriginCoords({ lat: r.lat, lng: r.lng });
                            setOriginLabel(r.label);
                            setOriginSearchResults([]);
                            if (config.isBlind) announce(`Origin set to ${r.label}`, { speak: true });
                          }}
                          className="w-full text-left text-xs p-2 rounded-lg hover:bg-blue-500/10 cursor-pointer"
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
                      setDestQuery(e.target.value);
                    }}
                    placeholder="Search hospital, transit station, address..."
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => searchAddress(destLabel || destQuery, 'dest')}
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
                      <Maximize2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                {destResults.length > 0 && (
                  <ul className="elevated-card rounded-xl p-1.5 space-y-1 max-h-44 overflow-y-auto">
                    {destResults.map((r, i) => (
                      <li key={i}>
                        <button
                          type="button"
                          onClick={() => {
                            setDestCoords({ lat: r.lat, lng: r.lng });
                            setDestLabel(r.label);
                            setDestResults([]);
                            if (config.isBlind) {
                              announce(`Destination set to ${r.label}`, { speak: true });
                            }
                          }}
                          className="w-full text-left text-xs p-2 rounded-lg hover:bg-blue-500/10 cursor-pointer"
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
                    <p className="text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                      Quick Select Verified Accessible Destinations:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {facilitiesQuery.data!.slice(0, 4).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setDestCoords({ lat: f.latitude, lng: f.longitude });
                            setDestLabel(f.name);
                            if (config.isBlind) {
                              announce(`Selected ${f.name}`, { speak: true });
                            }
                          }}
                          className="text-xs rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 hover:border-[#2563EB] cursor-pointer"
                        >
                          {f.name.split('—')[0].trim()}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-500/15 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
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
            <Card className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[var(--text-secondary)]">
                  Tip: Click on the map to set origin (if unset) or destination coordinates.
                </p>
                <div className="flex items-center gap-2 text-xs">
                  <Badge tone="green">Safest</Badge>
                  <Badge tone="blue">Balanced</Badge>
                  <Badge tone="amber">Fastest</Badge>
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
                heightClass="h-[360px] sm:h-[430px]"
              />
            </Card>
          )}
        </div>

        {/* Route Comparison Cards */}
        {routes.length > 0 && (
          <section aria-label="Route Comparison Results" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">Route Comparison</h2>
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
                    ? 'green'
                    : route.accessibilityScore >= 60
                      ? 'amber'
                      : 'red';
                return (
                  <Card
                    key={route.id}
                    className={`space-y-4 transition-all ${
                      isSelected ? 'ring-2 ring-[#2563EB] border-[#2563EB]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Badge tone={route.profile === 'SAFEST' ? 'green' : route.profile === 'BALANCED' ? 'blue' : 'amber'}>
                          {route.profile}
                        </Badge>
                        <h3 className="text-base font-bold mt-1.5">{route.title}</h3>
                      </div>
                      <Badge tone={scoreTone}>Score {route.accessibilityScore}/100</Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="elevated-card rounded-xl p-2.5">
                        <span className="block text-xs text-[var(--text-secondary)]">Distance</span>
                        <strong>{formatDistance(route.distanceMeters)}</strong>
                      </div>
                      <div className="elevated-card rounded-xl p-2.5">
                        <span className="block text-xs text-[var(--text-secondary)]">Duration</span>
                        <strong>{formatDuration(route.durationSeconds)}</strong>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {route.explanation}
                    </p>

                    {route.isFallbackEstimate && (
                      <div className="rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200">
                        Estimated geometry: Live OSRM street graph was unreachable; physical street features may be unknown.
                      </div>
                    )}

                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant={isSelected ? 'secondary' : 'outline'}
                        size="sm"
                        className="flex-1"
                        onClick={() => setSelectedRouteId(route.id)}
                      >
                        Inspect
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
        )}

        {/* Selected Route Factor Breakdown */}
        {selectedRoute && (
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">
                Infrastructure Provenance &amp; Scoring Breakdown — {selectedRoute.title}
              </h2>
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
                <div key={item.label} className="elevated-card rounded-xl p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[var(--text-secondary)]">{item.label}</span>
                    <Badge tone={item.source === 'UNKNOWN' ? 'slate' : item.source === 'VERIFIED_REPORT' ? 'green' : 'blue'}>
                      {item.source === 'UNKNOWN' ? (
                        <HelpCircle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      )}
                      {item.source.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                  <p className="font-bold">{item.value}</p>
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
                    <Badge key={f.id} tone="green">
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
            className="fixed inset-0 z-50 bg-[#0A1628] text-white p-6 flex flex-col items-center justify-center text-center gap-6"
          >
            <p className="text-3xl sm:text-5xl font-extrabold max-w-3xl">{commCardText}</p>
            <div className="flex gap-3">
              <Button size="lg" onClick={() => speakText(commCardText)}>
                <Volume2 className="h-5 w-5" aria-hidden="true" />
                Speak Aloud
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="bg-white/10 text-white border-slate-500"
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
