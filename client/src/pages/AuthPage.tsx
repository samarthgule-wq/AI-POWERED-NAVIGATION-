import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  EarOff,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import type { AccessibilityMode } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useAccessibility } from '../contexts/AccessibilityContext';
import { AiAssistantWidget } from '../components/assistant/AiAssistantWidget';
import { NaviGuideLogo } from '../components/brand/NaviGuideLogo';
import { Badge, Button, Card, FieldLabel, Input } from '../components/ui/Primitives';

const REGISTRATION_PROFILES: Array<{
  id: AccessibilityMode;
  label: string;
  description: string;
}> = [
  {
    id: 'BLIND',
    label: 'Blind / Low Vision',
    description: 'Audio-first guidance, voice search & spoken obstacle alerts.',
  },
  {
    id: 'DEAF',
    label: 'Deaf / Hard of Hearing',
    description: 'Visual turn cues, vibration alerts, captions & sign-language tools.',
  },
  {
    id: 'NON_SPEAKING',
    label: 'Non-Speaking',
    description: 'Communication board, text-to-speech & saved helper cards.',
  },
  {
    id: 'WHEELCHAIR',
    label: 'Wheelchair Accessible',
    description: 'Prioritize step-free entrances, ramps, elevators & flush curb cuts.',
  },
  {
    id: 'MOBILITY_ASSISTANCE',
    label: 'General Mobility Assistance',
    description: 'Avoid steep slopes and damaged pathways while routing.',
  },
  {
    id: 'OTHER',
    label: 'Other Accessibility Requirements',
    description: 'Custom accessibility setup alongside shared mobility features.',
  },
  {
    id: 'STANDARD',
    label: 'Standard Navigation',
    description: 'Balanced accessible navigation without disability-specific tools.',
  },
];

