import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import { env } from '../config/env.js';
import { PublicUser } from '../types/domain.js';
import { buildServerAccessibilityConfig } from './accessibilityConfig.js';
import {
  buildPageContextSummary,
  PAGE_REGISTRY,
  validateAssistantRouteDecision,
} from './pageRegistry.js';

export type AssistantIntent =
  | 'NAVIGATE'
  | 'SEARCH_DESTINATION'
  | 'EXPLAIN_PAGE'
  | 'ACCESSIBILITY_HELP'
  | 'FIND_NEARBY'
  | 'ACTIVATE_VOICE_GUIDANCE'
  | 'ANSWER_QUESTION';

export interface AssistantTurnInput {
  message: string;
  currentPath: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  user: PublicUser;
  clientCapabilities?: {
    speechRecognitionSupported?: boolean;
    speechSynthesisSupported?: boolean;
    geolocationPermission?: 'granted' | 'denied' | 'prompt' | 'unknown';
  };
}

export interface AssistantTurnResponse {
  reply: string;
  intent: AssistantIntent;
  targetRoute: string | null;
  targetUrl: string | null;
  followUpSuggestions: string[];
  shouldSpeak: boolean;
  model: string;
}

export class AssistantServiceError extends Error {
  statusCode: number;
  code: string;
  retryable: boolean;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    retryable = false
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
  }
}

const rawGeminiResponseSchema = z.object({
  reply: z.string().min(1).max(1600),
  intent: z
    .enum([
      'NAVIGATE',
      'SEARCH_DESTINATION',
      'EXPLAIN_PAGE',
      'ACCESSIBILITY_HELP',
      'FIND_NEARBY',
      'ACTIVATE_VOICE_GUIDANCE',
      'ANSWER_QUESTION',
    ])
    .default('ANSWER_QUESTION'),
  targetRoute: z.string().max(120).nullable().optional(),
  queryParam: z.string().max(140).nullable().optional(),
  followUpSuggestions: z.array(z.string().max(90)).max(4).optional(),
});

export type GeminiInvoker = (params: {
  model: string;
  systemInstruction: string;
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
  abortSignal: AbortSignal;
}) => Promise<string | { text: string; usedModel: string }>;

async function defaultGeminiInvoker(params: {
  model: string;
  systemInstruction: string;
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
  abortSignal: AbortSignal;
}): Promise<{ text: string; usedModel: string }> {
  if (!env.geminiApiKey) {
    throw new AssistantServiceError(
      503,
      'MISSING_API_KEY',
      'Gemini AI assistant is not configured on the server (GEMINI_API_KEY missing).',
      false
    );
  }

  const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
  const candidateModels = [
    ...new Set([
      params.model,
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
    ]),
  ];

  let lastErr: unknown = null;
  for (const modelName of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          temperature: 0.3,
          maxOutputTokens: 1024,
          ...(modelName.includes('2.5')
            ? { thinkingConfig: { thinkingBudget: 0 } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description:
                  'Clear, friendly, step-by-step response tailored to the user accessibility profile and current page.',
              },
              intent: {
                type: Type.STRING,
                enum: [
                  'NAVIGATE',
                  'SEARCH_DESTINATION',
                  'EXPLAIN_PAGE',
                  'ACCESSIBILITY_HELP',
                  'FIND_NEARBY',
                  'ACTIVATE_VOICE_GUIDANCE',
                  'ANSWER_QUESTION',
                ],
              },
              targetRoute: {
                type: Type.STRING,
                nullable: true,
                description:
                  'Exact allowed NAVIGUIDE AI route path to open ONLY when user asked to go/open/navigate/find nearby, else null.',
              },
              queryParam: {
                type: Type.STRING,
                nullable: true,
                description:
                  'Optional destination query for /routes (e.g. "Civic Hospital") or FacilityCategory for /facilities (e.g. "HOSPITAL", "ACCESSIBLE_RESTROOM", "PHARMACY", "BUS_STOP").',
              },
              followUpSuggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2 to 3 concise follow-up quick-reply options for the user.',
              },
            },
            required: ['reply', 'intent', 'followUpSuggestions'],
          },
          abortSignal: params.abortSignal,
        },
      });

      const text = response.text;
      if (!text || !text.trim()) {
        throw new AssistantServiceError(
          502,
          'INVALID_AI_RESPONSE',
          'Gemini returned an empty response. Please try again.',
          true
        );
      }
      return { text, usedModel: modelName };
    } catch (err) {
      lastErr = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 0;
      const shouldFailover =
        status === 404 ||
        status === 503 ||
        /not found|not supported for generateContent|high demand|UNAVAILABLE/i.test(
          errMsg
        );
      if (shouldFailover && modelName !== candidateModels[candidateModels.length - 1]) {
        continue;
      }
      throw err;
    }
  }

  throw lastErr;
}

