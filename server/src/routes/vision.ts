import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, optionalAuth, requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  analyzePythonHands,
  analyzePythonObstacles,
  checkPythonVisionHealth,
  PythonVisionServiceError,
} from '../services/pythonVisionClient.js';

const router = Router();

const pythonVisionLimiter = createRateLimiter({
  name: 'python-vision-frames',
  windowMs: 60_000,
  maxRequests: 240,
  keyByUser: true,
  message: 'Python CV frame rate limit reached briefly. Pause scanning or use Browser On-Device mode.',
});

const frameSchema = z.object({
  imageBase64: z.string().min(32).max(2_400_000),
  specializedScan: z.boolean().optional(),
  motionSpanX: z.number().min(0).max(2).optional(),
});

router.get('/python-status', optionalAuth, async (_req: AuthenticatedRequest, res) => {
  const status = await checkPythonVisionHealth();
  res.json(status);
});

router.use(requireAuth);

router.post(
  '/python-obstacles',
  pythonVisionLimiter,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = frameSchema.parse(req.body);
      const result = await analyzePythonObstacles({
        imageBase64: data.imageBase64,
        specializedScan: data.specializedScan,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof PythonVisionServiceError) {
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
  '/python-hands',
  pythonVisionLimiter,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = frameSchema.parse(req.body);
      const result = await analyzePythonHands({
        imageBase64: data.imageBase64,
        motionSpanX: data.motionSpanX,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof PythonVisionServiceError) {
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
