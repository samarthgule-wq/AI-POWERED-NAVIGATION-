import { FacilityCategory, UserRole } from '../types/domain.js';
import { ServerAccessibilityConfig } from './accessibilityConfig.js';

export interface AppPageDefinition {
  route: string;
  aliases: string[];
  title: string;
  requiresAuth: boolean;
  requiresAdmin?: boolean;
  description: string;
  howToUse: string[];
  controls: string[];
}

export const VALID_FACILITY_CATEGORIES: FacilityCategory[] = [
  'HOSPITAL',
  'PHARMACY',
  'ACCESSIBLE_RESTROOM',
  'PUBLIC_TOILET',
  'BUS_STOP',
  'RAILWAY_STATION',
  'COLLEGE',
  'RESTAURANT',
  'EMERGENCY_SERVICE',
  'RAMP',
  'ELEVATOR',
  'WHEELCHAIR_ENTRANCE',
  'ACCESSIBLE_PARKING',
  'TRANSIT_STATION',
  'PEDESTRIAN_CROSSING',
];

export const PAGE_REGISTRY: AppPageDefinition[] = [
  {
    route: '/',
    aliases: ['home', 'landing', 'start'],
    title: 'Home',
    requiresAuth: false,
    description:
      'NAVIGUIDE AI welcome landing page introducing accessible navigation for Blind, Deaf, Non-Speaking, Wheelchair, and Mobility travelers.',
    howToUse: [
      'Review accessibility modes or select Sign In / Get Started to open your workspace.',
    ],
    controls: ['Sign In', 'Get Started', 'Theme Toggle'],
  },
  {
    route: '/auth',
    aliases: ['login', 'sign in', 'signin', 'account'],
    title: 'Sign In',
    requiresAuth: false,
    description: 'Sign in page to restore your saved accessibility profile and synced settings.',
    howToUse: ['Enter your registered email address and password, then choose Sign In.'],
    controls: ['Email Address', 'Password', 'Sign In', 'Create Account tab'],
  },
  {
    route: '/register',
    aliases: ['create account', 'signup', 'sign up', 'register'],
    title: 'Create Account',
    requiresAuth: false,
    description:
      'Registration view where you create a NAVIGUIDE AI account and select initial accessibility profile(s).',
    howToUse: [
      'Enter your full name, select one or more accessibility profiles (or Standard Navigation), enter email and password, and tap Create Account.',
    ],
    controls: ['Full Name', 'Accessibility Profile choices', 'Email Address', 'Password'],
  },
  {
    route: '/dashboard',
    aliases: ['home dashboard', 'workspace', 'audio home', 'visual hub', 'comm board'],
    title: 'Dashboard',
    requiresAuth: true,
    description:
      'Your accessibility-tailored home hub: Audio Home for Blind mode, Visual Hub for Deaf mode, Comm Board for Non-Speaking mode, or Combined/Standard workspace.',
    howToUse: [
      'Search a destination directly, refresh your GPS location, review nearby accessible facilities, or jump to Live Navigation, Camera, and Emergency SOS.',
    ],
    controls: ['Destination Search', 'Refresh GPS', 'Quick Actions', 'Manage Preferences'],
  },
  {
    route: '/routes',
    aliases: ['route planner', 'routes', 'directions', 'search destination', 'plan route'],
    title: 'Accessible Route Planner',
    requiresAuth: true,
    description:
      'Search any city, street, hospital, college, landmark, or address worldwide, pick points on the map, and compare Safest, Balanced, and Fastest pedestrian routes.',
    howToUse: [
      '1. Set your Starting Location by tapping the GPS button, typing an address, or clicking the map.',
      '2. Type your destination to see OpenStreetMap autocomplete suggestions and select the exact match.',
      '3. Tap Compare 3 Accessible Routes, inspect factor provenance (Verified / Estimated / Unknown), and tap Start Live Navigation.',
    ],
    controls: [
      'Starting Location input & GPS button',
      'Destination autocomplete search',
      'Map pin picker',
      'Route Surface & Step-Free Filters',
      'Compare 3 Accessible Routes button',
    ],
  },
  {
    route: '/navigate',
    aliases: ['live navigation', 'navigation', 'turn by turn', 'start navigation', 'guidance'],
    title: 'Live Navigation',
    requiresAuth: true,
    description:
      'Active turn-by-turn navigation screen showing distance remaining, estimated arrival time, live GPS tracking, automatic off-route recalculation, and obstacle rerouting.',
    howToUse: [
      'Start by selecting a route from the Route Planner.',
      'Use Pause/Resume, Next Step, or Repeat during guidance.',
      'Enable Live GPS Watch for off-route detection and tap Obstacle Ahead — Reroute if a pathway is blocked.',
    ],
    controls: ['Repeat', 'Pause/Resume', 'Next Step / Finish', 'Stop', 'Enable Live GPS Watch', 'Obstacle Ahead — Reroute'],
  },
  {
    route: '/vision',
    aliases: ['camera', 'ai vision', 'vision assistant', 'obstacle camera', 'scan surroundings'],
    title: 'AI Vision Assistant',
    requiresAuth: true,
    description:
      'On-device TensorFlow.js camera obstacle detector with left/center/right position warnings and spoken or visual alerts.',
    howToUse: [
      'Tap Start Camera (grant camera permission when prompted), then tap Scan Surroundings or Auto-Scan Loop to detect obstacles locally.',
    ],
    controls: ['Start Camera', 'Stop Camera', 'Scan Surroundings', 'Auto-Scan Loop', 'Voice Alerts toggle'],
  },
  {
    route: '/facilities',
    aliases: [
      'nearby places',
      'nearby',
      'hospitals',
      'restrooms',
      'pharmacies',
      'facilities',
      'accessible places',
    ],
    title: 'Nearby Accessible Places & Facilities',
    requiresAuth: true,
    description:
      'Find nearby hospitals, pharmacies, public and accessible toilets, bus stops, railway stations, colleges, restaurants, emergency services, ramps, and elevators using OpenStreetMap Overpass.',
    howToUse: [
      'Filter by place category, tap Use Current GPS or search an address, then tap Find Nearby Places (Overpass OSM) and select Route to navigate to any result.',
    ],
    controls: ['Category filter pills', 'Location search / GPS button', 'Find Nearby Places', 'Route button', 'Add Facility'],
  },
  {
    route: '/sign-language',
    aliases: ['sign language', 'signs', 'deaf guide', 'speech to text'],
    title: 'Sign Language Guide',
    requiresAuth: true,
    description:
      'Quick visual sign-language reference cards for essential, navigation, and emergency phrases.',
    howToUse: ['Browse phrase cards by category or filter for Essential, Navigation, and Emergency signs.'],
    controls: ['Category filters', 'Sign step cards'],
  },
  {
    route: '/emergency',
    aliases: ['sos', 'emergency', 'help me', 'trusted contacts', 'emergency assistance'],
    title: 'Emergency SOS',
    requiresAuth: true,
    description:
      'High-priority emergency assistance page to manage trusted contacts, compose or speak an emergency message, optionally attach consented GPS location, and open communication cards.',
    howToUse: [
      'Add trusted contacts first, choose an emergency message template or custom text, toggle GPS sharing if desired, and press Trigger Emergency SOS (includes cancel countdown).',
    ],
    controls: ['Trigger Emergency SOS', 'Trusted Contacts form', 'GPS Consent toggle', 'Emergency Card'],
  },
  {
    route: '/reports',
    aliases: ['reports', 'report barrier', 'community reports', 'obstacles'],
    title: 'Community Barrier Reports',
    requiresAuth: true,
    description:
      'Report broken ramps, blocked sidewalks, unsafe crossings, or non-functional elevators so routing scores avoid active hazards.',
    howToUse: ['Choose obstacle category, set location, describe the barrier, and submit (queues offline automatically if needed).'],
    controls: ['Obstacle Category', 'Description', 'GPS / Map Location', 'Photo upload', 'Submit Report'],
  },
  {
    route: '/history',
    aliases: ['history', 'navigation history', 'past trips', 'saved places'],
    title: 'Navigation History & Saved Places',
    requiresAuth: true,
    description: 'Review completed accessible trips and launch quick routes to your saved destinations.',
    howToUse: ['Review past trip metrics or save a frequent address for one-tap route planning.'],
    controls: ['Recent Trips list', 'Saved Destinations form'],
  },
  {
    route: '/settings',
    aliases: [
      'settings',
      'profile',
      'accessibility preferences',
      'preferences',
      'voice settings',
      'change accessibility preference',
      'help',
    ],
    title: 'Profile & Accessibility Settings',
    requiresAuth: true,
    description:
      'Manage your account profile, edit accessibility mode(s), configure voice speed, high contrast, text size, vibration, permissions, and password.',
    howToUse: [
      'Under Accessibility Preferences, tap Edit Preferences to change your accessibility profile(s), then tap Save Changes.',
      'Toggle Audio Assistance, Visual Banners, Vibration, Text Size, and High Contrast below and save.',
    ],
    controls: ['Edit Preferences', 'Save Changes / Cancel', 'Interface toggles', 'Privacy & Permissions', 'Change Password'],
  },
  {
    route: '/onboarding',
    aliases: ['onboarding', 'setup wizard'],
    title: 'Accessibility Onboarding',
    requiresAuth: true,
    description: 'Guided accessibility preference setup flow.',
    howToUse: ['Select one or more accessibility profiles or Skip for now, fine-tune alerts, and save.'],
    controls: ['Profile cards', 'Continue', 'Skip for now'],
  },
  {
    route: '/admin',
    aliases: ['admin', 'moderation', 'admin dashboard'],
    title: 'Admin Dashboard',
    requiresAuth: true,
    requiresAdmin: true,
    description: 'Administrator-only moderation queue for reports, facilities, user roles, and feedback.',
    howToUse: ['Review pending barrier reports, facilities, and feedback submissions.'],
    controls: ['Reports tab', 'Facilities tab', 'Users tab', 'Feedback tab'],
  },
];