function buildSystemInstruction(input: AssistantTurnInput): string {
  const firstName = (input.user.fullName || 'Traveler').split(' ')[0];
  const config = buildServerAccessibilityConfig(input.user.preferences);
  const contextBlock = buildPageContextSummary(
    input.currentPath,
    config,
    input.user.role
  );

  const validRouteDocs = PAGE_REGISTRY.filter(
    (p) => !p.requiresAdmin || input.user.role === 'ADMIN'
  )
    .map((p) => `- ${p.route}: ${p.title} — ${p.description}`)
    .join('\n');

  const capLines = [
    `Browser Speech Recognition available: ${
      input.clientCapabilities?.speechRecognitionSupported ? 'yes' : 'no'
    }`,
    `Browser Speech Synthesis available: ${
      input.clientCapabilities?.speechSynthesisSupported ? 'yes' : 'no'
    }`,
    `GPS Permission: ${input.clientCapabilities?.geolocationPermission ?? 'unknown'}`,
  ].join(' | ');

  return [
    `You are NAVIGUIDE AI Assistant helping ${firstName}.`,
    'SECURITY & ACCURACY RULES:',
    '1. NEVER invent routes, URLs, or features that do not exist in the Allowed Pages list.',
    '2. NEVER claim an unverified route, road, ramp, or facility is accessible.',
    '3. ONLY set targetRoute when the user clearly intends to open/go to a page, search a destination (/routes), or find nearby facilities (/facilities). Otherwise set targetRoute to null.',
    '4. Never give instructions for features that conflict with the user accessibility profile.',
    '5. Keep replies clear, supportive, concise (2-5 sentences or short numbered steps), and strictly in plain text inside JSON.',
    '',
    'CURRENT APPLICATION CONTEXT:',
    contextBlock,
    `Client Device Capabilities: ${capLines}`,
    '',
    'REGISTERED PAGES:',
    validRouteDocs,
  ].join('\n');
}

export async function processAssistantTurn(
  input: AssistantTurnInput,
  invoker: GeminiInvoker = defaultGeminiInvoker
): Promise<AssistantTurnResponse> {
  if (!env.geminiApiKey && invoker === defaultGeminiInvoker) {
    throw new AssistantServiceError(
      503,
      'MISSING_API_KEY',
      'Gemini AI assistant is not configured yet. Add GEMINI_API_KEY to the backend environment variables.',
      false
    );
  }

  const config = buildServerAccessibilityConfig(input.user.preferences);
  const systemInstruction = buildSystemInstruction(input);

  const historyContents = (input.history ?? []).slice(-10).map((turn) => ({
    role: (turn.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
    parts: [{ text: turn.content }],
  }));

  const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [
    ...historyContents,
    { role: 'user', parts: [{ text: input.message }] },
  ];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22_000);

  let rawText: string;
  let usedModel = env.geminiModel;
  try {
    const invoked = await invoker({
      model: env.geminiModel,
      systemInstruction,
      contents,
      abortSignal: controller.signal,
    });
    if (typeof invoked === 'string') {
      rawText = invoked;
    } else {
      rawText = invoked.text;
      usedModel = invoked.usedModel || env.geminiModel;
    }
  } catch (err) {
    if (err instanceof AssistantServiceError) throw err;

    const errName = err instanceof Error ? err.name : '';
    const errMsg = err instanceof Error ? err.message : String(err);
    const statusMatch =
      typeof (err as { status?: unknown })?.status === 'number'
        ? ((err as { status: number }).status)
        : 0;

    if (errName === 'AbortError' || /abort|timed out|timeout/i.test(errMsg)) {
      throw new AssistantServiceError(
        504,
        'AI_TIMEOUT',
        'The AI assistant took too long to respond. Please tap Retry.',
        true
      );
    }

    if (statusMatch === 429 || /rate limit|quota|resource_exhausted|429/i.test(errMsg)) {
      throw new AssistantServiceError(
        429,
        'AI_RATE_LIMITED',
        'AI assistant usage limit reached temporarily. Please wait a moment and try again.',
        true
      );
    }

    throw new AssistantServiceError(
      502,
      'GEMINI_UPSTREAM_ERROR',
      'Could not reach Gemini AI service right now. Please try again in a moment.',
      true
    );
  } finally {
    clearTimeout(timeout);
  }

  const cleanJsonText = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleanJsonText);
  } catch {
    throw new AssistantServiceError(
      502,
      'INVALID_AI_RESPONSE',
      'AI assistant returned an unreadable response. Please try again.',
      true
    );
  }

  const validated = rawGeminiResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new AssistantServiceError(
      502,
      'INVALID_AI_RESPONSE',
      'AI assistant returned an unexpected format. Please try again.',
      true
    );
  }

  const aiData = validated.data;
  const routeCheck = validateAssistantRouteDecision({
    targetRoute: aiData.targetRoute ?? null,
    queryParam: aiData.queryParam ?? null,
    isAuthenticated: true,
    userRole: input.user.role,
  });

  let finalReply = aiData.reply.trim();
  if (aiData.targetRoute && !routeCheck.allowed && routeCheck.blockedReason) {
    finalReply = `${finalReply} (${routeCheck.blockedReason})`;
  }

  const shouldSpeak =
    config.capabilities.spokenAlerts !== 'disabled' &&
    !config.activeDisabilities.includes('DEAF') &&
    (input.user.preferences.voiceInstructions || config.activeDisabilities.includes('BLIND'));

  return {
    reply: finalReply,
    intent: aiData.intent,
    targetRoute: routeCheck.allowed ? routeCheck.finalRoute : null,
    targetUrl: routeCheck.allowed ? routeCheck.finalUrl : null,
    followUpSuggestions: (aiData.followUpSuggestions ?? []).slice(0, 3),
    shouldSpeak,
    model: usedModel,
  };
}
