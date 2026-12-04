import type { UserRole } from '../types';

export interface ClientPageInfo {
  route: string;
  title: string;
  requiresAuth: boolean;
  requiresAdmin?: boolean;
  summary: string;
  steps: string[];
}

export const CLIENT_PAGE_REGISTRY: ClientPageInfo[] = [
  {
    route: '/',
    title: 'Home',
    requiresAuth: false,
    summary: 'Welcome landing page introducing NAVIGUIDE AI accessibility modes and sign-in entry.',
    steps: ['Tap Sign In or Get Started to create or restore your accessible account.'],
  },
  {
    route: '/auth',
    title: 'Sign In',
    requiresAuth: false,
    summary: 'Sign in with your email and password to restore your saved accessibility preferences.',
    steps: ['Enter your email address and password, then click Sign In.'],
  },
  {
    route: '/login',
    title: 'Sign In',
    requiresAuth: false,
    summary: 'Sign in to restore your saved accessibility preferences.',
    steps: ['Enter your email address and password, then click Sign In.'],
  },
  {
    route: '/register',
    title: 'Create Account',
    requiresAuth: false,
    summary: 'Create a new account and select your initial accessibility profile(s).',
    steps: [
      'Enter your full name, pick one or more accessibility profiles (or Standard), add email and password, and submit.',
    ],
  },
  {
    route: '/onboarding',
    title: 'Accessibility Onboarding',
    requiresAuth: true,
    summary: 'Step-by-step detailed accessibility configuration wizard.',
    steps: ['Choose your primary profiles, customize alerts, and save to open your dashboard.'],
  },
  {
    route: '/dashboard',
    title: 'Dashboard',
    requiresAuth: true,
    summary: 'Your profile-adaptive home workspace with quick navigation, alerts, and nearby places.',
    steps: ['Search any destination, refresh GPS, or choose an accessible action card.'],
  },
  {
    route: '/routes',
    title: 'Accessible Route Planner',
    requiresAuth: true,
    summary:
      'Search any location worldwide using OpenStreetMap autocomplete or map pin selection, and compare Safest, Balanced, and Fastest pedestrian routes.',
    steps: [
      'Set your Starting Location using GPS, text search, or map click.',
      'Type your Destination and pick a verified OpenStreetMap suggestion.',
      'Tap Compare 3 Accessible Routes, inspect accessibility status, and start navigation.',
    ],
  },
  {
    route: '/navigate',
    title: 'Live Navigation',
    requiresAuth: true,
    summary:
      'Turn-by-turn guidance with remaining distance, ETA, live GPS tracking, off-route recalculation, and obstacle rerouting.',
    steps: [
      'Follow the current step banner, enable Live GPS Watch for off-route detection, or use Obstacle Ahead — Reroute.',
    ],
  },
  {
    route: '/vision',
    title: 'AI Vision Assistant',
    requiresAuth: true,
    summary:
      'On-device TensorFlow.js camera obstacle scanner with left/center/right cues and spoken or visual warnings.',
    steps: ['Press Start Camera to scan surroundings locally; frames stay in your browser.'],
  },
  {
    route: '/facilities',
    title: 'Nearby Accessible Places',
    requiresAuth: true,
    summary:
      'Find nearby hospitals, pharmacies, public and accessible toilets, bus stops, railways, colleges, and restaurants with honest accessibility tags.',
    steps: [
      'Select a category filter, confirm your GPS or manual area, tap Find Nearby Places, and choose Route to navigate.',
    ],
  },
  {
    route: '/sign-language',
    title: 'Sign Language Guide',
    requiresAuth: true,
    summary: 'Visual sign-language reference cards for essential, navigation, and emergency phrases.',
    steps: ['Browse cards by category for quick communication assistance.'],
  },
  {
    route: '/emergency',
    title: 'Emergency SOS',
    requiresAuth: true,
    summary:
      'Manage trusted contacts, prepare emergency messages with optional GPS location, and trigger SOS alerts with cancel countdown.',
    steps: ['Configure trusted contacts, verify GPS consent, and trigger Emergency SOS when needed.'],
  },
  {
    route: '/reports',
    title: 'Community Barrier Reports',
    requiresAuth: true,
    summary: 'Report sidewalk barriers, broken ramps, and unsafe crossings to warn travelers.',
    steps: ['Select category, set location, describe the barrier, and submit.'],
  },
  {
    route: '/history',
    title: 'Navigation History',
    requiresAuth: true,
    summary: 'Review past completed trips and launch quick routes to saved destinations.',
    steps: ['Click any saved destination to open Route Planner prefilled with that place.'],
  },
  {
    route: '/settings',
    title: 'Profile & Settings',
    requiresAuth: true,
    summary:
      'Edit accessibility profiles, visual/audio/vibration alert settings, contrast, text size, permissions, and password.',
    steps: [
      'Tap Edit Preferences under Accessibility Preferences to switch profiles, then Save Changes.',
    ],
  },
  {
    route: '/admin',
    title: 'Admin Dashboard',
    requiresAuth: true,
    requiresAdmin: true,
    summary: 'Administrator moderation console for reports, facilities, users, and feedback.',
    steps: ['Switch tabs to moderate submitted barrier reports, facilities, and user roles.'],
  },
];

export function normalizeClientPath(path: string): string {
  return path.trim().split('?')[0].split('#')[0] || '/';
}

export function getPageInfo(path: string): ClientPageInfo | null {
  const clean = normalizeClientPath(path);
  return CLIENT_PAGE_REGISTRY.find((p) => p.route === clean) ?? null;
}