export function normalizeRoutePath(rawPath: string): string {
  const clean = rawPath.trim().split('?')[0].split('#')[0] || '/';
  if (clean === '/login') return '/auth';
  return clean;
}

export function findPageByRoute(rawPath: string): AppPageDefinition | null {
  const normalized = normalizeRoutePath(rawPath);
  return PAGE_REGISTRY.find((p) => p.route === normalized) ?? null;
}

export function sanitizeRouteQueryParam(
  route: string,
  queryParam: string | null | undefined
): string | null {
  if (!queryParam) return null;
  const trimmed = queryParam.trim().slice(0, 140);
  if (!trimmed) return null;
  // Block any dangerous scheme or HTML injection
  if (/javascript:|data:|<|>|script/i.test(trimmed)) return null;

  if (route === '/facilities') {
    const upper = trimmed.toUpperCase().replace(/\s+/g, '_');
    const matched = VALID_FACILITY_CATEGORIES.find((c) => c === upper);
    if (matched) return `category=${encodeURIComponent(matched)}`;
    if (/hospital|clinic|medical/i.test(trimmed)) return 'category=HOSPITAL';
    if (/pharmacy|medicine|chemist/i.test(trimmed)) return 'category=PHARMACY';
    if (/accessible.*(toilet|restroom|bathroom)/i.test(trimmed)) {
      return 'category=ACCESSIBLE_RESTROOM';
    }
    if (/toilet|restroom|bathroom/i.test(trimmed)) return 'category=PUBLIC_TOILET';
    if (/bus/i.test(trimmed)) return 'category=BUS_STOP';
    if (/rail|train|metro/i.test(trimmed)) return 'category=RAILWAY_STATION';
    if (/college|university/i.test(trimmed)) return 'category=COLLEGE';
    if (/restaurant|food|cafe/i.test(trimmed)) return 'category=RESTAURANT';
    if (/emergency|police|fire/i.test(trimmed)) return 'category=EMERGENCY_SERVICE';
    return null;
  }

  if (route === '/routes') {
    return `q=${encodeURIComponent(trimmed)}`;
  }

  return null;
}

