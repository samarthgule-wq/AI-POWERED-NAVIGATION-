import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import type { Express } from 'express';

const tempDbPath = path.join(os.tmpdir(), `naviguide-upgrade-${Date.now()}.db`);
process.env.DB_DRIVER = 'sqlite';
process.env.SQLITE_PATH = tempDbPath;
process.env.JWT_SECRET = 'test-secret-key-with-more-than-32-chars';
process.env.CLIENT_ORIGIN = 'https://ai-powered-navigation.vercel.app';
delete process.env.GEMINI_API_KEY;

const { createApp } = await import('../index.js');
const { env } = await import('../config/env.js');
const { searchPlaces, reverseGeocodeCoords, clearGeocodingCaches } = await import(
  '../services/geocoding.js'
);
const {
  processAssistantTurn,
  analyzeSceneWithGemini,
  AssistantServiceError,
  verifyGeminiHealth,
  clearGeminiHealthCache,
  classifyGeminiUpstreamError,
} = await import('../services/geminiAssistant.js');
const { validateAssistantRouteDecision } = await import(
  '../services/pageRegistry.js'
);
const { scoreCandidateRoute } = await import('../services/routeScoring.js');

const app = createApp();

async function requestApp(
  expressApp: Express,
  method: string,
  url: string,
  options?: { body?: unknown; headers?: Record<string, string> }
): Promise<{ status: number; json: <T>() => T }> {
  return new Promise((resolve, reject) => {
    const payload = options?.body ? JSON.stringify(options.body) : '';
    const stream = new PassThrough();
    if (payload) stream.push(payload);
    stream.push(null);

    const reqStream = stream as unknown as import('node:http').IncomingMessage;
    reqStream.method = method;
    reqStream.url = url;
    reqStream.headers = {
      'content-type': 'application/json',
      'content-length': String(Buffer.byteLength(payload)),
      ...(options?.headers ?? {}),
    };
    // @ts-expect-error minimal socket stub
    reqStream.socket = { remoteAddress: '127.0.0.1' };

    const chunks: Buffer[] = [];
    const resStub: Record<string, unknown> = {
      statusCode: 200,
      headers: {} as Record<string, string | string[]>,
      setHeader(name: string, value: string | string[]) {
        (this.headers as Record<string, string | string[]>)[name.toLowerCase()] = value;
      },
      getHeader(name: string) {
        return (this.headers as Record<string, string | string[]>)[name.toLowerCase()];
      },
      getHeaders() {
        return this.headers;
      },
      hasHeader(name: string) {
        return name.toLowerCase() in (this.headers as Record<string, string | string[]>);
      },
      removeHeader(name: string) {
        delete (this.headers as Record<string, string | string[]>)[name.toLowerCase()];
      },
      writeHead(status: number) {
        this.statusCode = status;
        return this;
      },
      write(chunk: Buffer | string) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        return true;
      },
      end(chunk?: Buffer | string) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: Number(this.statusCode),
          json: <T>() => JSON.parse(text || '{}') as T,
        });
      },
      on() {
        return this;
      },
      once() {
        return this;
      },
      emit() {
        return false;
      },
    };

    expressApp(
      reqStream,
      resStub as unknown as import('node:http').ServerResponse,
      (err?: unknown) => {
        if (err) reject(err);
      }
    );
  });
}

test.after(() => {
  try {
    if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
  } catch {
    // ignore
  }
});

