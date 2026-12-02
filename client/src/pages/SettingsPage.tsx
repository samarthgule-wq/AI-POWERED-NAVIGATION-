import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  Check,
  Crosshair,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { AccessibilityMode, UserFeedback, UserPreferences } from '../types';
import { AppShell } from '../components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  Select,
  Textarea,
  ToggleSwitch,
} from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import {
  useAccessibility,
  useAccessibilityConfig,
  useNotificationEngine,
} from '../contexts/AccessibilityContext';
import { buildModeSwitchPreferences } from '../lib/accessibilityConfig';
import { api } from '../lib/api';
import { offlineDb } from '../lib/offlineDb';
import { requestBrowserLocation } from '../lib/geo';
import { speakText } from '../lib/speech';

const MODES: Array<{ id: AccessibilityMode; label: string }> = [
  { id: 'BLIND', label: 'Blind / Low Vision' },
  { id: 'DEAF', label: 'Deaf / Hard of Hearing' },
  { id: 'NON_SPEAKING', label: 'Non-Speaking' },
  { id: 'WHEELCHAIR', label: 'Wheelchair' },
  { id: 'MOBILITY_ASSISTANCE', label: 'Mobility Assistance' },
  { id: 'OTHER', label: 'Other Requirements' },
  { id: 'STANDARD', label: 'Standard' },
];

type PermState = 'granted' | 'denied' | 'prompt' | 'unknown';