export function validateAssistantRouteDecision(params: {
  targetRoute: string | null | undefined;
  queryParam?: string | null;
  isAuthenticated: boolean;
  userRole: UserRole;
}): {
  allowed: boolean;
  finalRoute: string | null;
  finalUrl: string | null;
  blockedReason?: string;
} {
  if (!params.targetRoute) {
    return { allowed: false, finalRoute: null, finalUrl: null };
  }

  const page = findPageByRoute(params.targetRoute);
  if (!page) {
    return {
      allowed: false,
      finalRoute: null,
      finalUrl: null,
      blockedReason: `Route "${params.targetRoute}" is not a registered NAVIGUIDE AI page.`,
    };
  }

  if (page.requiresAuth && !params.isAuthenticated) {
    return {
      allowed: false,
      finalRoute: '/auth',
      finalUrl: '/auth',
      blockedReason: `${page.title} requires an authenticated session. Please sign in first.`,
    };
  }

  if (page.requiresAdmin && params.userRole !== 'ADMIN') {
    return {
      allowed: false,
      finalRoute: null,
      finalUrl: null,
      blockedReason: 'Admin Dashboard requires administrator privileges.',
    };
  }

  const qs = sanitizeRouteQueryParam(page.route, params.queryParam);
  const baseRoute = page.route === '/register' ? '/auth' : page.route;
  const finalQs =
    page.route === '/register'
      ? 'tab=register'
      : page.route === '/auth' && params.targetRoute === '/login'
        ? null
        : qs;

  const finalUrl = finalQs ? `${baseRoute}?${finalQs}` : baseRoute;
  return {
    allowed: true,
    finalRoute: page.route,
    finalUrl,
  };
}

