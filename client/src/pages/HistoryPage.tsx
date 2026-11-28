import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Clock, Route, Trash2 } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  FieldLabel,
  Input,
} from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';
import { formatDistance, formatDuration } from '../lib/geo';

export function HistoryPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [label, setLabel] = useState('');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState('37.7793');
  const [lng, setLng] = useState('-122.4192');

  const historyQuery = useQuery({
    queryKey: ['history'],
    queryFn: () => api.history.list(),
    enabled: Boolean(user),
  });

  const destinationsQuery = useQuery({
    queryKey: ['saved-destinations'],
    queryFn: () => api.history.listDestinations(),
    enabled: Boolean(user),
  });

  async function handleSaveDestination(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim() || !address.trim()) return;
    await api.history.saveDestination({
      label: label.trim(),
      address: address.trim(),
      latitude: Number(lat),
      longitude: Number(lng),
    });
    setLabel('');
    setAddress('');
    void queryClient.invalidateQueries({ queryKey: ['saved-destinations'] });
  }

  async function handleDeleteDestination(id: string) {
    await api.history.deleteDestination(id);
    void queryClient.invalidateQueries({ queryKey: ['saved-destinations'] });
  }

  if (!user) {
    return (
      <AppShell
        title="Navigation History"
        subtitle="Track completed accessible trips and manage saved destinations."
      >
        <Card className="max-w-lg mx-auto text-center space-y-4 py-10">
          <h2 className="text-lg font-bold">Sign in to view your synced trip history</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Your saved destinations and completed accessible routes are linked to your account.
          </p>
          <Button onClick={() => navigate('/auth')}>Sign In</Button>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Navigation History & Saved Places"
      subtitle="Review past accessible trips and quickly launch routes to saved destinations."
    >
      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="space-y-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Clock className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
            Recent Trips
          </h2>
          {(historyQuery.data?.history.length ?? 0) === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No completed live navigation trips recorded yet.
            </p>
          ) : (
            <div className="space-y-3">
              {historyQuery.data!.history.map((item) => (
                <div key={item.id} className="elevated-card rounded-xl p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm">
                        {item.originLabel} &rarr; {item.destinationLabel}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {new Date(item.createdAt).toLocaleString()} &bull; {item.mode.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <Badge tone="green">Score {item.accessibilityScore}/100</Badge>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>
                      {formatDistance(item.distanceMeters)} &bull; {formatDuration(item.durationSeconds)} &bull; Reroutes: {item.reroutedCount}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        navigate(
                          `/routes?destLat=${item.destinationLat}&destLng=${item.destinationLng}&destLabel=${encodeURIComponent(item.destinationLabel)}`
                        )
                      }
                    >
                      <Route className="h-3.5 w-3.5" aria-hidden="true" />
                      Re-plan
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Bookmark className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
            Saved Destinations
          </h2>

          <form onSubmit={handleSaveDestination} className="elevated-card rounded-xl p-3.5 space-y-3">
            <div className="grid sm:grid-cols-2 gap-2">
              <div>
                <FieldLabel htmlFor="save-label">Label</FieldLabel>
                <Input
                  id="save-label"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Clinic / Work / Home"
                />
              </div>
              <div>
                <FieldLabel htmlFor="save-addr">Address</FieldLabel>
                <Input
                  id="save-addr"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="100 Civic Center Plaza"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel htmlFor="save-lat">Latitude</FieldLabel>
                <Input id="save-lat" value={lat} onChange={(e) => setLat(e.target.value)} />
              </div>
              <div>
                <FieldLabel htmlFor="save-lng">Longitude</FieldLabel>
                <Input id="save-lng" value={lng} onChange={(e) => setLng(e.target.value)} />
              </div>
            </div>
            <Button type="submit" size="sm">
              Save Destination
            </Button>
          </form>

          <div className="space-y-2.5">
            {(destinationsQuery.data?.destinations ?? []).map((dest) => (
              <div
                key={dest.id}
                className="elevated-card rounded-xl p-3 flex items-center justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-sm">{dest.label}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{dest.address}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() =>
                      navigate(
                        `/routes?destLat=${dest.latitude}&destLng=${dest.longitude}&destLabel=${encodeURIComponent(dest.label)}`
                      )
                    }
                  >
                    Go
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Delete ${dest.label}`}
                    onClick={() => handleDeleteDestination(dest.id)}
                  >
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