export function SettingsPage() {
  const { user, updatePreferences } = useAuth();
  const { preferences, setPreferencesLocal, announce, resolvedExperience } =
    useAccessibility();
  const config = useAccessibilityConfig();
  const { notify } = useNotificationEngine();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [form, setForm] = useState<UserPreferences>(preferences);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [perms, setPerms] = useState<{
    camera: PermState;
    microphone: PermState;
    geolocation: PermState;
  }>({ camera: 'unknown', microphone: 'unknown', geolocation: 'unknown' });
  const [permFeedback, setPermFeedback] = useState<string | null>(null);

  // Quick phrases customization
  const [newQuickPhrase, setNewQuickPhrase] = useState('');

  // Feedback form
  const [fbCategory, setFbCategory] = useState<UserFeedback['category']>('EXPERIENCE');
  const [fbRating, setFbRating] = useState(5);
  const [fbMessage, setFbMessage] = useState('');
  const [fbStatus, setFbStatus] = useState<string | null>(null);

  const phrasesQuery = useQuery({
    queryKey: ['saved-phrases'],
    enabled: Boolean(user),
    queryFn: () => api.communication.listPhrases().then((r) => r.phrases),
  });

  const createPhraseMutation = useMutation({
    mutationFn: (phrase: string) =>
      api.communication.createPhrase({ phrase, category: 'QUICK_SETTINGS', isQuickButton: true }),
    onSuccess: () => {
      setNewQuickPhrase('');
      void queryClient.invalidateQueries({ queryKey: ['saved-phrases'] });
    },
  });

  const deletePhraseMutation = useMutation({
    mutationFn: (id: string) => api.communication.deletePhrase(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved-phrases'] });
    },
  });

  useEffect(() => {
    setForm(preferences);
  }, [preferences]);

  useEffect(() => {
    setFullName(user?.fullName ?? '');
  }, [user]);

  async function refreshPermissions() {
    if (!navigator.permissions?.query) return;
    const queryOne = async (name: PermissionName): Promise<PermState> => {
      try {
        const res = await navigator.permissions.query({ name });
        return res.state;
      } catch {
        return 'unknown';
      }
    };
    const [camera, microphone, geolocation] = await Promise.all([
      queryOne('camera' as PermissionName),
      queryOne('microphone' as PermissionName),
      queryOne('geolocation'),
    ]);
    setPerms({ camera, microphone, geolocation });
  }

  useEffect(() => {
    void refreshPermissions();
  }, []);

  async function requestDevicePermission(kind: 'camera' | 'microphone' | 'geolocation') {
    setPermFeedback(null);
    if (kind === 'geolocation') {
      const res = await requestBrowserLocation();
      await refreshPermissions();
      setPermFeedback(
        res.state === 'GRANTED'
          ? `Location permission granted (${res.coords.lat.toFixed(4)}, ${res.coords.lng.toFixed(4)}).`
          : res.state === 'DENIED' || res.state === 'UNAVAILABLE'
            ? res.reason
            : 'Location permission checked.'
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setPermFeedback(
        `Browser mediaDevices API unavailable for ${kind} in this context.`
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        kind === 'camera' ? { video: true, audio: false } : { audio: true, video: false }
      );
      stream.getTracks().forEach((t) => t.stop());
      await refreshPermissions();
      setPerms((prev) => ({ ...prev, [kind]: 'granted' }));
      setPermFeedback(`${kind === 'camera' ? 'Camera' : 'Microphone'} permission granted.`);
    } catch (err) {
      await refreshPermissions();
      setPerms((prev) => ({ ...prev, [kind]: 'denied' }));
      setPermFeedback(
        err instanceof Error
          ? `${kind === 'camera' ? 'Camera' : 'Microphone'} permission denied or unavailable: ${err.message}. Check your browser site permissions.`
          : `${kind} permission denied.`
      );
    }
  }

  function toggleMode(m: AccessibilityMode) {
    setForm((prev) => {
      let next: AccessibilityMode[];
      if (m === 'STANDARD') {
        next = ['STANDARD'];
      } else {
        const withoutStandard = prev.modes.filter((x) => x !== 'STANDARD');
        const exists = withoutStandard.includes(m);
        next = exists
          ? withoutStandard.filter((x) => x !== m)
          : [...withoutStandard, m];
        if (next.length === 0) next = ['STANDARD'];
      }
      const overrides = buildModeSwitchPreferences(prev, next);
      const updated = { ...prev, ...overrides, modes: next };
      setPreferencesLocal(updated);
      return updated;
    });
  }

  function setField<K extends keyof UserPreferences>(k: K, v: UserPreferences[K]) {
    setForm((prev) => ({ ...prev, [k]: v }));
    setPreferencesLocal({ [k]: v });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setSaveError(null);
    try {
      if (user) {
        await updatePreferences({ ...form, fullName: fullName.trim() || user.fullName });
        const msg = 'Profile and accessibility settings saved to database.';
        setSavedMsg(msg);
        notify({
          title: 'Settings Saved',
          message: `Updated to ${config.summaryLabel}.`,
          priority: 'LOW',
          category: 'SYSTEM',
        });
      } else {
        setPreferencesLocal(form);
        setSavedMsg('Accessibility settings saved locally on this browser.');
      }
      announce('Accessibility settings updated.', {
        speak: form.voiceInstructions && !form.modes.includes('DEAF'),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save settings.';
      setSaveError(msg);
      if (config.isBlind) announce(msg, { speak: true });
    } finally {
      setSaving(false);
    }
  }

  async function handleFeedbackSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (fbMessage.trim().length < 5) return;
    try {
      await api.feedback.create({
        category: fbCategory,
        rating: fbRating,
        message: fbMessage.trim(),
      });
      setFbMessage('');
      setFbStatus('Thank you! Your feedback has been submitted for team review.');
    } catch (err) {
      setFbStatus(err instanceof Error ? err.message : 'Failed to submit feedback.');
    }
  }

  const speechRate = form.communicationPreferences?.speechRate ?? 0.98;
  const visualAlertsOn = form.alertSettings?.visualAlerts ?? true;
  const flashBannerOn = form.alertSettings?.flashBanner ?? true;
  const audioAlertsOn = form.alertSettings?.audioAlerts ?? true;
  const vibrationOn = form.alertSettings?.vibrationAlerts ?? true;
  const storeTranscripts = form.communicationPreferences?.storeTranscripts ?? false;
  const textSize = form.textSize ?? (form.largeText ? 'large' : 'normal');

  return (
    <AppShell
      title="Profile & Accessibility Settings"
      subtitle={`Active Config: ${config.profileKey} (${resolvedExperience.replace(/_/g, ' ')}) — changes apply immediately across the entire app.`}
    >
      <div className="max-w-3xl space-y-6">
        <form onSubmit={handleSave} className="space-y-6">
          <Card variant="elevated" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight">Account Profile</h2>
              <Badge tone="purple">{user ? user.role : 'GUEST DEVICE'}</Badge>
            </div>
            {user ? (
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel htmlFor="set-name">Full Name</FieldLabel>
                  <Input
                    id="set-name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="set-email">Email</FieldLabel>
                  <Input id="set-email" value={user.email} disabled />
                </div>
              </div>
            ) : (
              <p className="text-sm text-[var(--text-secondary)]">
                You are browsing as a guest. Preferences below are saved on this device. Sign in to sync them across devices.
              </p>
            )}
          </Card>

          {/* Switch Accessibility Experiences */}
          <Card variant="elevated" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold tracking-tight">Selected Accessibility Profile(s)</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Select one or enable multiple disability profiles together. The entire application updates immediately.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate('/onboarding')}
              >
                Re-run Onboarding Wizard
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              {MODES.map((m) => {
                const active = form.modes.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMode(m.id)}
                    aria-pressed={active}
                    className={`min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-all cursor-pointer ${
                      active
                        ? 'border-transparent brand-gradient-bg text-white shadow-sm'
                        : 'surface-card hover:border-[#3867FF]/60'
                    }`}
                  >
                    {active && <Check className="h-4 w-4" aria-hidden="true" />}
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div>
              <FieldLabel htmlFor="set-exp-view">Active Experience View</FieldLabel>
              <Select
                id="set-exp-view"
                value={form.activeExperience ?? 'AUTO'}
                onChange={(e) =>
                  setField(
                    'activeExperience',
                    e.target.value as UserPreferences['activeExperience']
                  )
                }
              >
                <option value="AUTO">Automatic (Matches Selected Modes)</option>
                <option value="BLIND">Blind / Low-Vision Audio Dashboard</option>
                <option value="DEAF">Deaf / Hard-of-Hearing Dashboard</option>
                <option value="NON_SPEAKING">Non-Speaking Communication Dashboard</option>
                <option value="COMBINED">Combined Multi-Disability Workspace</option>
              </Select>
            </div>
          </Card>

          {/* Notification Methods, Voice, Display & Mobility */}
          <Card className="space-y-2 divide-y divide-[var(--border-subtle)]">
            <h2 className="text-lg font-bold pb-2">
              Notification Methods, Voice Speed, Display &amp; Privacy
            </h2>

            <ToggleSwitch
              id="set-voice"
              checked={form.voiceInstructions}
              onChange={(v) => setField('voiceInstructions', v)}
              label="Voice Assistance & Spoken Navigation"
              description="Enable or disable spoken instructions and voice feedback."
            />
            <ToggleSwitch
              id="set-visual-alerts"
              checked={visualAlertsOn}
              onChange={(v) =>
                setField('alertSettings', {
                  visualAlerts: v,
                  flashBanner: flashBannerOn,
                  audioAlerts: audioAlertsOn,
                  vibrationAlerts: vibrationOn,
                })
              }
              label="Visual Notification Banners"
              description="Show prominent high-contrast visual warnings for obstacles and turns."
            />
            <ToggleSwitch
              id="set-flash-banner"
              checked={flashBannerOn}
              onChange={(v) =>
                setField('alertSettings', {
                  visualAlerts: visualAlertsOn,
                  flashBanner: v,
                  audioAlerts: audioAlertsOn,
                  vibrationAlerts: vibrationOn,
                })
              }
              label="High-Visibility Alert Pulse (Deaf Visual Cue)"
            />
            <ToggleSwitch
              id="set-audio-alerts"
              checked={audioAlertsOn}
              onChange={(v) =>
                setField('alertSettings', {
                  visualAlerts: visualAlertsOn,
                  flashBanner: flashBannerOn,
                  audioAlerts: v,
                  vibrationAlerts: vibrationOn,
                })
              }
              label="Audio Notification Channel"
            />
            <ToggleSwitch
              id="set-vibrate"
              checked={vibrationOn}
              onChange={(v) =>
                setField('alertSettings', {
                  visualAlerts: visualAlertsOn,
                  flashBanner: flashBannerOn,
                  audioAlerts: audioAlertsOn,
                  vibrationAlerts: v,
                })
              }
              label="Vibration Alerts"
              description="Use distinct device vibration patterns for obstacles and route alerts."
            />
            <ToggleSwitch
              id="set-contrast"
              checked={form.highContrast}
              onChange={(v) => setField('highContrast', v)}
              label="High Contrast Mode"
            />
            <ToggleSwitch
              id="set-motion"
              checked={form.reducedMotion}
              onChange={(v) => setField('reducedMotion', v)}
              label="Reduced Motion"
            />
            <ToggleSwitch
              id="set-stairs"
              checked={form.avoidStairs}
              onChange={(v) => setField('avoidStairs', v)}
              label="Avoid Stairs"
            />
            <ToggleSwitch
              id="set-slopes"
              checked={form.avoidSteepSlopes}
              onChange={(v) => setField('avoidSteepSlopes', v)}
              label="Avoid Steep Slopes"
            />
            <ToggleSwitch
              id="set-ramps"
              checked={form.preferRampsElevators}
              onChange={(v) => setField('preferRampsElevators', v)}
              label="Prefer Ramps & Elevators"
            />
            <ToggleSwitch
              id="set-privacy-stt"
              checked={storeTranscripts}
              onChange={(v) =>
                setField('communicationPreferences', {
                  speechRate,
                  voiceName: form.communicationPreferences?.voiceName ?? '',
                  storeTranscripts: v,
                })
              }
              label="Privacy: Keep temporary speech captions on screen until cleared"
              description="NAVIGUIDE AI never uploads or stores private conversations by default."
            />

            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-4">
              <div>
                <FieldLabel htmlFor="set-text-size">Text Size</FieldLabel>
                <Select
                  id="set-text-size"
                  value={textSize}
                  onChange={(e) => {
                    const nextSize = e.target.value as 'normal' | 'large' | 'xlarge';
                    const isLarge = nextSize !== 'normal';
                    setForm((prev) => ({
                      ...prev,
                      textSize: nextSize,
                      largeText: isLarge,
                    }));
                    setPreferencesLocal({ textSize: nextSize, largeText: isLarge });
                  }}
                >
                  <option value="normal">Standard (16px)</option>
                  <option value="large">Large (18px)</option>
                  <option value="xlarge">Extra Large (20px)</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="set-theme">Color Theme</FieldLabel>
                <Select
                  id="set-theme"
                  value={form.theme}
                  onChange={(e) => setField('theme', e.target.value as 'light' | 'dark')}
                >
                  <option value="light">Light Theme</option>
                  <option value="dark">Dark Theme</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="set-lang">Language</FieldLabel>
                <Select
                  id="set-lang"
                  value={form.preferredLanguage}
                  onChange={(e) => setField('preferredLanguage', e.target.value)}
                >
                  <option value="en">English</option>
                  <option value="es">Español</option>
                  <option value="fr">Français</option>
                  <option value="hi">हिन्दी</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="set-vol" hint={`${form.alertVolume}%`}>
                  Alert Volume
                </FieldLabel>
                <input
                  id="set-vol"
                  type="range"
                  min={0}
                  max={100}
                  value={form.alertVolume}
                  onChange={(e) => setField('alertVolume', Number(e.target.value))}
                  className="w-full h-11 accent-[#2563EB]"
                />
              </div>
              <div>
                <FieldLabel htmlFor="set-rate" hint={`${speechRate.toFixed(2)}x`}>
                  Speech Speed
                </FieldLabel>
                <input
                  id="set-rate"
                  type="range"
                  min={0.6}
                  max={1.5}
                  step={0.05}
                  value={speechRate}
                  onChange={(e) =>
                    setField('communicationPreferences', {
                      speechRate: Number(e.target.value),
                      voiceName: form.communicationPreferences?.voiceName ?? '',
                      storeTranscripts,
                    })
                  }
                  className="w-full h-11 accent-[#2563EB]"
                />
              </div>
            </div>
          </Card>

          {/* Manage Camera, Microphone & Location Permissions */}
          <Card variant="elevated" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold flex items-center gap-2 tracking-tight">
                <ShieldCheck className="h-5 w-5 text-[#3867FF]" aria-hidden="true" />
                Camera, Microphone &amp; Location Permissions
              </h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate('/emergency')}
              >
                <ShieldAlert className="h-4 w-4 text-red-500" aria-hidden="true" />
                Trusted Contacts
              </Button>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 text-sm">
              <div className="elevated-card rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Camera className="h-4 w-4 text-[#8057F5]" aria-hidden="true" />
                    Camera
                  </span>
                  <Badge tone={perms.camera === 'granted' ? 'teal' : perms.camera === 'denied' ? 'red' : 'orange'}>
                    {perms.camera}
                  </Badge>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => void requestDevicePermission('camera')}
                >
                  Request / Test Camera
                </Button>
              </div>

              <div className="elevated-card rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Mic className="h-4 w-4 text-[#25C9E8]" aria-hidden="true" />
                    Microphone
                  </span>
                  <Badge tone={perms.microphone === 'granted' ? 'teal' : perms.microphone === 'denied' ? 'red' : 'orange'}>
                    {perms.microphone}
                  </Badge>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => void requestDevicePermission('microphone')}
                >
                  Request / Test Mic
                </Button>
              </div>

              <div className="elevated-card rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Crosshair className="h-4 w-4 text-[#12BFA5]" aria-hidden="true" />
                    Location (GPS)
                  </span>
                  <Badge tone={perms.geolocation === 'granted' ? 'teal' : perms.geolocation === 'denied' ? 'red' : 'orange'}>
                    {perms.geolocation}
                  </Badge>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => void requestDevicePermission('geolocation')}
                >
                  Request / Test GPS
                </Button>
              </div>
            </div>
            {permFeedback && (
              <p role="status" className="text-xs font-medium text-[var(--text-secondary)]">
                {permFeedback}
              </p>
            )}
          </Card>

          <Card variant="elevated" className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold">Offline PWA Storage</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Clear cached routes and facilities stored in browser IndexedDB.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await offlineDb.clearAll();
                setSavedMsg('Cleared local cached routes and facilities.');
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Clear Offline Cache
            </Button>
          </Card>

          {saveError && (
            <div
              role="alert"
              className="rounded-xl bg-red-500/12 border border-red-500/25 p-3 text-sm text-red-700 dark:text-red-300"
            >
              {saveError}
            </div>
          )}
          {savedMsg && (
            <div
              role="status"
              className="rounded-xl bg-[#12BFA5]/12 border border-[#12BFA5]/30 p-3 text-sm text-emerald-800 dark:text-emerald-200 font-medium"
            >
              {savedMsg}
            </div>
          )}

          <Button type="submit" size="lg" disabled={saving}>
            <Save className="h-5 w-5" aria-hidden="true" />
            {saving ? 'Saving...' : 'Save Settings'}
          </Button>
        </form>

        {/* Customize Quick Communication Phrases */}
        <Card variant="elevated" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2 tracking-tight">
                <MessageSquare className="h-5 w-5 text-[#12BFA5]" aria-hidden="true" />
                Customize Quick Communication Phrases
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Manage your personal one-tap phrases shown on your Communication Board.
              </p>
            </div>
          </div>

          {user ? (
            <>
              <div className="flex gap-2">
                <Input
                  value={newQuickPhrase}
                  onChange={(e) => setNewQuickPhrase(e.target.value)}
                  placeholder="Add custom phrase (e.g., Please guide me to Gate 3.)"
                  aria-label="New quick communication phrase"
                />
                <Button
                  type="button"
                  disabled={!newQuickPhrase.trim() || createPhraseMutation.isPending}
                  onClick={() => createPhraseMutation.mutate(newQuickPhrase.trim())}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Phrase
                </Button>
              </div>
              <div className="space-y-2">
                {(phrasesQuery.data ?? []).length === 0 ? (
                  <EmptyState
                    className="py-6 px-4"
                    icon={<MessageSquare className="h-5 w-5" />}
                    title="No custom personal phrases saved yet"
                    description="Add a helpful phrase above for one-tap speech and large helper cards."
                  />
                ) : (
                  (phrasesQuery.data ?? []).map((p) => (
                    <div
                      key={p.id}
                      className="elevated-card rounded-xl p-3 flex items-center justify-between gap-2"
                    >
                      <span className="text-sm font-semibold">{p.phrase}</span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            speakText(p.phrase, {
                              volume: form.alertVolume,
                              lang: form.preferredLanguage,
                              rate: speechRate,
                            })
                          }
                        >
                          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Speak
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete phrase ${p.phrase}`}
                          onClick={() => deletePhraseMutation.mutate(p.id)}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">
              Sign in to customize and sync personal quick communication phrases across sessions.
            </p>
          )}
        </Card>

        {/* User Feedback Submission */}
        <Card variant="elevated" className="space-y-4">
          <h2 className="text-lg font-bold flex items-center gap-2 tracking-tight">
            <MessageSquarePlus className="h-5 w-5 text-[#3867FF]" aria-hidden="true" />
            Share Accessibility Feedback
          </h2>
          <form onSubmit={handleFeedbackSubmit} className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="fb-cat">Category</FieldLabel>
                <Select
                  id="fb-cat"
                  value={fbCategory}
                  onChange={(e) => setFbCategory(e.target.value as UserFeedback['category'])}
                >
                  <option value="EXPERIENCE">Accessibility Experience</option>
                  <option value="ACCESSIBILITY">Route / Facility Accuracy</option>
                  <option value="SUGGESTION">Feature Suggestion</option>
                  <option value="BUG">Bug / Issue</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="fb-rate">Experience Rating</FieldLabel>
                <Select
                  id="fb-rate"
                  value={fbRating}
                  onChange={(e) => setFbRating(Number(e.target.value))}
                >
                  <option value={5}>5 — Excellent</option>
                  <option value={4}>4 — Good</option>
                  <option value={3}>3 — Fair</option>
                  <option value={2}>2 — Needs Work</option>
                  <option value={1}>1 — Difficult to Use</option>
                </Select>
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="fb-msg">Message</FieldLabel>
              <Textarea
                id="fb-msg"
                rows={3}
                value={fbMessage}
                onChange={(e) => setFbMessage(e.target.value)}
                placeholder="Tell us how Deaf, Blind, or Non-Speaking mode worked for you..."
              />
            </div>
            {fbStatus && (
              <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300 font-medium">
                {fbStatus}
              </p>
            )}
            <Button type="submit" variant="outline" disabled={fbMessage.trim().length < 5}>
              Submit Feedback
            </Button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
