import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Camera,
  Ear,
  History,
  MapPin,
  Mic,
  Navigation,
  RotateCcw,
  Search,
  ShieldAlert,
  Volume2,
} from 'lucide-react';
import { Badge, Button, Card, Input } from '../../components/ui/Primitives';
import {
  useAccessibility,
  useAccessibilityConfig,
  useNotificationEngine,
} from '../../contexts/AccessibilityContext';
import { api } from '../../lib/api';
import {
  formatDistance,
  haversineDistanceMeters,
  requestBrowserLocation,
  type GeolocationStatus,
} from '../../lib/geo';
import {
  isSpeechRecognitionSupported,
  parseVoiceCommand,
  speakText,
  startVoiceListener,
} from '../../lib/speech';
import {
  triggerDeviceVibration,
  VIBRATION_PATTERNS,
} from '../../lib/alertEngine';

export function BlindDashboard() {
  const navigate = useNavigate();
  const { preferences, announce, liveMessage } = useAccessibility();
  const config = useAccessibilityConfig();
  const { notify } = useNotificationEngine();

  const [geoStatus, setGeoStatus] = useState<GeolocationStatus>({ state: 'IDLE' });
  const [voiceState, setVoiceState] = useState<'READY' | 'LISTENING' | 'SPEAKING'>('READY');
  const [lastSpoken, setLastSpoken] = useState(
    'Blind audio-first mode ready. Select Start Navigation, Search Destination using Voice, Start AI Camera, Describe Surroundings, Emergency Assistance, or Repeat Last Instruction.'
  );
  const [spokenInput, setSpokenInput] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const facilitiesQuery = useQuery({
    queryKey: ['facilities'],
    queryFn: () => api.facilities.list().then((r) => r.facilities),
  });

  const reportsQuery = useQuery({
    queryKey: ['reports'],
    queryFn: () => api.reports.list(),
  });

  const historyQuery = useQuery({
    queryKey: ['history'],
    queryFn: () => api.history.list().then((r) => r.history),
  });

  function speakPriority(message: string, interrupt = true) {
    setLastSpoken(message);
    setVoiceState('SPEAKING');
    announce(message, { speak: true, interrupt });
    window.setTimeout(() => setVoiceState('READY'), 2200);
  }

  useEffect(() => {
    void requestBrowserLocation().then((status) => {
      setGeoStatus(status);
      if (status.state === 'DENIED') {
        announce('Location permission denied. You can still search destinations by voice or text.', {
          speak: false,
        });
      }
    });
    if (config.spokenAlerts === 'enabled') {
      speakText(
        'Blind audio-first mode active. Controls in priority order: 1 Start Navigation, 2 Search Destination using Voice, 3 Start AI Camera, 4 Describe Surroundings, 5 Emergency Assistance, 6 Repeat Last Instruction.',
        {
          volume: preferences.alertVolume,
          lang: preferences.preferredLanguage,
          rate: preferences.communicationPreferences?.speechRate ?? 0.98,
          interrupt: false,
        }
      );
    }
  }, []);

  function handleDescribeSurroundings() {
    if (config.vibrationAlerts === 'enabled') {
      triggerDeviceVibration([...VIBRATION_PATTERNS.ROUTE_CHANGE]);
    }
    const facilities = facilitiesQuery.data ?? [];
    const reports = (reportsQuery.data?.reports ?? []).filter(
      (r) => r.verificationStatus !== 'REJECTED'
    );

    const refLat = geoStatus.state === 'GRANTED' ? geoStatus.coords.lat : 37.7785;
    const refLng = geoStatus.state === 'GRANTED' ? geoStatus.coords.lng : -122.4175;

    const sortedFacs = [...facilities]
      .map((f) => ({
        ...f,
        dist: Math.round(haversineDistanceMeters(refLat, refLng, f.latitude, f.longitude)),
      }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 3);

    const locText =
      geoStatus.state === 'GRANTED'
        ? `Your GPS location is active with ${geoStatus.coords.accuracy ?? 'unknown'} meters accuracy.`
        : 'Live GPS is unavailable right now; using neighborhood reference coordinates.';

    const facText =
      sortedFacs.length > 0
        ? `Nearest accessible facilities: ${sortedFacs
            .map((f) => `${f.name}, ${formatDistance(f.dist)} away`)
            .join('; ')}.`
        : 'No nearby facilities loaded yet.';

    const barrierText =
      reports.length > 0
        ? `Caution: ${reports.length} community obstacle report nearby, including ${reports[0].category.toLowerCase().replace(/_/g, ' ')} at ${reports[0].address || 'nearby path'}.`
        : 'No verified obstacle reports nearby.';

    const fullSummary = `${locText} ${facText} ${barrierText}`;
    setLastSpoken(fullSummary);
    notify({
      title: 'Surroundings Description',
      message: fullSummary,
      priority: reports.length > 0 ? 'HIGH' : 'MEDIUM',
      category: 'NAVIGATION',
      dedupeKey: `surroundings-${Date.now()}`,
    });
  }

  function handleVoiceDestinationSearch() {
    setVoiceError(null);
    if (!isSpeechRecognitionSupported()) {
      const msg =
        'Voice recognition is unavailable in this browser. Type your destination in the text box below or use quick voice-command alternatives.';
      setVoiceError(msg);
      speakPriority(msg, true);
      document.getElementById('blind-dest-input')?.focus();
      return;
    }

    setVoiceState('LISTENING');
    speakText('Listening. Say your destination or command.', {
      volume: preferences.alertVolume,
      lang: preferences.preferredLanguage,
      interrupt: true,
    });

    startVoiceListener({
      lang: preferences.preferredLanguage || 'en-US',
      onResult: (transcript) => {
        setSpokenInput(transcript);
        const cmd = parseVoiceCommand(transcript);
        if (cmd.type === 'NAVIGATE_HOSPITAL') {
          speakPriority('Searching accessible routes to the nearest hospital.', true);
          navigate('/routes?q=hospital');
        } else if (cmd.type === 'FIND_RESTROOM') {
          speakPriority('Finding accessible restrooms nearby.', true);
          navigate('/facilities?category=ACCESSIBLE_RESTROOM');
        } else if (cmd.type === 'DESCRIBE_SURROUNDINGS') {
          handleDescribeSurroundings();
        } else if (cmd.type === 'START_CAMERA') {
          speakPriority('Opening AI Camera Obstacle Detection.', true);
          navigate('/vision?autostart=1');
        } else if (cmd.type === 'STOP_CAMERA') {
          speakPriority('Camera stopped.', true);
        } else if (cmd.type === 'EMERGENCY_HELP') {
          speakPriority('Opening Emergency Assistance.', true);
          navigate('/emergency');
        } else if (cmd.type === 'REPEAT_DIRECTIONS') {
          speakPriority(lastSpoken, true);
        } else if (cmd.type === 'SEARCH_DESTINATION') {
          speakPriority(`Planning accessible route to ${cmd.query}.`, true);
          navigate(`/routes?q=${encodeURIComponent(cmd.query)}`);
        } else {
          speakPriority(
            `Heard "${transcript}". Planning route search for ${transcript}.`,
            true
          );
          navigate(`/routes?q=${encodeURIComponent(transcript)}`);
        }
      },
      onError: (errMsg) => {
        setVoiceError(errMsg);
        setVoiceState('READY');
        speakPriority(errMsg, true);
      },
      onEnd: () => {
        setVoiceState((prev) => (prev === 'LISTENING' ? 'READY' : prev));
      },
    });
  }

  function handleManualSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!spokenInput.trim()) {
      speakPriority('Please enter or speak a destination first.', true);
      return;
    }
    speakPriority(`Searching accessible routes for ${spokenInput.trim()}.`, true);
    navigate(`/routes?q=${encodeURIComponent(spokenInput.trim())}`);
  }

  const facilities = facilitiesQuery.data ?? [];
  const history = historyQuery.data ?? [];

  return (
    <div className="space-y-6" aria-label="Blind Audio-First Dashboard">
      {/* Screen-Reader & Voice Status Indicator */}
      <div
        role="region"
        aria-label="Voice Assistant Status"
        className="rounded-3xl bg-[#0A1628] text-white border-2 border-[#2563EB] p-6 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={`h-4 w-4 rounded-full ${
                voiceState === 'LISTENING'
                  ? 'bg-emerald-400 animate-pulse'
                  : voiceState === 'SPEAKING'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-blue-400'
              }`}
              aria-hidden="true"
            />
            <span className="text-sm font-extrabold uppercase tracking-wider text-blue-200">
              Voice Status: {voiceState}
            </span>
          </div>
          <Badge tone="blue">Audio-First Screen Reader Mode</Badge>
        </div>

        <p aria-live="assertive" className="text-xl sm:text-2xl font-bold leading-snug">
          {liveMessage || lastSpoken}
        </p>
      </div>

      {/* Priority 1–6 Large Accessible Touch & Keyboard Controls */}
      <section aria-label="Primary Audio-First Actions" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. Start Navigation */}
        <button
          type="button"
          onClick={() => {
            speakPriority('Opening Accessible Route Planner and Navigation.', true);
            navigate('/routes');
          }}
          className="min-h-[132px] rounded-3xl bg-[#2563EB] text-white p-6 text-left shadow-lg hover:bg-[#1D4ED8] focus:ring-4 focus:ring-blue-300 cursor-pointer flex flex-col justify-between"
        >
          <Navigation className="h-9 w-9" aria-hidden="true" />
          <div>
            <span className="block text-2xl font-extrabold">1. Start Navigation</span>
            <span className="text-sm text-blue-100">
              Spoken turn-by-turn pedestrian directions
            </span>
          </div>
        </button>

        {/* 2. Search Destination using Voice */}
        <button
          type="button"
          onClick={handleVoiceDestinationSearch}
          aria-label="Search Destination using Voice"
          className="min-h-[132px] rounded-3xl bg-[#1E3A8A] text-white p-6 text-left shadow-lg hover:bg-[#1E40AF] focus:ring-4 focus:ring-blue-300 cursor-pointer flex flex-col justify-between"
        >
          <Mic className="h-9 w-9 text-emerald-300" aria-hidden="true" />
          <div>
            <span className="block text-2xl font-extrabold">
              {voiceState === 'LISTENING'
                ? 'Listening Now...'
                : '2. Search Destination using Voice'}
            </span>
            <span className="text-sm text-blue-100">
              Speak a destination or command hands-free
            </span>
          </div>
        </button>

        {/* 3. Start AI Camera */}
        <button
          type="button"
          onClick={() => {
            speakPriority('Opening AI Camera Obstacle Detection. Grant camera permission when prompted.', true);
            navigate('/vision?autostart=1');
          }}
          className="min-h-[132px] rounded-3xl bg-[#0F213E] text-white p-6 text-left shadow-lg hover:bg-[#17315A] focus:ring-4 focus:ring-blue-400 cursor-pointer flex flex-col justify-between"
        >
          <Camera className="h-9 w-9 text-blue-300" aria-hidden="true" />
          <div>
            <span className="block text-2xl font-extrabold">3. Start AI Camera</span>
            <span className="text-sm text-slate-300">
              Spoken obstacle &amp; stairs warnings with direction cues
            </span>
          </div>
        </button>

        {/* 4. Describe Surroundings */}
        <button
          type="button"
          onClick={handleDescribeSurroundings}
          className="min-h-[132px] rounded-3xl border-2 border-[#2563EB] bg-[var(--bg-surface)] p-6 text-left hover:bg-blue-500/10 cursor-pointer flex flex-col justify-between"
        >
          <Ear className="h-9 w-9 text-[#2563EB]" aria-hidden="true" />
          <div>
            <span className="block text-2xl font-extrabold">4. Describe Surroundings</span>
            <span className="text-sm text-[var(--text-secondary)]">
              Speak GPS, nearest facilities &amp; hazards
            </span>
          </div>
        </button>

        {/* 5. Emergency Assistance */}
        <button
          type="button"
          onClick={() => {
            if (config.vibrationAlerts === 'enabled') {
              triggerDeviceVibration([...VIBRATION_PATTERNS.EMERGENCY]);
            }
            speakPriority('Opening Emergency Assistance.', true);
            navigate('/emergency');
          }}
          className="min-h-[132px] rounded-3xl bg-red-600 text-white p-6 text-left shadow-lg hover:bg-red-700 focus:ring-4 focus:ring-red-300 cursor-pointer flex flex-col justify-between"
        >
          <ShieldAlert className="h-9 w-9" aria-hidden="true" />
          <div>
            <span className="block text-2xl font-extrabold">5. Emergency Assistance</span>
            <span className="text-sm text-red-100">
              Voice-activated SOS &amp; trusted contact sharing
            </span>
          </div>
        </button>

        {/* 6. Repeat Last Instruction */}
        <button
          type="button"
          onClick={() => speakPriority(lastSpoken, true)}
          className="min-h-[132px] rounded-3xl border-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-left hover:bg-[var(--bg-elevated)] cursor-pointer flex flex-col justify-between"
        >
          <RotateCcw className="h-9 w-9 text-[#2563EB]" aria-hidden="true" />
          <div>
            <span className="block text-2xl font-extrabold">6. Repeat Last Instruction</span>
            <span className="text-sm text-[var(--text-secondary)]">
              Hear the previous guidance message again
            </span>
          </div>
        </button>
      </section>

      {/* Accessible Text Destination Fallback & Quick Voice Alternatives */}
      <Card className="space-y-4">
        <h2 className="text-lg font-extrabold">Text Destination Search &amp; Quick Alternatives</h2>
        <form onSubmit={handleManualSearch} className="flex flex-col sm:flex-row gap-2.5">
          <label htmlFor="blind-dest-input" className="sr-only">
            Type destination if microphone is unavailable
          </label>
          <Input
            id="blind-dest-input"
            value={spokenInput}
            onChange={(e) => setSpokenInput(e.target.value)}
            placeholder="Type destination (works with screen readers if mic is unavailable)"
            className="min-h-[56px] text-base flex-1"
          />
          <Button
            type="submit"
            size="lg"
            variant="primary"
            className="min-h-[56px]"
            aria-label="Search typed destination"
          >
            <Search className="h-5 w-5" aria-hidden="true" />
            Plan Audio Route
          </Button>
        </form>

        {voiceError && (
          <p role="alert" className="text-sm font-semibold text-amber-700 dark:text-amber-300">
            {voiceError}
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-1" aria-label="Quick Accessible Actions">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              speakPriority('Navigating to nearest hospital.', true);
              navigate('/routes?q=hospital');
            }}
          >
            &ldquo;Navigate to nearest hospital&rdquo;
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              speakPriority('Finding an accessible restroom.', true);
              navigate('/facilities?category=ACCESSIBLE_RESTROOM');
            }}
          >
            &ldquo;Find accessible restroom&rdquo;
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              speakPriority('Opening Audio Facility Finder.', true);
              navigate('/facilities');
            }}
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            Audio Facility Finder
          </Button>
        </div>
      </Card>

      {/* Screen-Reader Friendly Spoken Lists (Map is never required) */}
      <div className="grid md:grid-cols-2 gap-5">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">Nearby Accessible Facilities (Audio List)</h3>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const summary = facilities
                  .slice(0, 4)
                  .map((f) => `${f.name} at ${f.address}`)
                  .join('. ');
                speakPriority(summary || 'No facilities loaded.', true);
              }}
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Read List
            </Button>
          </div>
          <ul className="space-y-2.5">
            {facilities.slice(0, 4).map((f) => (
              <li
                key={f.id}
                className="elevated-card rounded-xl p-3.5 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-base">{f.name}</p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {f.category.replace(/_/g, ' ')} &bull; {f.address}
                  </p>
                </div>
                <Button
                  size="sm"
                  aria-label={`Navigate to ${f.name}`}
                  onClick={() => {
                    speakPriority(`Planning route to ${f.name}.`, true);
                    navigate(
                      `/routes?destLat=${f.latitude}&destLng=${f.longitude}&destLabel=${encodeURIComponent(f.name)}`
                    );
                  }}
                >
                  Navigate
                </Button>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <History className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
              Voice Navigation History
            </h3>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const summary =
                  history.length > 0
                    ? `Recent trips: ${history
                        .slice(0, 3)
                        .map((h) => `${h.originLabel} to ${h.destinationLabel}`)
                        .join('; ')}.`
                    : 'You have no saved navigation trips yet.';
                speakPriority(summary, true);
              }}
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Speak History
            </Button>
          </div>
          {history.length === 0 ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No completed trips recorded yet. Start navigation to log accessible trips.
            </p>
          ) : (
            <ul className="space-y-2">
              {history.slice(0, 4).map((h) => (
                <li key={h.id} className="elevated-card rounded-xl p-3">
                  <p className="font-bold text-sm">
                    {h.originLabel} &rarr; {h.destinationLabel}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Score {h.accessibilityScore}/100 &bull; {formatDistance(h.distanceMeters)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
