import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Compass, Lock, Mail, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAccessibility } from '../contexts/AccessibilityContext';
import { Button, Card, FieldLabel, Input } from '../components/ui/Primitives';

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { login, register } = useAuth();
  const { announce } = useAccessibility();
  const navigate = useNavigate();
  const location = useLocation();
  const rawFrom = (location.state as { from?: string } | null)?.from;
  const from =
    rawFrom && !['/auth', '/login', '/register', '/onboarding'].includes(rawFrom)
      ? rawFrom
      : '/dashboard';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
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
        announce(`Signed in as ${loggedUser.fullName}.`, {
          speak: !isDeafOnly && loggedUser.preferences.voiceInstructions,
        });
        navigate(loggedUser.onboarded ? from : '/onboarding', { replace: true });
      } else {
        const newUser = await register(email, password, fullName);
        announce(`Account created for ${newUser.fullName}. Continuing to accessibility setup.`);
        navigate('/onboarding', { replace: true });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg);
      announce(msg, { speak: false });
    } finally {
      setSubmitting(false);
    }
  }

  function fillCredentials(demoEmail: string, demoPassword: string) {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-page)] px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <Link to="/" className="inline-flex items-center gap-2 text-xl font-bold">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2563EB] text-white">
              <Compass className="h-6 w-6" aria-hidden="true" />
            </span>
            NAVIGUIDE AI
          </Link>
          <p className="text-sm text-[var(--text-secondary)]">
            Sign in or create an account to save your accessibility profile, routes, and reports.
          </p>
        </div>

        <Card className="space-y-5">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-elevated)] p-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold cursor-pointer ${
                mode === 'login' ? 'bg-[#2563EB] text-white' : 'text-[var(--text-secondary)]'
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
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold cursor-pointer ${
                mode === 'register' ? 'bg-[#2563EB] text-white' : 'text-[var(--text-secondary)]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'register' && (
              <div>
                <FieldLabel htmlFor="auth-fullname">Full Name</FieldLabel>
                <div className="relative">
                  <User className="h-4 w-4 absolute left-3.5 top-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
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

            <div>
              <FieldLabel htmlFor="auth-email">Email Address</FieldLabel>
              <div className="relative">
                <Mail className="h-4 w-4 absolute left-3.5 top-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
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
                <Lock className="h-4 w-4 absolute left-3.5 top-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                <Input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="pl-10"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
              </div>
            </div>

            <Button type="submit" className="w-full" size="lg" disabled={submitting}>
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account & Setup Accessibility'}
            </Button>
          </form>

          <div className="border-t border-[var(--border-subtle)] pt-4 space-y-2">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              Seeded Evaluation Accounts (Password: DemoPass123! / AdminPass123!)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fillCredentials('deaf@naviguide.ai', 'DemoPass123!')}
              >
                Deaf Mode User
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fillCredentials('blind@naviguide.ai', 'DemoPass123!')}
              >
                Blind Mode User
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fillCredentials('nonspeaking@naviguide.ai', 'DemoPass123!')}
              >
                Non-Speaking User
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fillCredentials('admin@naviguide.ai', 'AdminPass123!')}
              >
                Admin Account
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
