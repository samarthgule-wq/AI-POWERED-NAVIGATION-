import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  Crosshair,
  MapPin,
  Navigation,
  PhoneCall,
  Route,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { InteractiveMap } from '../components/map/InteractiveMap';
import { VoiceAssistantWidget } from '../components/voice/VoiceAssistantWidget';
import { DeafDashboard } from '../components/experiences/DeafDashboard';
import { BlindDashboard } from '../components/experiences/BlindDashboard';
import { NonSpeakingDashboard } from '../components/experiences/NonSpeakingDashboard';
import { CombinedDashboard } from '../components/experiences/CombinedDashboard';
import { Badge, Button, Card, Input } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { useAccessibility } from '../contexts/AccessibilityContext';
import { api } from '../lib/api';
import { requestBrowserLocation, type GeolocationStatus } from '../lib/geo';
import { offlineDb, type CachedDestination } from '../lib/offlineDb';

const DEFAULT_MAP_CENTER: [number, number] = [37.7785, -122.4175];

function StandardDashboardContent() {
  const { preferences, primaryMode, announce } = useAccessibility();
  const navigate = useNavigate();

  const [geoStatus, setGeoStatus] = useState<GeolocationStatus>({ state: 'IDLE' });
  const [searchQuery, setSearchQuery] = useState('');
  const [recentDestinations, setRecentDestinations] = useState<CachedDestination[]>([]);

  const facilitiesQuery = useQuery({
    queryKey: ['facilities'],
    queryFn: async () => {
      const res = await api.facilities.list();
      await offlineDb.cacheFacilities(res.facilities);
      return res.facilities;
    },
  });

  const reportsQuery = useQuery({
    queryKey: ['reports'],
    queryFn: () => api.reports.list(),
  });

  useEffect(() => {
    offlineDb.getRecentDestinations().then(setRecentDestinations);
    void handleDetectLocation(false);
  }, []);

  async function handleDetectLocation(speakResult = true) {
    setGeoStatus({ state: 'REQUESTING' });
    const status = await requestBrowserLocation();
    setGeoStatus(status);
    if (status.state === 'GRANTED' && speakResult) {
      announce(
        `Location updated. Accuracy within ${status.coords.accuracy ?? 'unknown'} meters.`
      );
    } else if (
      (status.state === 'DENIED' || status.state === 'UNAVAILABLE') &&
      speakResult
    ) {
      announce(status.reason, { speak: false });
    }
  }

  function handleDestinationSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate(`/routes?q=${encodeURIComponent(searchQuery.trim())}`);
  }

  const userLatLng: [number, number] | null =
    geoStatus.state === 'GRANTED'
      ? [geoStatus.coords.lat, geoStatus.coords.lng]
      : null;
  const mapCenter = userLatLng ?? DEFAULT_MAP_CENTER;

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-bold flex items-center gap-2">
                <Crosshair className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
                Current Location Status
              </h2>
              {geoStatus.state === 'GRANTED' ? (
                <p className="text-sm text-emerald-700 dark:text-emerald-300 font-medium">
                  GPS Active: {geoStatus.coords.lat.toFixed(5)},{' '}
                  {geoStatus.coords.lng.toFixed(5)} (&plusmn;
                  {geoStatus.coords.accuracy}m)
                </p>
              ) : geoStatus.state === 'REQUESTING' ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  Requesting browser location permission...
                </p>
              ) : geoStatus.state === 'DENIED' || geoStatus.state === 'UNAVAILABLE' ? (
                <p className="text-sm text-amber-700 dark:text-amber-300" role="status">
                  {geoStatus.reason}
                </p>
              ) : (
                <p className="text-sm text-[var(--text-secondary)]">
                  GPS not yet requested.
                </p>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleDetectLocation(true)}
            >
              <Crosshair className="h-4 w-4" aria-hidden="true" />
              Refresh GPS
            </Button>
          </div>

          <form onSubmit={handleDestinationSubmit} className="flex flex-col sm:flex-row gap-2.5">
            <label htmlFor="dashboard-dest-search" className="sr-only">
              Search destination
            </label>
            <div className="relative flex-1">
              <Search
                className="h-4 w-4 absolute left-3.5 top-3.5 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <Input
                id="dashboard-dest-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Where would you like to go? (e.g. Civic Hospital, Transit Station)"
                className="pl-10"
              />
            </div>
            <Button type="submit" size="md">
              <Route className="h-4 w-4" aria-hidden="true" />
              Plan Accessible Route
            </Button>
          </form>

          <VoiceAssistantWidget
            compact
            onSearchQuery={(q) => navigate(`/routes?q=${encodeURIComponent(q)}`)}
          />
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Accessibility Status</h2>
            <Badge tone="blue">{primaryMode.replace(/_/g, ' ')}</Badge>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {preferences.modes.map((m) => (
              <Badge key={m} tone="slate">
                {m.replace(/_/g, ' ')}
              </Badge>
            ))}
            {preferences.avoidStairs && <Badge tone="green">Avoid Stairs</Badge>}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button variant="primary" size="sm" onClick={() => navigate('/vision')}>
              <Camera className="h-4 w-4" aria-hidden="true" />
              AI Vision
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/navigate')}>
              <Navigation className="h-4 w-4" aria-hidden="true" />
              Live Nav
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate('/reports')}>
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Report Barrier
            </Button>
            <Button variant="danger" size="sm" onClick={() => navigate('/emergency')}>
              <PhoneCall className="h-4 w-4" aria-hidden="true" />
              Emergency
            </Button>
          </div>
        </Card>
      </div>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">Live Surroundings Map</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Green markers: Accessible facilities &bull; Red/Amber markers: Community barrier reports
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate('/facilities')}>
            <MapPin className="h-4 w-4" aria-hidden="true" />
            All Facilities ({facilitiesQuery.data?.length ?? 0})
          </Button>
        </div>
        <InteractiveMap
          center={mapCenter}
          userLocation={userLatLng}
          facilities={facilitiesQuery.data ?? []}
          reports={reportsQuery.data?.reports ?? []}
          heightClass="h-[340px] sm:h-[420px]"
        />
      </Card>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Recent Destinations</h2>
            <Button variant="ghost" size="sm" onClick={() => navigate('/history')}>
              View History
            </Button>
          </div>
          {recentDestinations.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No recent destinations cached on this device yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {recentDestinations.map((dest) => (
                <li key={dest.id}>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/routes?destLat=${dest.lat}&destLng=${dest.lng}&destLabel=${encodeURIComponent(dest.label)}`
                      )
                    }
                    className="w-full text-left elevated-card rounded-xl p-3 hover:border-[#2563EB] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-sm font-medium truncate">{dest.label}</span>
                    <Route className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Nearby Accessible Facilities</h2>
            <Button variant="ghost" size="sm" onClick={() => navigate('/facilities')}>
              Explore All
            </Button>
          </div>
          <div className="space-y-2">
            {(facilitiesQuery.data ?? []).slice(0, 4).map((fac) => (
              <div
                key={fac.id}
                className="elevated-card rounded-xl p-3 flex items-start justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-bold">{fac.name}</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {fac.address} &bull; {fac.category.replace(/_/g, ' ')}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    navigate(
                      `/routes?destLat=${fac.latitude}&destLng=${fac.longitude}&destLabel=${encodeURIComponent(fac.name)}`
                    )
                  }
                >
                  Go
                </Button>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { user, loading } = useAuth();
  const { resolvedExperience } = useAccessibility();
  const navigate = useNavigate();

  if (!loading && user && !user.onboarded) {
    return <Navigate to="/onboarding" replace />;
  }

  const subtitleByExperience: Record<typeof resolvedExperience, string> = {
    DEAF: 'Visual alerts, vibration notifications, live speech-to-text captions & sign language.',
    BLIND: 'Audio-first controls, spoken surroundings, voice commands & AI obstacle warnings.',
    NON_SPEAKING: 'Communication-first text-to-speech, quick cards, picture board & AI suggestions.',
    COMBINED: 'Combined multi-accessibility workspace tailored to all of your selected needs.',
    STANDARD: 'Accessible mobility routing, AI Vision, and community infrastructure intelligence.',
  };

  return (
    <AppShell
      title={`Welcome${user ? `, ${user.fullName.split(' ')[0]}` : ' to NAVIGUIDE AI'}`}
      subtitle={subtitleByExperience[resolvedExperience]}
    >
      {!user?.onboarded && (
        <div className="mb-5 rounded-2xl border border-blue-500/40 bg-blue-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <ShieldAlert className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
            <span>
              Want a tailored Deaf, Blind, or Non-Speaking experience? Complete the quick personalization wizard.
            </span>
          </div>
          <Button size="sm" onClick={() => navigate('/onboarding')}>
            Personalize Experience
          </Button>
        </div>
      )}

      {resolvedExperience === 'DEAF' && <DeafDashboard />}
      {resolvedExperience === 'BLIND' && <BlindDashboard />}
      {resolvedExperience === 'NON_SPEAKING' && <NonSpeakingDashboard />}
      {resolvedExperience === 'COMBINED' && <CombinedDashboard />}
      {resolvedExperience === 'STANDARD' && <StandardDashboardContent />}
    </AppShell>
  );
}