export function buildPageContextSummary(
  currentPath: string,
  config: ServerAccessibilityConfig,
  userRole: UserRole
): string {
  const page = findPageByRoute(currentPath);
  const availablePages = PAGE_REGISTRY.filter((p) => {
    if (p.requiresAdmin && userRole !== 'ADMIN') return false;
    if (
      p.route === '/sign-language' &&
      !config.activeDisabilities.includes('DEAF') &&
      config.profileKey !== 'STANDARD_PROFILE'
    ) {
      return false;
    }
    return true;
  });

  const unavailableHints: string[] = [];
  if (config.capabilities.spokenAlerts === 'disabled') {
    unavailableHints.push(
      'Audio-only instructions and spoken alerts are OFF in this user profile (prioritize visual cues and written instructions).'
    );
  }
  if (config.activeDisabilities.includes('NON_SPEAKING')) {
    unavailableHints.push(
      'User has Non-Speaking profile: NEVER require microphone voice input; prioritize typed commands, quick suggestion buttons, text-to-speech, and communication cards.'
    );
  }
  if (config.activeDisabilities.includes('BLIND')) {
    unavailableHints.push(
      'User has Blind / Low-Vision profile: give concise, screen-reader-friendly spoken instructions, describe buttons cleanly by label without relying on map visuals, and highlight voice commands & AI camera warnings.'
    );
  }
  if (config.activeDisabilities.includes('DEAF')) {
    unavailableHints.push(
      'User has Deaf / Hard-of-Hearing profile: give clear visual text steps, mention visual banners/vibration/captions/Sign Language Guide, and NEVER rely on sound-only cues.'
    );
  }

  const pageText = page
    ? `Current Page: ${page.title} (${page.route})\nDescription: ${page.description}\nControls: ${page.controls.join(', ')}\nHow to use: ${page.howToUse.join(' ')}`
    : `Current Path: ${currentPath}`;

  return [
    pageText,
    `User Accessibility Profile: ${config.summaryLabel} (interface: ${config.interfaceMode})`,
    ...unavailableHints,
    `Allowed Pages for this user: ${availablePages
      .map((p) => `${p.route} (${p.title})`)
      .join(', ')}`,
  ].join('\n\n');
}
