import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
/** repo root: server/src → ../.. */
export const REPO_ROOT = path.resolve(here, '../..');

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

const env = process.env;

export const config = {
  isProd: env.NODE_ENV === 'production',
  port: Number(env.PORT || 4000),
  adminPassword: env.ADMIN_PASSWORD || 'consoul-admin',
  sessionSecret: env.SESSION_SECRET || 'consoul-dev-secret-change-me',
  dbPath: path.isAbsolute(env.DB_PATH || '')
    ? (env.DB_PATH as string)
    : path.join(REPO_ROOT, env.DB_PATH || 'server/data/consoul.db'),
  corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:4000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  gamesDir: path.join(REPO_ROOT, 'games'),
  sdkDir: path.join(REPO_ROOT, 'shared/game-sdk'),
  uploadsDir: path.join(REPO_ROOT, 'server/uploads'),
  clientDist: path.join(REPO_ROOT, 'client/dist'),
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
};

export const SESSION_TTL_MS = 60 * 60 * 1000;
export const LOBBY_IDLE_TTL_MS = 30 * 60 * 1000;
export const HOST_AWAY_TTL_MS = 10 * 60 * 1000;
export const PLAYER_RECONNECT_GRACE_MS = 20 * 1000;
export const MAX_INPUTS_PER_SECOND = 60;
