import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { getDb } from '../db/client.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  AssistantServiceError,
  processAssistantTurn,
} from '../services/geminiAssistant.js';
import { PAGE_REGISTRY } from '../services/pageRegistry.js';

const router = Router();

const assistantLimiter = createRateLimiter({
  name: 'assistant-chat',
  windowMs: 60_000,
  maxRequests: 20,
  keyByUser: true,
  message: 'AI assistant request limit reached for this minute. Please pause briefly and try again.',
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

router.use(requireAuth);

router.get('/status', (req: AuthenticatedRequest, res) => {
  const isAdmin = req.auth?.role === 'ADMIN';
  res.json({
    configured: Boolean(env.geminiApiKey),
    model: env.geminiModel,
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
        clientCapabilities: data.clientCapabilities,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof AssistantServiceError) {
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