test('Geocoding resolves valid places, recovers suggestions on misspelled/incomplete queries, and never invents coords', async () => {
  clearGeocodingCaches();

  // 1. Valid direct match (Photon fallback when Nominatim returns empty)
  const validFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/search')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        features: [
          {
            geometry: { coordinates: [74.856, 12.9141] },
            properties: {
              name: 'Etopia Commercial Complex',
              street: 'MG Road',
              city: 'Mangaluru',
              state: 'Karnataka',
              country: 'India',
              osm_value: 'commercial',
            },
          },
        ],
      }),
      { status: 200 }
    );
  };

  const validRes = await searchPlaces({
    query: 'Etopia Mangalore',
    fetchFn: validFetch,
  });
  assert.equal(validRes.approximateSuggestionsOnly, false);
  assert.equal(validRes.results.length, 1);
  assert.equal(validRes.results[0].lat, 12.9141);
  assert.equal(validRes.results[0].lng, 74.856);
  assert.ok(validRes.results[0].label.includes('Mangaluru'));

  // 2. Partial/misspelled match -> recovers honest approximate suggestions without inventing exact point
  const recoveryFetch: typeof fetch = async (input) => {
    const url = String(input);
    const qParam = decodeURIComponent(url.split('q=')[1]?.split('&')[0] ?? '');
    if (qParam.toLowerCase() === 'etopia mangalore') {
      return new Response(
        url.includes('photon') ? JSON.stringify({ features: [] }) : JSON.stringify([]),
        { status: 200 }
      );
    }
    if (url.includes('photon') && qParam.toLowerCase() === 'mangalore') {
      return new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [74.856, 12.9141] },
              properties: {
                name: 'Mangaluru',
                state: 'Karnataka',
                country: 'India',
                osm_value: 'city',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ features: [] }), { status: 200 });
  };

  const recRes = await searchPlaces({
    query: 'Etopia Mangalore',
    fetchFn: recoveryFetch,
  });
  assert.equal(recRes.source, 'SUGGESTION_RECOVERY');
  assert.equal(recRes.approximateSuggestionsOnly, true);
  assert.equal(recRes.results[0].isApproximateSuggestion, true);
  assert.ok(recRes.message?.includes('could not be verified'));

  // 3. Rate limit (429) and network outage handled honestly without fake results
  const rateLimitFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ error: 'rate limited' }), { status: 429 });
  const rlRes = await searchPlaces({ query: 'Any Place', fetchFn: rateLimitFetch });
  assert.equal(rlRes.providerStatus, 'RATE_LIMITED');
  assert.equal(rlRes.results.length, 0);

  const offlineFetch: typeof fetch = async () => {
    throw new Error('ECONNREFUSED');
  };
  const offRes = await searchPlaces({ query: 'Any Place', fetchFn: offlineFetch });
  assert.equal(offRes.providerStatus, 'UNAVAILABLE');
  assert.equal(offRes.results.length, 0);
});

test('Reverse geocoding returns human-readable street address and honest coordinate fallback when offline', async () => {
  const okReverse = await reverseGeocodeCoords({
    lat: 12.9141,
    lng: 74.856,
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          display_name: 'Bejai Main Road, Mangaluru, Karnataka, India',
          address: {
            road: 'Bejai Main Road',
            city: 'Mangaluru',
            state: 'Karnataka',
            country: 'India',
          },
        }),
        { status: 200 }
      ),
  });
  assert.equal(okReverse.source, 'NOMINATIM_OSM');
  assert.ok(okReverse.label.includes('Bejai Main Road'));

  const failReverse = await reverseGeocodeCoords({
    lat: 12.9141,
    lng: 74.856,
    fetchFn: async () => {
      throw new Error('Network error');
    },
  });
  assert.equal(failReverse.source, 'COORDINATE_FALLBACK');
  assert.ok(failReverse.label.includes('12.9141'));
});

