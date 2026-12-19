import { Router } from 'express';
import { z } from 'zod';
import fs from 'node:fs';
import { db } from '../db';
import { config } from '../config';
import { createSession, getByCode, snapshot } from '../session/store';
import { normalizeCode } from '@shared/ids';
import { rateLimit } from '../rateLimit';

export const sessionsRouter = Router();

const createSchema = z.object({
  gameSlug: z.string().min(1).max(80),
});

sessionsRouter.post(
  '/',
  rateLimit({
    scope: 'session-create',
    windowMs: 60_000,
    max: 30,
    message: 'Too many consoles started from this device. Try again in a minute.',
  }),
  (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'BAD_REQUEST', message: 'gameSlug is required.' });
  }
  const game = db.getGameBySlug(parsed.data.gameSlug);
  if (!game || !game.available) {
    return res.status(404).json({ error: 'GAME_NOT_FOUND', message: 'Game not found or unavailable.' });
  }
  if (!fs.existsSync(`${config.gamesDir}/${game.id}/screen.html`)) {
    return res.status(409).json({
      error: 'GAME_FILES_MISSING',
      message: `Add /games/${game.id}/screen.html before starting this game.`,
    });
  }

  const live = createSession(game);
  const snap = snapshot(live);
  return res.status(201).json({
    session: snap.session,
    game: snap.game,
    screenToken: live.screenToken,
    joinUrl: `/controller/${snap.session.code}`,
  });
  },
);

sessionsRouter.get('/:code', (req, res) => {
  const code = normalizeCode(req.params.code);
  const live = getByCode(code);
  if (!live) {
    return res.status(404).json({ error: 'SESSION_NOT_FOUND', message: 'Session not found.' });
  }
  const snap = snapshot(live);
  return res.json({
    session: snap.session,
    game: snap.game,
    players: snap.players,
  });
});
