import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

const rawClientOrigin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';
const clientOrigins = rawClientOrigin
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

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
  dbDriver: (process.env.DB_DRIVER ?? 'sqlite') as 'sqlite' | 'postgres',
  sqlitePath:
    process.env.SQLITE_PATH ?? path.resolve(process.cwd(), 'data', 'naviguide.db'),
  databaseUrl: process.env.DATABASE_URL ?? '',
  osrmBaseUrl: process.env.OSRM_BASE_URL ?? 'https://router.project-osrm.org',
  nominatimBaseUrl:
    process.env.NOMINATIM_BASE_URL ?? 'https://nominatim.openstreetmap.org',
  overpassBaseUrl:
    process.env.OVERPASS_BASE_URL ?? 'https://overpass-api.de/api/interpreter',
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
