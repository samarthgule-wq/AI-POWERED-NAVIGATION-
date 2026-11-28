import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { FacilityCategory } from '../types/domain.js';
import { env } from '../config/env.js';

const router = Router();

const categoryEnum = z.enum([
  'WHEELCHAIR_ENTRANCE',
  'RAMP',
  'ELEVATOR',
  'ACCESSIBLE_RESTROOM',
  'HOSPITAL',
  'PHARMACY',
  'ACCESSIBLE_PARKING',
  'TRANSIT_STATION',
  'PEDESTRIAN_CROSSING',
]);

const createFacilitySchema = z.object({
  name: z.string().min(3).max(140),
  category: categoryEnum,
  address: z.string().min(3).max(200),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  details: z.string().min(5).max(600),
});

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().min(3).max(500),
});

router.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    const category = req.query.category
      ? categoryEnum.parse(String(req.query.category))
      : undefined;
    const lat = req.query.lat ? Number(req.query.lat) : undefined;
    const lng = req.query.lng ? Number(req.query.lng) : undefined;
    const radiusMeters = req.query.radius ? Number(req.query.radius) : undefined;

    const facilities = await db.listFacilities({
      category: category as FacilityCategory | undefined,
      lat: Number.isFinite(lat) ? lat : undefined,
      lng: Number.isFinite(lng) ? lng : undefined,
      radiusMeters: Number.isFinite(radiusMeters) ? radiusMeters : undefined,
    });
    res.json({ facilities });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const data = createFacilitySchema.parse(req.body);
    const db = getDb();
    const facility = await db.createFacility({
      ...data,
      submittedById: req.auth!.userId,
    });
    res.status(201).json({ facility });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reviews', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const data = reviewSchema.parse(req.body);
    const db = getDb();
    const user = await db.getUserById(req.auth!.userId);
    const updated = await db.addFacilityReview(String(req.params.id), {
      authorName: user?.fullName ?? 'Community Member',
      rating: data.rating,
      comment: data.comment,
    });
    if (!updated) {
      throw new HttpError(404, 'Facility not found.');
    }
    res.json({ facility: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/osm-nearby', async (req, res, next) => {
  try {
    const { lat, lng, radius = 1200 } = z
      .object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        radius: z.number().min(200).max(5000).optional(),
      })
      .parse(req.body);

    try {
      const query = `
        [out:json][timeout:6];
        (
          node(around:${Math.round(radius)},${lat},${lng})["wheelchair"="yes"];
          node(around:${Math.round(radius)},${lat},${lng})["amenity"~"hospital|pharmacy|toilets"];
          node(around:${Math.round(radius)},${lat},${lng})["highway"="elevator"];
        );
        out body 25;
      `;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(env.overpassBaseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!resp.ok) {
        res.json({ osmFacilities: [], available: false });
        return;
      }

      const json = (await resp.json()) as {
        elements?: Array<{
          id: number;
          lat: number;
          lon: number;
          tags?: Record<string, string>;
        }>;
      };

      const osmFacilities = (json.elements ?? []).map((el) => {
        const tags = el.tags ?? {};
        let category: FacilityCategory = 'WHEELCHAIR_ENTRANCE';
        if (tags.amenity === 'hospital') category = 'HOSPITAL';
        else if (tags.amenity === 'pharmacy') category = 'PHARMACY';
        else if (tags.amenity === 'toilets') category = 'ACCESSIBLE_RESTROOM';
        else if (tags.highway === 'elevator') category = 'ELEVATOR';
        else if (tags.ramp === 'yes') category = 'RAMP';

        return {
          id: `osm-${el.id}`,
          name: tags.name ?? `Accessible ${category.replace(/_/g, ' ').toLowerCase()}`,
          category,
          address: tags['addr:street'] ?? 'OpenStreetMap Feature',
          latitude: el.lat,
          longitude: el.lon,
          details: `OSM tags: wheelchair=${tags.wheelchair ?? 'unspecified'}, tactile_paving=${tags.tactile_paving ?? 'unknown'}`,
          verificationStatus: 'VERIFIED' as const,
          source: 'OSM' as const,
          reviews: [],
          submittedById: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      });

      res.json({ osmFacilities, available: true });
    } catch {
      res.json({ osmFacilities: [], available: false });
    }
  } catch (err) {
    next(err);
  }
});

export default router;