export function validateClientRouteTarget(
  rawUrl: string | null | undefined,
  auth: { isAuthenticated: boolean; role?: UserRole | null }
): { valid: boolean; navigateTo: string | null; reason?: string } {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, navigateTo: null };
  }
  const trimmed = rawUrl.trim();
  // Strictly allow only relative registered paths (no external origins or javascript:)
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return {
      valid: false,
      navigateTo: null,
      reason: 'Blocked unsafe or external navigation target.',
    };
  }
  const [pathname, query = ''] = trimmed.split('?');
  const page = getPageInfo(pathname);
  if (!page) {
    return {
      valid: false,
      navigateTo: null,
      reason: `Page "${pathname}" does not exist in NAVIGUIDE AI.`,
    };
  }
  if (page.requiresAuth && !auth.isAuthenticated) {
    return {
      valid: false,
      navigateTo: '/auth',
      reason: `${page.title} requires signing in first.`,
    };
  }
  if (page.requiresAdmin && auth.role !== 'ADMIN') {
    return {
      valid: false,
      navigateTo: null,
      reason: 'Administrator access is required for Admin Dashboard.',
    };
  }
  if (page.route === '/register') {
    return { valid: true, navigateTo: '/auth?tab=register' };
  }
  if (page.route === '/login') {
    return { valid: true, navigateTo: '/auth' };
  }
  return {
    valid: true,
    navigateTo: query ? `${page.route}?${query}` : page.route,
  };
}

/**
 * Deterministic safe local command matcher used ONLY when the user is signed out
 * or when Gemini AI is unavailable/unconfigured. Never executes arbitrary routes.
 */
export function resolveSafeOfflineAssistantCommand(
  rawInput: string,
  currentPath: string,
  auth: { isAuthenticated: boolean; role?: UserRole | null }
): {
  reply: string;
  targetUrl: string | null;
  requiresSignIn?: boolean;
} {
  const text = rawInput.trim().toLowerCase();
  const page = getPageInfo(currentPath);

  if (
    text.includes('what is this page') ||
    text.includes('explain this page') ||
    text.includes('what does this page')
  ) {
    if (page) {
      return {
        reply: `You are on ${page.title}. ${page.summary} Steps: ${page.steps.join(' ')}`,
        targetUrl: null,
      };
    }
    return {
      reply: 'You are using NAVIGUIDE AI. Ask to open Dashboard, Routes, Nearby Places, Camera, Emergency SOS, or Settings.',
      targetUrl: null,
    };
  }

  if (text.includes('how do i use') || text.includes('help')) {
    if (page) {
      return {
        reply: `How to use ${page.title}: ${page.steps.join(' ')}`,
        targetUrl: null,
      };
    }
  }

  const intentRoutes: Array<{ pattern: RegExp; url: string; label: string }> = [
    { pattern: /\b(register|create account|sign up|signup)\b/i, url: '/register', label: 'Create Account' },
    { pattern: /\b(login|log in|sign in|signin)\b/i, url: '/auth', label: 'Sign In' },
    { pattern: /\b(home|landing)\b/i, url: '/', label: 'Home' },
    { pattern: /\b(dashboard|workspace)\b/i, url: '/dashboard', label: 'Dashboard' },
    { pattern: /\b(hospital|clinic|medical)\b/i, url: '/facilities?category=HOSPITAL', label: 'Nearby Hospitals' },
    { pattern: /\b(restroom|toilet|bathroom)\b/i, url: '/facilities?category=ACCESSIBLE_RESTROOM', label: 'Nearby Restrooms' },
    { pattern: /\b(facilities|nearby|places)\b/i, url: '/facilities', label: 'Nearby Accessible Places' },
    { pattern: /\b(camera|vision|obstacle)\b/i, url: '/vision', label: 'AI Vision Assistant' },
    { pattern: /\b(emergency|sos)\b/i, url: '/emergency', label: 'Emergency SOS' },
    { pattern: /\b(live navigation|start navigation|navigate page)\b/i, url: '/navigate', label: 'Live Navigation' },
    { pattern: /\b(routes?|route planner|find my destination)\b/i, url: '/routes', label: 'Accessible Route Planner' },
    { pattern: /\b(settings|preference|profile|accessibility|voice guidance)\b/i, url: '/settings', label: 'Profile & Settings' },
    { pattern: /\b(report|barrier)\b/i, url: '/reports', label: 'Community Reports' },
    { pattern: /\b(history|past trips)\b/i, url: '/history', label: 'Navigation History' },
    { pattern: /\b(sign language|signs)\b/i, url: '/sign-language', label: 'Sign Language Guide' },
  ];

  for (const item of intentRoutes) {
    if (item.pattern.test(text)) {
      const check = validateClientRouteTarget(item.url, auth);
      if (!check.valid) {
        return {
          reply: check.reason ?? 'Please sign in first to open this page.',
          targetUrl: null,
          requiresSignIn: !auth.isAuthenticated,
        };
      }
      return {
        reply: `Opening ${item.label}.`,
        targetUrl: check.navigateTo,
      };
    }
  }

  if (!auth.isAuthenticated) {
    return {
      reply:
        'Sign in or create an account to use the full Gemini-powered AI voice assistant, save accessibility preferences, and open protected pages.',
      targetUrl: null,
      requiresSignIn: true,
    };
  }

  return {
    reply:
      'I can explain this page or open Dashboard, Route Planner, Live Navigation, AI Vision Camera, Nearby Places, Emergency SOS, or Settings.',
    targetUrl: null,
  };
}
