// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PublicUser, UserPreferences } from '../types';
import { AccessibilityProvider, DEFAULT_PREFERENCES } from '../contexts/AccessibilityContext';
import { AuthProvider } from '../contexts/AuthContext';
import { NetworkProvider } from '../contexts/NetworkContext';
import { OnboardingPage } from '../pages/OnboardingPage';
import { SettingsPage } from '../pages/SettingsPage';
import { AuthPage } from '../pages/AuthPage';
import { AppShell } from '../components/layout/AppShell';

function makeUser(
  overrides?: Omit<Partial<PublicUser>, 'preferences'> & {
    preferences?: Partial<UserPreferences>;
  }
): PublicUser {
  const { preferences: prefOverrides, ...rest } = overrides ?? {};
  return {
    id: 'user-1',
    email: 'test@naviguide.ai',
    fullName: 'Maya Chen',
    role: 'USER',
    onboarded: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    preferencesUpdatedAt: '2026-12-01T10:00:00.000Z',
    ...rest,
    preferences: {
      ...DEFAULT_PREFERENCES,
      ...prefOverrides,
    },
  };
}

function renderAppRoutes(
  initialRoute: string,
  children: React.ReactNode
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AccessibilityProvider>
        <AuthProvider>
          <NetworkProvider>
            <MemoryRouter initialEntries={[initialRoute]}>
              {children}
            </MemoryRouter>
          </NetworkProvider>
        </AuthProvider>
      </AccessibilityProvider>
    </QueryClientProvider>
  );
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

