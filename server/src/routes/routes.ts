import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { AuthenticatedRequest, optionalAuth } from '../middleware/auth.js';
import { planAccessibleRoutes } from '../services/routePlanner.js';
import { env } from '../config/env.js';
import { distancePointToPolylineMeters } from '../utils/geo.js';

const router = Router();

const planSchema = z.object({
  origin: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    label: z.string().min(1).max(200),
  }),
  destination: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    label: z.string().min(1).max(200),
  }),
  mode: z
    .enum([
      'DEAF',
      'BLIND',
      'NON_SPEAKING',
      'OTHER',
      'VISUALLY_IMPAIRED',
      'WHEELCHAIR',
      'MOBILITY_ASSISTANCE',
      'STANDARD',
    ])
    .default('WHEELCHAIR'),
  preferences: z
    .object({
      avoidStairs: z.boolean().optional(),
      avoidSteepSlopes: z.boolean().optional(),
      preferRampsElevators: z.boolean().optional(),
    })
    .optional(),
});

const rerouteSchema = planSchema.extend({
  blockedPoint: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    reason: z.string().min(3).max(300),
    category: z
      .enum([
        'BLOCKED_PATHWAY',
        'BROKEN_RAMP',
        'MISSING_FACILITY',
        'CONSTRUCTION_BARRIER',
        'DAMAGED_FOOTPATH',
        'UNSAFE_CROSSING',
        'NON_FUNCTIONAL_ELEVATOR',
      ])
      .default('BLOCKED_PATHWAY'),
  }),
  currentRouteCoordinates: z.array(z.tuple([z.number(), z.number()])).optional(),
});

router.post('/plan', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const data = planSchema.parse(req.body);
    const db = getDb();
    const [reports, facilities] = await Promise.all([
      db.listReports(),
      db.listFacilities(),
    ]);

    const routes = await planAccessibleRoutes({
      origin: data.origin,
      destination: data.destination,
      mode: data.mode,
      preferences: data.preferences,
      reports,
      facilities,
    });

    if (routes[0]) {
      await db.saveRouteRecord({
        userId: req.auth?.userId ?? null,
        originLabel: data.origin.label,
        originLat: data.origin.lat,
        originLng: data.origin.lng,
        destinationLabel: data.destination.label,
        destinationLat: data.destination.lat,
        destinationLng: data.destination.lng,
        mode: data.mode,
        routeProfile: routes[0].profile,
        distanceMeters: routes[0].distanceMeters,
        durationSeconds: routes[0].durationSeconds,
        accessibilityScore: routes[0].accessibilityScore,
        geometryJson: JSON.stringify(routes[0].coordinates),
        stepsJson: JSON.stringify(routes[0].steps),
        explanation: routes[0].explanation,
        dataSource: routes[0].dataSource,
      });
    }

    res.json({ routes });
  } catch (err) {
    next(err);
  }
});

router.post('/reroute', optionalAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const data = rerouteSchema.parse(req.body);
    const db = getDb();

    const affectedDistance = data.currentRouteCoordinates
      ? distancePointToPolylineMeters(
          data.blockedPoint.lat,
          data.blockedPoint.lng,
          data.currentRouteCoordinates
        )
      : 0;

    // Persist the newly reported obstacle so future route scoring accounts for it
    const createdReport = await db.createReport({
      userId: req.auth?.userId ?? null,
      category: data.blockedPoint.category,
      description: data.blockedPoint.reason,
      latitude: data.blockedPoint.lat,
      longitude: data.blockedPoint.lng,
      address: 'Reported during live navigation',
    });

    const [reports, facilities] = await Promise.all([
      db.listReports(),
      db.listFacilities(),
    ]);

    const alternatives = await planAccessibleRoutes({
      origin: data.origin,
      destination: data.destination,
      mode: data.mode,
      preferences: data.preferences,
      reports,
      facilities,
      avoidWaypoint: { lat: data.blockedPoint.lat, lng: data.blockedPoint.lng },
    });

    const recommendedRoute = alternatives[0];
    const voiceWarning =
      'Your current route contains a reported blocked pathway. An alternative accessible route is available.';
    const rerouteReason = `Segment within ${Math.round(affectedDistance)}m of reported ${data.blockedPoint.category.toLowerCase().replace(/_/g, ' ')} ("${data.blockedPoint.reason}") was avoided. Accessibility score recalculated to ${recommendedRoute.accessibilityScore}/100.`;

    res.json({
      affectedSegmentDetected: affectedDistance <= 120 || !data.currentRouteCoordinates,
      report: createdReport,
      recommendedRoute,
      alternatives,
      voiceWarning,
      rerouteReason,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/geocode', async (req, res, next) => {
  try {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) {
      res.json({ results: [], source: 'NONE' });
      return;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const url = `${env.nominatimBaseUrl}/search?format=json&limit=6&q=${encodeURIComponent(q)}`;
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'NaviGuideAI/1.0 (Accessibility Navigation App)' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const items = (await resp.json()) as Array<{
          display_name: string;
          lat: string;
          lon: string;
          type?: string;
        }>;
        res.json({
          results: items.map((item) => ({
            label: item.display_name,
            lat: Number(item.lat),
            lng: Number(item.lon),
            type: item.type ?? 'place',
          })),
          source: 'NOMINATIM_OSM',
        });
        return;
      }
    } catch {
      // Fallback: match against known facilities in DB
    }

    const db = getDb();
    const facilities = await db.listFacilities();
    const lower = q.toLowerCase();
    const localMatches = facilities
      .filter(
        (f) =>
          f.name.toLowerCase().includes(lower) ||
          f.address.toLowerCase().includes(lower) ||
          f.category.toLowerCase().includes(lower)
      )
      .slice(0, 6)
      .map((f) => ({
        label: `${f.name} — ${f.address}`,
        lat: f.latitude,
        lng: f.longitude,
        type: f.category,
      }));

    res.json({
      results: localMatches,
      source: 'LOCAL_FALLBACK',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
