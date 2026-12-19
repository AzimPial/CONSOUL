import { Router } from 'express';
import { createAdminSession, clearAdminSession, adminCookieName, requireAdmin, verifyAdminSession } from '../auth';
import { config, REPO_ROOT } from '../config';
import { db } from '../db';
import { type GamePatch } from '../db';
import { allSessions } from '../session/store';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import multer from 'multer';
import { z } from 'zod';
import { rateLimit } from '../rateLimit';

export const adminRouter = Router();

const UPLOAD_EXTENSIONS: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(config.uploadsDir, { recursive: true });
      cb(null, config.uploadsDir);
    },
    // Never trust the client filename or extension. Derive both from the
    // accepted MIME type so an "image" upload cannot become an HTML file.
    filename: (_req, file, cb) => {
      const extension = UPLOAD_EXTENSIONS[file.mimetype] || '.bin';
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${extension}`);
    },
  }),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (UPLOAD_EXTENSIONS[file.mimetype]) {
      cb(null, true);
      return;
    }
    const error = new Error('Upload a PNG, JPEG, WebP or GIF image.') as Error & {
      status?: number;
    };
    error.status = 400;
    cb(error);
  },
});

const gameSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
  title: z.string().min(2).max(60),
  tagline: z.string().max(140).default(''),
  description: z.string().max(4000).default(''),
  categorySlug: z.string().min(2).max(40),
  minPlayers: z.number().int().min(1).max(16),
  maxPlayers: z.number().int().min(1).max(16),
  orientation: z.enum(['landscape', 'portrait', 'any']).default('landscape'),
  controllerType: z.enum(['custom', 'dpad', 'steering', 'quiz', 'party']).default('custom'),
  cover: z.string().default(''),
  hero: z.string().default(''),
  accent: z.string().default('#08F78F'),
  featured: z.boolean().default(false),
  available: z.boolean().optional(),
});

adminRouter.post(
  '/login',
  rateLimit({
    scope: 'admin-login',
    windowMs: 10 * 60_000,
    max: 10,
    message: 'Too many admin login attempts. Wait 10 minutes.',
  }),
  (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const a = Buffer.from(password);
  const b = Buffer.from(config.adminPassword);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'INVALID_PASSWORD', message: 'Incorrect password.' });
  }
  const { value, maxAge } = createAdminSession();
  res.cookie(adminCookieName(), value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge,
    path: '/',
  });
  return res.json({ ok: true });
  },
);

adminRouter.post('/logout', (req, res) => {
  clearAdminSession(req.cookies?.[adminCookieName()]);
  res.clearCookie(adminCookieName(), { path: '/' });
  res.json({ ok: true });
});

adminRouter.get('/session', (req, res) => {
  const value = req.cookies?.[adminCookieName()];
  res.json({ authenticated: verifyAdminSession(value) });
});

adminRouter.use(requireAdmin);

adminRouter.get('/stats', (_req, res) => {
  const live = allSessions();
  res.json({
    stats: db.adminStats({
      activeSessions: live.filter((s) => s.session.status !== 'closed').length,
      connectedPlayers: live.reduce(
        (sum, s) => sum + [...s.players.values()].filter((p) => p.connected).length,
        0,
      ),
      gamesAvailable: db.listGames().length,
    }),
    liveSessions: live.map((s) => ({
      id: s.session.id,
      code: s.session.code,
      gameId: s.session.gameId,
      status: s.session.status,
      players: [...s.players.values()].map((p) => ({
        name: p.name,
        seat: p.seat,
        connected: p.connected,
      })),
    })),
  });
});

adminRouter.get('/games', (_req, res) => {
  res.json({ games: db.listGames({ includeUnavailable: true }) });
});

adminRouter.post('/games', (req, res) => {
  const parsed = gameSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'BAD_REQUEST', message: parsed.error.message });
  }
  const data = parsed.data;
  if (data.minPlayers > data.maxPlayers) {
    return res.status(400).json({ error: 'BAD_REQUEST', message: 'minPlayers > maxPlayers.' });
  }
  try {
    const game = db.createGame(data);
    return res.status(201).json({ game });
  } catch (error: any) {
    if (String(error?.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'DUPLICATE', message: 'That id or slug already exists.' });
    }
    throw error;
  }
});

adminRouter.patch('/games/:id', (req, res) => {
  const parsed = gameSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'BAD_REQUEST', message: parsed.error.message });
  }
  const existing = db.getGameBySlug(req.params.id);
  if (!existing) return res.status(404).json({ error: 'NOT_FOUND', message: 'Game not found.' });
  const nextMin = parsed.data.minPlayers ?? existing.minPlayers;
  const nextMax = parsed.data.maxPlayers ?? existing.maxPlayers;
  if (nextMin > nextMax) {
    return res.status(400).json({ error: 'BAD_REQUEST', message: 'minPlayers > maxPlayers.' });
  }
  const game = db.updateGame(req.params.id, parsed.data as GamePatch);
  if (!game) return res.status(404).json({ error: 'NOT_FOUND', message: 'Game not found.' });
  return res.json({ game });
});

adminRouter.delete('/games/:id', (req, res) => {
  db.deleteGame(req.params.id);
  res.json({ ok: true });
});

adminRouter.post('/uploads', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'NO_FILE', message: 'No file uploaded.' });
  return res.status(201).json({
    url: `/uploads/${path.basename(req.file.path)}`,
  });
});

adminRouter.get('/categories', (_req, res) => {
  res.json({ categories: db.listCategories() });
});

adminRouter.post('/categories', (req, res) => {
  const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/).safeParse(req.body?.slug);
  const name = z.string().min(1).max(40).safeParse(req.body?.name);
  if (!slug.success || !name.success) {
    return res.status(400).json({ error: 'BAD_REQUEST', message: 'Invalid slug or name.' });
  }
  db.upsertCategory(slug.data, name.data, Number(req.body?.sort) || 100);
  return res.status(201).json({ category: { slug: slug.data, name: name.data } });
});

adminRouter.delete('/categories/:slug', (req, res) => {
  const inUse = db.countGamesInCategory(req.params.slug);
  if (inUse > 0) {
    return res.status(409).json({
      error: 'CATEGORY_IN_USE',
      message: `Move the ${inUse} game(s) in this category first.`,
    });
  }
  db.deleteCategory(req.params.slug);
  return res.json({ ok: true });
});
