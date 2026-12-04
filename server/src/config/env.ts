import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });

function normalizeOrigin(origin: string): string {
  const trimmed = origin.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

const rawOrigins = [process.env.CLIENT_ORIGIN, process.env.FRONTEND_URL]
  .filter((v): v is string => Boolean(v && v.trim()))
  .join(',');

const configuredOrigins = (rawOrigins || 'http://localhost:5173')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const clientOrigins = [...new Set(configuredOrigins)];
const nodeEnv = process.env.NODE_ENV ?? 'development';

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv,
  isProduction: nodeEnv === 'production',
  jwtSecret:
    process.env.JWT_SECRET ??
    (nodeEnv === 'production'
      ? ''
      : 'naviguide-dev-secret-change-in-production-min-32-chars'),
  clientOrigin: clientOrigins[0] ?? 'http://localhost:5173',
  clientOrigins,
  hasExplicitClientOrigin: Boolean(
    process.env.CLIENT_ORIGIN?.trim() || process.env.FRONTEND_URL?.trim()
  ),
  dbDriver: (process.env.DB_DRIVER ?? 'sqlite') as 'sqlite' | 'postgres',
  sqlitePath:
    process.env.SQLITE_PATH ?? path.resolve(process.cwd(), 'data', 'naviguide.db'),
  databaseUrl: process.env.DATABASE_URL ?? '',
  osrmBaseUrl: process.env.OSRM_BASE_URL ?? 'https://router.project-osrm.org',
  nominatimBaseUrl:
    process.env.NOMINATIM_BASE_URL ?? 'https://nominatim.openstreetmap.org',
  photonBaseUrl: process.env.PHOTON_BASE_URL ?? 'https://photon.komoot.io',
  overpassBaseUrl:
    process.env.OVERPASS_BASE_URL ?? 'https://overpass-api.de/api/interpreter',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash',
};

if (!env.jwtSecret || env.jwtSecret.length < 16) {
  throw new Error('JWT_SECRET must be configured with at least 16 characters.');
}

if (
  env.isProduction &&
  (env.jwtSecret.length < 32 ||
    env.jwtSecret.includes('change-this') ||
    env.jwtSecret.includes('naviguide-dev-secret'))
) {
  throw new Error(
    'Production JWT_SECRET must be a unique random string of at least 32 characters.'
  );
}

if (env.dbDriver === 'postgres' && !env.databaseUrl) {
  throw new Error('DATABASE_URL must be configured when DB_DRIVER=postgres.');
}