export function AuthPage({ defaultMode }: { defaultMode?: 'login' | 'register' }) {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const requestedRegister =
    defaultMode === 'register' ||
    searchParams.get('tab') === 'register' ||
    location.pathname === '/register';
  const [mode, setMode] = useState<'login' | 'register'>(
    requestedRegister ? 'register' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [regModes, setRegModes] = useState<AccessibilityMode[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { login, register } = useAuth();
  const { announce } = useAccessibility();
  const navigate = useNavigate();

  useEffect(() => {
    if (searchParams.get('tab') === 'register' || location.pathname === '/register') {
      setMode('register');
    } else if (location.pathname === '/login') {
      setMode('login');
    }
  }, [searchParams, location.pathname]);
  const rawFrom = (location.state as { from?: string } | null)?.from;
  const from =
    rawFrom && !['/auth', '/login', '/register', '/onboarding'].includes(rawFrom)
      ? rawFrom
      : '/dashboard';

  function toggleRegistrationMode(selectedId: AccessibilityMode) {
    setRegModes((prev) => {
      if (selectedId === 'STANDARD') {
        return prev.includes('STANDARD') ? [] : ['STANDARD'];
      }
      const withoutStandard = prev.filter((m) => m !== 'STANDARD');
      return withoutStandard.includes(selectedId)
        ? withoutStandard.filter((m) => m !== selectedId)
        : [...withoutStandard, selectedId];
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    if (!email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (mode === 'register' && fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const loggedUser = await login(email, password);
        const isDeafOnly =
          loggedUser.preferences.modes.includes('DEAF') &&
          !loggedUser.preferences.modes.includes('BLIND');
        setSuccessMsg(`Welcome back, ${loggedUser.fullName}! Loading your workspace...`);
        announce(`Signed in as ${loggedUser.fullName}.`, {
          speak: !isDeafOnly && loggedUser.preferences.voiceInstructions,
        });
        navigate(loggedUser.onboarded ? from : '/onboarding', { replace: true });
      } else {
        const hasChosen = regModes.length > 0;
        const initialModes: AccessibilityMode[] = hasChosen ? regModes : ['STANDARD'];
        const skipped = !hasChosen || regModes.includes('STANDARD');
        const newUser = await register(email, password, fullName, {
          modes: initialModes,
          onboarded: true,
          onboardingStatus: skipped ? 'SKIPPED' : 'COMPLETED',
        });
        setSuccessMsg(`Account created for ${newUser.fullName}. Opening your personalized workspace...`);
        announce(`Account created for ${newUser.fullName}. Loading your personalized dashboard.`);
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg);
      announce(msg, { speak: false });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Left Split-Screen Brand & Feature Showcase */}
      <aside className="lg:col-span-5 hero-mesh-bg text-white p-8 sm:p-10 lg:p-12 flex flex-col justify-between gap-8">
        <div className="space-y-8">
          <Link to="/" className="inline-block">
            <NaviGuideLogo
              size="md"
              showWordmark
              wordmarkTone="light"
              subtitle="Accessible Mobility AI"
            />
          </Link>

          <div className="space-y-4">
            <Badge tone="cyan" className="!bg-white/10 !text-[#A5F3FC] !border-[#25C9E8]/35">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Tailored To Your Abilities
            </Badge>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              Your personalized navigation experience awaits.
            </h1>
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-md">
              Sign in or create an account to save your Blind, Deaf, Non-Speaking, or combined accessibility preferences, saved phrases, and trusted contacts across devices.
            </p>
          </div>

          <div className="grid sm:grid-cols-3 lg:grid-cols-1 gap-3">
            <div className="rounded-2xl border border-white/15 bg-white/8 p-3.5 flex items-center gap-3 backdrop-blur-sm">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#3867FF]/30 text-[#25C9E8]">
                <EyeOff className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold">Blind / Low-Vision</p>
                <p className="text-xs text-slate-300">Audio-first guidance &amp; AI camera alerts</p>
              </div>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/8 p-3.5 flex items-center gap-3 backdrop-blur-sm">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF9B54]/25 text-[#FF9B54]">
                <EarOff className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold">Deaf / Hard-of-Hearing</p>
                <p className="text-xs text-slate-300">Visual arrows, vibration alerts &amp; live captions</p>
              </div>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/8 p-3.5 flex items-center gap-3 backdrop-blur-sm">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#12BFA5]/25 text-[#5EEAD4]">
                <MessageSquare className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold">Non-Speaking</p>
                <p className="text-xs text-slate-300">Text-to-speech, AAC board &amp; quick cards</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-300 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#12BFA5] shrink-0" aria-hidden="true" />
          Protected with scrypt password hashing &amp; JWT authentication.
        </p>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 page-mesh-tint">
        <div className="w-full max-w-md space-y-6 page-enter">
          <Card className="space-y-5 p-6 sm:p-7">
            <div className="space-y-1">
              <h2 className="text-2xl font-extrabold tracking-tight">
                {mode === 'login' ? 'Welcome back' : 'Create your account'}
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {mode === 'login'
                  ? 'Sign in to restore your saved accessibility configuration.'
                  : 'Get started in seconds and personalize your experience.'}
              </p>
            </div>

            <div
              className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-elevated)] p-1 border border-[var(--border-subtle)]"
              role="tablist"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`min-h-[44px] rounded-lg text-sm font-bold transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-gradient-to-r from-[#3867FF] to-[#8057F5] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`min-h-[44px] rounded-lg text-sm font-bold transition-all cursor-pointer ${
                  mode === 'register'
                    ? 'bg-gradient-to-r from-[#3867FF] to-[#8057F5] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/40 bg-red-500/12 px-4 py-3 text-sm font-semibold text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                {successMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'register' && (
                <div>
                  <FieldLabel htmlFor="auth-fullname">Full Name</FieldLabel>
                  <div className="relative">
                    <User
                      className="h-4 w-4 absolute left-3.5 top-3.5 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <Input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="pl-10"
                      aria-invalid={Boolean(error && fullName.trim().length < 2)}
                    />
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-4">
                  <div className="space-y-0.5">
                    <span className="text-sm font-bold text-[var(--text-primary)] block">
                      Select Your Accessibility Profile
                    </span>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Choose one or more profiles that fit how you navigate, or leave unselected for Standard Navigation. You can change this anytime in Settings.
                    </p>
                  </div>
                  <div
                    className="grid gap-2 max-h-64 overflow-y-auto pr-1"
                    role="group"
                    aria-label="Accessibility profile choices during account creation"
                  >
                    {REGISTRATION_PROFILES.map((opt) => {
                      const active = regModes.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleRegistrationMode(opt.id)}
                          className={`text-left rounded-xl border px-3.5 py-2.5 transition-all cursor-pointer ${
                            active
                              ? 'border-[#3867FF] bg-[#3867FF]/12 ring-2 ring-[#3867FF]/30'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[#3867FF]/55'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[var(--text-primary)]">
                              {opt.label}
                            </span>
                            {active && (
                              <span className="text-[11px] font-bold text-[#3867FF]">
                                Selected
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                            {opt.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <FieldLabel htmlFor="auth-email">Email Address</FieldLabel>
                <div className="relative">
                  <Mail
                    className="h-4 w-4 absolute left-3.5 top-3.5 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <Input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="pl-10"
                    autoComplete="email"
                  />
                </div>
              </div>

              <div>
                <FieldLabel htmlFor="auth-password" hint="Min 8 characters">
                  Password
                </FieldLabel>
                <div className="relative">
                  <Lock
                    className="h-4 w-4 absolute left-3.5 top-3.5 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <Input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="pl-10 pr-12"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-2 top-1.5 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                {submitting ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin"
                    />
                    {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                  </>
                ) : mode === 'login' ? (
                  <>
                    Sign In
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    Create Account &amp; Personalize
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </form>
          </Card>

          <p className="text-center text-xs text-[var(--text-secondary)]">
            <Link to="/" className="hover:underline font-semibold text-[#3867FF]">
              &larr; Back to NAVIGUIDE AI Home
            </Link>
          </p>
        </div>
      </main>
      <AiAssistantWidget />
    </div>
  );
}