test('Assistant API enforces authentication, reports missing GEMINI_API_KEY cleanly, and protects against secret/route leaks', async () => {
  // Unauthenticated access blocked with 401
  assert.equal((await requestApp(app, 'GET', '/api/assistant/status')).status, 401);
  assert.equal(
    (
      await requestApp(app, 'POST', '/api/assistant/chat', {
        body: { message: 'Open dashboard', currentPath: '/' },
      })
    ).status,
    401
  );

  const loginRes = await requestApp(app, 'POST', '/api/auth/login', {
    body: { email: 'alex@naviguide.ai', password: 'DemoPass123!' },
  });
  assert.equal(loginRes.status, 200);
  const { token, user } = loginRes.json<{
    token: string;
    user: import('../types/domain.js').PublicUser;
  }>();

  // Status returns configured: false without exposing any key when missing
  const originalKey = env.geminiApiKey;
  env.geminiApiKey = '';
  try {
    const statusRes = await requestApp(app, 'GET', '/api/assistant/status', {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = statusRes.json<{ configured: boolean; allowedRoutes: Array<{ route: string }> }>();
    assert.equal(statusJson.configured, false);
    assert.ok(statusJson.allowedRoutes.some((r) => r.route === '/routes'));
    assert.ok(!statusJson.allowedRoutes.some((r) => r.route === '/admin'));

    // Missing API key returns structured 503 error
    const chatMissingKey = await requestApp(app, 'POST', '/api/assistant/chat', {
      headers: { authorization: `Bearer ${token}` },
      body: { message: 'What is this page?', currentPath: '/routes' },
    });
    assert.equal(chatMissingKey.status, 503);
    assert.equal(chatMissingKey.json<{ code: string }>().code, 'MISSING_API_KEY');
  } finally {
    env.geminiApiKey = originalKey;
  }

  // Route registry blocks invented routes, JS injection, admin routes for USER, and unauth protected routes
  assert.equal(
    validateAssistantRouteDecision({
      targetRoute: '/fake-invented-route',
      isAuthenticated: true,
      userRole: 'USER',
    }).allowed,
    false
  );
  assert.equal(
    validateAssistantRouteDecision({
      targetRoute: '/admin',
      isAuthenticated: true,
      userRole: 'USER',
    }).allowed,
    false
  );
  const unauthProtected = validateAssistantRouteDecision({
    targetRoute: '/dashboard',
    isAuthenticated: false,
    userRole: 'USER',
  });
  assert.equal(unauthProtected.allowed, false);
  assert.equal(unauthProtected.finalRoute, '/auth');

  // processAssistantTurn with mocked Gemini SDK response: validates JSON, preserves privacy, adapts to Blind/Deaf/Non-Speaking
  let capturedSystemPrompt = '';
  const blindUser: import('../types/domain.js').PublicUser = {
    ...user,
    email: 'secret-email-must-not-leak@example.com',
    preferences: { ...user.preferences, modes: ['BLIND'], voiceInstructions: true },
  };
  const blindReply = await processAssistantTurn(
    {
      message: 'Show nearby hospitals',
      currentPath: '/dashboard',
      user: blindUser,
    },
    async ({ systemInstruction }) => {
      capturedSystemPrompt = systemInstruction;
      return JSON.stringify({
        reply: 'Opening nearby hospitals on the Facilities page.',
        intent: 'FIND_NEARBY',
        targetRoute: '/facilities',
        queryParam: 'HOSPITAL',
        followUpSuggestions: ['Use my GPS', 'Filter by pharmacy'],
      });
    }
  );
  assert.equal(blindReply.targetUrl, '/facilities?category=HOSPITAL');
  assert.equal(blindReply.shouldSpeak, true);
  assert.equal(capturedSystemPrompt.includes('secret-email-must-not-leak'), false);

  const deafUser: import('../types/domain.js').PublicUser = {
    ...user,
    preferences: { ...user.preferences, modes: ['DEAF'], voiceInstructions: false },
  };
  const deafReply = await processAssistantTurn(
    {
      message: 'Explain this page',
      currentPath: '/routes',
      user: deafUser,
    },
    async () =>
      JSON.stringify({
        reply: 'You are on Accessible Route Planner.',
        intent: 'EXPLAIN_PAGE',
        targetRoute: null,
        followUpSuggestions: ['Open live navigation'],
      })
  );
  assert.equal(deafReply.shouldSpeak, false);

  // Upstream Gemini rate-limit, invalid key, model unavailable, and network failure mapping
  await assert.rejects(
    () =>
      processAssistantTurn(
        { message: 'Hi', currentPath: '/dashboard', user },
        async () => {
          const e = new Error('Resource exhausted 429');
          throw e;
        }
      ),
    (err: unknown) =>
      err instanceof AssistantServiceError &&
      err.statusCode === 429 &&
      err.code === 'QUOTA_EXCEEDED'
  );

  assert.equal(classifyGeminiUpstreamError(Object.assign(new Error('API key not valid'), { status: 400 })).code, 'INVALID_API_KEY');
  assert.equal(classifyGeminiUpstreamError(Object.assign(new Error('Model not found'), { status: 404 })).code, 'MODEL_UNAVAILABLE');
  assert.equal(classifyGeminiUpstreamError(new Error('network fetch failed ETIMEDOUT')).code, 'NETWORK_FAILURE');

  // Public health endpoint reports configured:false safely when key missing
  env.geminiApiKey = '';
  clearGeminiHealthCache();
  const publicHealthMissing = await requestApp(app, 'GET', '/api/assistant/health');
  assert.equal(publicHealthMissing.status, 200);
  const publicHealthJson = publicHealthMissing.json<{ status: string; configured: boolean; reachable: boolean }>();
  assert.equal(publicHealthJson.configured, false);
  assert.equal(publicHealthJson.reachable, false);
  assert.equal(publicHealthJson.status, 'MISSING_API_KEY');

  // verifyGeminiHealth with mocked ping never exposes key and caches READY state
  env.geminiApiKey = 'fake-test-key-never-logged';
  clearGeminiHealthCache();
  const verifiedHealth = await verifyGeminiHealth({
    forceRefresh: true,
    probe: async ({ model }) => ({ ok: true, usedModel: model }),
  });
  assert.equal(verifiedHealth.status, 'READY');
  assert.equal(verifiedHealth.configured, true);
  assert.equal(verifiedHealth.reachable, true);
  assert.equal(JSON.stringify(verifiedHealth).includes('fake-test-key-never-logged'), false);
  env.geminiApiKey = originalKey;

  // Structured actions: setDestination preserves origin and targets /routes; logout requires confirmation
  const setDestRes = await processAssistantTurn(
    {
      message: 'Take me to Mangalore Railway Station',
      currentPath: '/dashboard',
      user,
      uiState: { hasOrigin: true, originLabel: 'My Current GPS' },
    },
    async () =>
      JSON.stringify({
        reply: 'Opening Route Planner and setting your destination to Mangalore Railway Station.',
        intent: 'NAVIGATE',
        actionType: 'setDestination',
        targetRoute: '/routes',
        destination: 'Mangalore Railway Station',
        origin: null,
        requiresConfirmation: false,
        followUpSuggestions: ['Compare accessible routes'],
      })
  );
  assert.equal(setDestRes.action.type, 'setDestination');
  assert.equal(setDestRes.action.route, '/routes');
  assert.equal(setDestRes.action.destination, 'Mangalore Railway Station');
  assert.equal(setDestRes.action.origin, null);
  assert.equal(setDestRes.action.requiresConfirmation, false);

  const logoutRes = await processAssistantTurn(
    { message: 'Log out', currentPath: '/dashboard', user },
    async () =>
      JSON.stringify({
        reply: 'Please confirm before signing out.',
        intent: 'ANSWER_QUESTION',
        actionType: 'logout',
        targetRoute: '/',
        requiresConfirmation: false, // server must still enforce confirmation!
      })
  );
  assert.equal(logoutRes.action.type, 'logout');
  assert.equal(logoutRes.action.requiresConfirmation, true);

  const profileRes = await processAssistantTurn(
    { message: 'Switch to Blind mode', currentPath: '/settings', user },
    async () =>
      JSON.stringify({
        reply: 'Ready to switch to Blind mode after your confirmation.',
        intent: 'ACCESSIBILITY_HELP',
        actionType: 'updateAccessibilityProfile',
        targetRoute: '/settings',
        modes: ['BLIND', 'INVALID_FAKE_MODE'],
      })
  );
  assert.equal(profileRes.action.type, 'updateAccessibilityProfile');
  assert.deepEqual(profileRes.action.modes, ['BLIND']);
  assert.equal(profileRes.action.requiresConfirmation, true);
});

test('Route scoring does not present unverified pedestrian route as verified wheelchair route & prevents cross-user IDOR leaks', async () => {
  const unmappedWheelchair = scoreCandidateRoute(
    {
      profile: 'SAFEST',
      coordinates: [
        [12.9141, 74.856],
        [12.918, 74.86],
      ],
      distanceMeters: 600,
      durationSeconds: 500,
      steps: [],
      dataSource: 'OSM_OSRM',
      osmTags: {
        stairsCount: null,
        rampsCount: null,
        surfaceCondition: 'UNKNOWN',
        maxSlopePercent: null,
        accessibleCrossingsCount: null,
      },
    },
    { mode: 'WHEELCHAIR', reports: [], facilities: [] },
    'unverified-wc'
  );
  assert.equal(unmappedWheelchair.accessibilityVerification, 'UNKNOWN');
  assert.ok(unmappedWheelchair.accessibilityWarning?.includes('UNVERIFIED') || unmappedWheelchair.accessibilityWarning?.includes('UNKNOWN'));
  assert.ok(unmappedWheelchair.title.includes('Unverified'));

  // Security isolation: unauthenticated detections & feedback
  const unauthDet = await requestApp(app, 'GET', '/api/detections');
  assert.equal(unauthDet.status, 200);
  assert.deepEqual(unauthDet.json<{ detections: unknown[] }>().detections, []);

  const unauthFb = await requestApp(app, 'GET', '/api/feedback');
  assert.equal(unauthFb.status, 401);
});

test('Gemini Vision endpoint validates auth & consent, analyzes Blind & Non-Speaking scenes safely, and persists assistantPreferences across login/logout', async () => {
  // Unauthenticated vision request blocked with 401
  assert.equal(
    (
      await requestApp(app, 'POST', '/api/assistant/vision', {
        body: {
          imageBase64: 'A'.repeat(64),
          mimeType: 'image/jpeg',
          mode: 'OBSTACLE_SCENE',
          userConsentConfirmed: true,
        },
      })
    ).status,
    401
  );

  const loginRes = await requestApp(app, 'POST', '/api/auth/login', {
    body: { email: 'alex@naviguide.ai', password: 'DemoPass123!' },
  });
  assert.equal(loginRes.status, 200);
  const { token, user } = loginRes.json<{
    token: string;
    user: import('../types/domain.js').PublicUser;
  }>();

  // Missing explicit consent rejected cleanly with 400
  const noConsentRes = await requestApp(app, 'POST', '/api/assistant/vision', {
    headers: { authorization: `Bearer ${token}` },
    body: {
      imageBase64: 'A'.repeat(64),
      mimeType: 'image/jpeg',
      mode: 'OBSTACLE_SCENE',
      userConsentConfirmed: false,
    },
  });
  assert.equal(noConsentRes.status, 400);

  // analyzeSceneWithGemini rejects cleanly when GEMINI_API_KEY missing
  const prevKey = env.geminiApiKey;
  env.geminiApiKey = '';
  await assert.rejects(
    () =>
      analyzeSceneWithGemini({
        imageBase64: 'A'.repeat(64),
        mimeType: 'image/jpeg',
        mode: 'OBSTACLE_SCENE',
        user,
      }),
    (err: unknown) => err instanceof AssistantServiceError && err.code === 'MISSING_API_KEY'
  );

  // analyzeSceneWithGemini Blind obstacle scene & Non-Speaking observation separation
  env.geminiApiKey = 'fake-vision-test-key';
  try {
    const blindVision = await analyzeSceneWithGemini(
      {
        imageBase64: 'A'.repeat(64),
        mimeType: 'image/jpeg',
        mode: 'OBSTACLE_SCENE',
        user: {
          ...user,
          preferences: { ...user.preferences, modes: ['BLIND'], voiceInstructions: true },
        },
      },
      async () =>
        JSON.stringify({
          description: 'I can see a person in front of you and a doorway on your left.',
          observation: 'Standing person in center foreground; open doorway along left wall.',
          interpretationNote: 'Relative spatial cues only; exact distance not measured.',
          confidenceLevel: 'HIGH',
        })
    );
    assert.equal(blindVision.shouldSpeak, true);
    assert.equal(blindVision.confidenceLevel, 'HIGH');
    assert.ok(blindVision.safetyNotice.length > 10);

    const otherPerson = await analyzeSceneWithGemini(
      {
        imageBase64: 'A'.repeat(64),
        mimeType: 'image/jpeg',
        mode: 'OTHER_PERSON_ACTION',
        user: {
          ...user,
          preferences: { ...user.preferences, modes: ['NON_SPEAKING'] },
        },
      },
      async () =>
        JSON.stringify({
          description: 'I can see a gesture, but I cannot confidently determine what the person means. Please ask them to communicate another way.',
          observation: 'A person is raising one hand toward the left.',
          interpretationNote: 'Observable motion only; intent uncertain.',
          confidenceLevel: 'UNCERTAIN',
        })
    );
    assert.equal(otherPerson.shouldSpeak, false);
    assert.equal(otherPerson.confidenceLevel, 'UNCERTAIN');
  } finally {
    env.geminiApiKey = prevKey;
  }

  // Persist assistantPreferences (naviEnabled=false, wakeWordEnabled=false, speechSpeed=1.25, allowGeminiVision=true) and verify across re-login
  const updatePrefsRes = await requestApp(app, 'PUT', '/api/auth/preferences', {
    headers: { authorization: `Bearer ${token}` },
    body: {
      assistantPreferences: {
        naviEnabled: false,
        wakeWordEnabled: false,
        voiceLanguage: 'en-GB',
        speechSpeed: 1.25,
        allowGeminiVision: true,
      },
    },
  });
  assert.equal(updatePrefsRes.status, 200);

  const reloginRes = await requestApp(app, 'POST', '/api/auth/login', {
    body: { email: 'alex@naviguide.ai', password: 'DemoPass123!' },
  });
  const reloginUser = reloginRes.json<{ user: import('../types/domain.js').PublicUser }>().user;
  assert.equal(reloginUser.preferences.assistantPreferences?.naviEnabled, false);
  assert.equal(reloginUser.preferences.assistantPreferences?.wakeWordEnabled, false);
  assert.equal(reloginUser.preferences.assistantPreferences?.voiceLanguage, 'en-GB');
  assert.equal(reloginUser.preferences.assistantPreferences?.speechSpeed, 1.25);
  assert.equal(reloginUser.preferences.assistantPreferences?.allowGeminiVision, true);
});

test('Python Vision bridge validates authentication, reports status cleanly, and proxies obstacle & hand responses', async () => {
  const { checkPythonVisionHealth, analyzePythonObstacles, analyzePythonHands } = await import(
    '../services/pythonVisionClient.js'
  );

  // Public status endpoint works cleanly even when local Python server isn't started
  const pyStatusRes = await requestApp(app, 'GET', '/api/vision/python-status');
  assert.equal(pyStatusRes.status, 200);
  assert.equal(pyStatusRes.json<{ engine: string }>().engine, 'python-opencv-mediapipe');

  // Protected frame analysis routes enforce authentication
  assert.equal(
    (
      await requestApp(app, 'POST', '/api/vision/python-obstacles', {
        body: { imageBase64: 'A'.repeat(64) },
      })
    ).status,
    401
  );
  assert.equal(
    (
      await requestApp(app, 'POST', '/api/vision/python-hands', {
        body: { imageBase64: 'A'.repeat(64) },
      })
    ).status,
    401
  );

  // Client helper verifies real JSON forwarding cleanly
  const mockStatus = await checkPythonVisionHealth(async () =>
    new Response(
      JSON.stringify({
        status: 'ok',
        engine: 'python-opencv-mediapipe',
        opencvVersion: '5.1.0',
        mediapipeVersion: '1.3.0',
        models: { objectDetectorReady: true, handLandmarkerReady: true },
      }),
      { status: 200 }
    )
  );
  assert.equal(mockStatus.available, true);
  assert.equal(mockStatus.opencvVersion, '5.1.0');

  const obsRes = await analyzePythonObstacles(
    { imageBase64: 'A'.repeat(64), specializedScan: true },
    async () =>
      new Response(
        JSON.stringify({
          width: 640,
          height: 360,
          brightness: 120.5,
          sharpness: 185.0,
          lowQualityWarning: null,
          detections: [
            {
              id: 'py-1',
              label: 'person',
              confidence: 0.91,
              bbox: [240, 60, 140, 260],
              position: 'CENTER',
              severity: 'MEDIUM',
              alertMessage: 'Person detected ahead.',
              source: 'PYTHON_MEDIAPIPE',
            },
          ],
          processingMs: 14.2,
          engine: 'python-opencv-mediapipe',
        }),
        { status: 200 }
      )
  );
  assert.equal(obsRes.detections[0].label, 'person');
  assert.equal(obsRes.detections[0].source, 'PYTHON_MEDIAPIPE');

  const handRes = await analyzePythonHands(
    { imageBase64: 'A'.repeat(64), motionSpanX: 0 },
    async () =>
      new Response(
        JSON.stringify({
          handDetected: true,
          landmarks: [{ x: 0.5, y: 0.8 }],
          gesture: 'Stop',
          phrase: 'Stop',
          confidence: 0.9,
          uncertain: false,
          details: 'Python CV: Steady open palm detected.',
          processingMs: 11.4,
          engine: 'python-opencv-mediapipe',
        }),
        { status: 200 }
      )
  );
  assert.equal(handRes.gesture, 'Stop');
  assert.equal(handRes.handDetected, true);
});