beforeEach(() => {
  const memStorage = createMemoryStorage();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: memStorage,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: memStorage,
  });
  localStorage.clear();
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      cancel: vi.fn(),
      speak: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      getVoices: vi.fn(() => []),
    },
  });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', {
    configurable: true,
    value: class MockUtterance {
      text: string;
      volume = 1;
      rate = 1;
      lang = 'en';
      voice = null;
      constructor(t: string) {
        this.text = t;
      }
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('NAVIGUIDE AI Profile-Based Accessibility System (DOM Integration)', () => {
  it('supports single & multi-profile selection and skipping optional onboarding', async () => {
    let savedPayload: Record<string, unknown> | null = null;
    const initialUser = makeUser({ onboarded: false, preferences: { modes: ['STANDARD'], onboardingStatus: 'PENDING' } });
    localStorage.setItem('naviguide_auth_token', 'tok-123');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return new Response(JSON.stringify({ user: initialUser }), { status: 200 });
      }
      if (url.endsWith('/auth/preferences') && init?.method === 'PUT') {
        savedPayload = JSON.parse(String(init.body));
        const updatedUser = makeUser({
          onboarded: true,
          preferences: {
            ...initialUser.preferences,
            ...(savedPayload as Partial<UserPreferences>),
          },
        });
        return new Response(JSON.stringify({ user: updatedUser }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    renderAppRoutes(
      '/onboarding',
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/dashboard" element={<div data-testid="dashboard-screen">Dashboard</div>} />
      </Routes>
    );

    await screen.findByText(/Which accessibility experience would you like to use/i);

    // Multi-select Blind + Deaf
    const blindCard = screen.getByRole('button', { name: /BLIND \/ LOW VISION/i });
    const deafCard = screen.getByRole('button', { name: /DEAF \/ HARD OF HEARING/i });
    fireEvent.click(blindCard);
    fireEvent.click(deafCard);
    expect(blindCard.getAttribute('aria-pressed')).toBe('true');
    expect(deafCard.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    await screen.findByText(/Blind \/ Low-Vision Preferences/i);
    expect(screen.getByText(/Deaf \/ Hard-of-Hearing Preferences/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Save & Open My Dashboard/i }));
    await screen.findByTestId('dashboard-screen');

    expect(savedPayload).toBeTruthy();
    expect((savedPayload as unknown as { modes: string[]; onboarded: boolean; onboardingStatus: string }).modes).toEqual(['BLIND', 'DEAF']);
    expect((savedPayload as unknown as { onboarded: boolean }).onboarded).toBe(true);
    expect((savedPayload as unknown as { onboardingStatus: string }).onboardingStatus).toBe('COMPLETED');
    expect(document.documentElement.getAttribute('data-experience')).toBe('combined');
  });

  it('allows skipping optional onboarding without forcing disability selection', async () => {
    let savedPayload: Record<string, unknown> | null = null;
    const freshUser = makeUser({ onboarded: false, preferences: { modes: ['STANDARD'], onboardingStatus: 'PENDING' } });
    localStorage.setItem('naviguide_auth_token', 'tok-skip');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return new Response(JSON.stringify({ user: freshUser }), { status: 200 });
      }
      if (url.endsWith('/auth/preferences') && init?.method === 'PUT') {
        savedPayload = JSON.parse(String(init.body));
        return new Response(
          JSON.stringify({
            user: makeUser({
              onboarded: true,
              preferences: { modes: ['STANDARD'], onboardingStatus: 'SKIPPED' },
            }),
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    renderAppRoutes(
      '/onboarding',
      <Routes>
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/dashboard" element={<div data-testid="dashboard-screen">Standard Ready</div>} />
      </Routes>
    );

    await screen.findByText(/Which accessibility experience would you like to use/i);
    fireEvent.click(screen.getByRole('button', { name: /Skip for now/i }));
    await screen.findByTestId('dashboard-screen');

    expect((savedPayload as unknown as { modes: string[]; onboardingStatus: string }).modes).toEqual(['STANDARD']);
    expect((savedPayload as unknown as { onboardingStatus: string }).onboardingStatus).toBe('SKIPPED');
    expect(document.documentElement.getAttribute('data-experience')).toBe('standard');
  });

  it('loads saved preferences after login, hides unrelated profile tools, and persists on logout/re-login', async () => {
    const deafUser = makeUser({
      id: 'u-deaf',
      email: 'deaf@naviguide.ai',
      fullName: 'Deaf User',
      preferences: { modes: ['DEAF'], voiceInstructions: false, highContrast: true },
    });
    const blindUser = makeUser({
      id: 'u-blind',
      email: 'blind@naviguide.ai',
      fullName: 'Blind User',
      preferences: { modes: ['BLIND'], voiceInstructions: true, highContrast: false },
    });

    let currentLoginEmail = 'deaf@naviguide.ai';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/auth/login')) {
        const chosen = currentLoginEmail === 'deaf@naviguide.ai' ? deafUser : blindUser;
        return new Response(JSON.stringify({ user: chosen, token: `tok-${chosen.id}` }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    renderAppRoutes(
      '/auth',
      <Routes>
        <Route path="/" element={<AuthPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route
          path="/dashboard"
          element={
            <AppShell title="Workspace">
              <div data-testid="shell-loaded">Ready</div>
            </AppShell>
          }
        />
      </Routes>
    );

    // 1. Login as Deaf user
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'deaf@naviguide.ai' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: 'DemoPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Sign In$/i }));

    await screen.findByTestId('shell-loaded');
    expect(document.documentElement.getAttribute('data-experience')).toBe('deaf');
    expect(document.documentElement.getAttribute('data-contrast')).toBe('high');
    // Deaf profile shows Sign Language Guide and hides Blind-only Read Page / AI Camera Alerts / Quick Speak
    expect(screen.getAllByText(/Sign Language Guide/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/AI Camera Alerts/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Read current page title/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Open quick communication card/i })).toBeNull();

    // 2. Logout clears preference attributes
    fireEvent.click(screen.getByRole('button', { name: /Sign out/i }));
    await screen.findByText(/Your personalized navigation experience awaits/i);
    expect(document.documentElement.getAttribute('data-experience')).toBe('standard');

    // 3. Log in as Blind user -> switches immediately to audio-first Blind UI
    currentLoginEmail = 'blind@naviguide.ai';
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'blind@naviguide.ai' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: 'DemoPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Sign In$/i }));

    await screen.findByTestId('shell-loaded');
    expect(document.documentElement.getAttribute('data-experience')).toBe('blind');
    expect(screen.getAllByText(/AI Camera Alerts/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Read current page title/i })).toBeTruthy();
    expect(screen.queryByText(/Sign Language Guide/i)).toBeNull();
  });

  it('updates preferences in Settings with immediate UI update and preserves valid config on backend failure', async () => {
    let dbUser = makeUser({
      preferences: { modes: ['DEAF'], voiceInstructions: false, highContrast: false },
    });
    let shouldFailSave = true;
    localStorage.setItem('naviguide_auth_token', 'tok-settings');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return new Response(JSON.stringify({ user: dbUser }), { status: 200 });
      }
      if (url.endsWith('/communication/phrases')) {
        return new Response(JSON.stringify({ phrases: [] }), { status: 200 });
      }
      if (url.endsWith('/auth/preferences') && init?.method === 'PUT') {
        if (shouldFailSave) {
          return new Response(JSON.stringify({ error: 'Database temporarily unavailable' }), {
            status: 503,
          });
        }
        const patch = JSON.parse(String(init.body)) as Partial<UserPreferences>;
        dbUser = makeUser({
          preferences: { ...dbUser.preferences, ...patch },
        });
        return new Response(JSON.stringify({ user: dbUser }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    renderAppRoutes(
      '/settings',
      <Routes>
        <Route path="/settings" element={<SettingsPage />} />
      </Routes>
    );

    await screen.findByText(/Accessibility Preferences/i);
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-experience')).toBe('deaf')
    );

    // Select NON_SPEAKING alongside DEAF and submit form while backend fails
    const nonSpeakingBtn = screen.getByRole('button', { name: /^Non-Speaking$/i });
    fireEvent.click(nonSpeakingBtn);
    const saveBtn = screen.getByRole('button', { name: /Save Settings/i });
    fireEvent.submit(saveBtn.closest('form')!);

    await screen.findByText(/Database temporarily unavailable/i);
    expect(screen.queryByText(/Preferences saved to your account/i)).toBeNull();
    // Crucial check: previous valid configuration is preserved!
    expect(document.documentElement.getAttribute('data-experience')).toBe('deaf');
    expect(screen.queryByRole('button', { name: /Open quick communication card/i })).toBeNull();

    // Backend recovers -> user clicks Retry Save -> succeeds & immediately updates UI!
    shouldFailSave = false;
    fireEvent.click(screen.getByRole('button', { name: /Retry Save/i }));

    await screen.findByText(/Preferences saved to your account/i);
    expect(document.documentElement.getAttribute('data-experience')).toBe('combined');
    expect(screen.getByRole('button', { name: /Open quick communication card/i })).toBeTruthy();
  });
});
