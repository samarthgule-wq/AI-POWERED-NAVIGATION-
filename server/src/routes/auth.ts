import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import {
  AuthenticatedRequest,
  requireAuth,
  signAuthToken,
} from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { verifyPassword } from '../utils/password.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  fullName: z.string().min(2, 'Please enter your full name').max(80),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const preferencesSchema = z.object({
  fullName: z.string().min(2).max(80).optional(),
  onboarded: z.boolean().optional(),
  modes: z
    .array(
      z.enum([
        'DEAF',
        'BLIND',
        'NON_SPEAKING',
        'OTHER',
        'VISUALLY_IMPAIRED',
        'WHEELCHAIR',
        'MOBILITY_ASSISTANCE',
        'STANDARD',
      ])
    )
    .min(1)
    .optional(),
  voiceInstructions: z.boolean().optional(),
  highContrast: z.boolean().optional(),
  largeText: z.boolean().optional(),
  textSize: z.enum(['normal', 'large', 'xlarge']).optional(),
  reducedMotion: z.boolean().optional(),
  theme: z.enum(['light', 'dark']).optional(),
  preferredLanguage: z.string().min(2).max(15).optional(),
  alertVolume: z.number().int().min(0).max(100).optional(),
  avoidStairs: z.boolean().optional(),
  avoidSteepSlopes: z.boolean().optional(),
  preferRampsElevators: z.boolean().optional(),
  hearingPreferences: z
    .object({
      level: z.enum(['COMPLETELY_DEAF', 'HARD_OF_HEARING', 'UNSPECIFIED']),
      visualAlerts: z.boolean(),
      vibrationAlerts: z.boolean(),
      usesSignLanguage: z.boolean(),
      speechToText: z.boolean(),
      preferredLanguage: z.string().min(2).max(15),
    })
    .optional(),
  visionPreferences: z
    .object({
      level: z.enum(['COMPLETELY_BLIND', 'LOW_VISION', 'UNSPECIFIED']),
      voiceInstructions: z.boolean(),
      screenReader: z.boolean(),
      autoObstacleWarnings: z.boolean(),
      vibrationAlerts: z.boolean(),
      preferredLanguage: z.string().min(2).max(15),
    })
    .optional(),
  speechPreferences: z
    .object({
      hearsNormally: z.boolean().nullable(),
      seesNormally: z.boolean().nullable(),
      commMethod: z.enum(['TYPING', 'PICTURES', 'BOTH']),
      typedToSpeech: z.boolean(),
      quickCommButtons: z.boolean(),
      preferredLanguage: z.string().min(2).max(15),
    })
    .optional(),
  communicationPreferences: z
    .object({
      speechRate: z.number().min(0.5).max(2),
      voiceName: z.string().max(120),
      storeTranscripts: z.boolean(),
    })
    .optional(),
  alertSettings: z
    .object({
      visualAlerts: z.boolean(),
      vibrationAlerts: z.boolean(),
      audioAlerts: z.boolean(),
      flashBanner: z.boolean(),
    })
    .optional(),
  otherRequirementsNote: z.string().max(400).optional(),
  activeExperience: z
    .enum(['AUTO', 'DEAF', 'BLIND', 'NON_SPEAKING', 'COMBINED'])
    .optional(),
});

router.post('/register', async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const db = getDb();
    const existing = await db.findUserByEmail(data.email);
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists.');
    }
    const user = await db.createUser({
      email: data.email,
      password: data.password,
      fullName: data.fullName,
    });
    const token = signAuthToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });
    res.status(201).json({ user, token });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);
    const db = getDb();
    const stored = await db.findUserByEmail(data.email);
    if (!stored || !verifyPassword(data.password, stored.passwordHash)) {
      throw new HttpError(401, 'Invalid email or password.');
    }
    const { passwordHash: _ignored, ...user } = stored;
    const token = signAuthToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });
    res.json({ user, token });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = getDb();
    const user = await db.getUserById(req.auth!.userId);
    if (!user) {
      throw new HttpError(404, 'User account not found.');
    }
    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.put('/preferences', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const data = preferencesSchema.parse(req.body);
    const db = getDb();
    const { fullName, onboarded, ...prefs } = data;
    const updated = await db.updateUserPreferences(req.auth!.userId, prefs, {
      fullName,
      onboarded,
    });
    if (!updated) {
      throw new HttpError(404, 'User not found.');
    }
    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
