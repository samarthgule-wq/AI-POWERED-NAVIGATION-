import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { AuthenticatedRequest, optionalAuth, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  AssistantServiceError,
  analyzeSceneWithGemini,
  processAssistantTurn,
  verifyGeminiHealth,
} from '../services/geminiAssistant.js';
import { ALLOWED_NAVI_ACTIONS, PAGE_REGISTRY } from '../services/pageRegistry.js';

const router = Router();

const assistantLimiter = createRateLimiter({
  name: 'assistant-chat',
  windowMs: 60_000,
  maxRequests: 25,
  keyByUser: true,
  message:
    'NAVI request limit reached for this minute. Please pause briefly and try again.',
});

const visionLimiter = createRateLimiter({
  name: 'assistant-vision',
  windowMs: 60_000,
  maxRequests: 12,
  keyByUser: true,
  message:
    'Gemini Vision sampling rate limit reached. Local camera detection continues to run offline.',
});

const visionSchema = z.object({
  imageBase64: z.string().min(32).max(2_200_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).default('image/jpeg'),
  mode: z.enum(['OBSTACLE_SCENE', 'OTHER_PERSON_ACTION', 'GESTURE_CONTEXT']),
  userConsentConfirmed: z.literal(true, {
    errorMap: () => ({
      message: 'Explicit user consent is required before sending camera frames to Gemini Vision.',
    }),
  }),
  localDetectionsSummary: z.string().max(500).optional(),
  recognizedGesture: z.string().max(120).optional(),
});

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Please enter a message or question.').max(1000),
  currentPath: z.string().trim().min(1).max(120).default('/dashboard'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(1600),
      })
    )
    .max(12)
    .optional(),
  uiState: z
    .object({
      hasOrigin: z.boolean().optional(),
      originLabel: z.string().max(160).optional(),
      hasDestination: z.boolean().optional(),
      destinationLabel: z.string().max(160).optional(),
      hasActiveRoute: z.boolean().optional(),
    })
    .optional(),
  clientCapabilities: z
    .object({
      speechRecognitionSupported: z.boolean().optional(),
      speechSynthesisSupported: z.boolean().optional(),
      geolocationPermission: z
        .enum(['granted', 'denied', 'prompt', 'unknown'])
        .optional(),
    })
    .optional(),
});

// Public / health probe for verifying real Gemini connectivity without leaking API keys
router.get('/health', optionalAuth, async (req: AuthenticatedRequest, res) => {
  const forceRefresh = req.query.refresh === '1';
  const health = await verifyGeminiHealth({ forceRefresh });
  res.json({
    service: 'navi-ai-assistant',
    ...health,
  });
});

router.use(requireAuth);

router.get('/status', async (req: AuthenticatedRequest, res) => {
  const isAdmin = req.auth?.role === 'ADMIN';
  const forceRefresh = req.query.refresh === '1';
  const health = await verifyGeminiHealth({ forceRefresh });
  res.json({
    assistantName: 'NAVI',
    configured: health.configured && health.reachable,
    envKeyPresent: health.configured,
    reachable: health.reachable,
    status: health.status,
    message: health.message,
    model: health.model,
    checkedAt: health.checkedAt,
    allowedActions: ALLOWED_NAVI_ACTIONS,
    allowedRoutes: PAGE_REGISTRY.filter((p) => !p.requiresAdmin || isAdmin).map(
      (p) => ({
        route: p.route,
        title: p.title,
      })
    ),
  });
});

router.post(
  '/chat',
  assistantLimiter,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = chatSchema.parse(req.body);
      const db = getDb();
      const user = await db.getUserById(req.auth!.userId);
      if (!user) {
        throw new HttpError(404, 'User account not found.');
      }

      const result = await processAssistantTurn({
        message: data.message,
        currentPath: data.currentPath,
        history: data.history,
        user,
        uiState: data.uiState,
        clientCapabilities: data.clientCapabilities,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof AssistantServiceError) {
        console.warn(
          `[NAVI Assistant Error] code=${err.code} status=${err.statusCode} userId=${req.auth?.userId ?? 'unknown'}`
        );
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
          retryable: err.retryable,
        });
        return;
      }
      next(err);
    }
  }
);

router.post(
  '/vision',
  visionLimiter,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = visionSchema.parse(req.body);
      const db = getDb();
      const user = await db.getUserById(req.auth!.userId);
      if (!user) {
        throw new HttpError(404, 'User account not found.');
      }

      const result = await analyzeSceneWithGemini({
        imageBase64: data.imageBase64,
        mimeType: data.mimeType,
        mode: data.mode,
        user,
        localDetectionsSummary: data.localDetectionsSummary,
        recognizedGesture: data.recognizedGesture,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof AssistantServiceError) {
        console.warn(
          `[NAVI Vision Error] code=${err.code} status=${err.statusCode} userId=${req.auth?.userId ?? 'unknown'}`
        );
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
          retryable: err.retryable,
        });
        return;
      }
      next(err);
    }
  }
);

export default router;
