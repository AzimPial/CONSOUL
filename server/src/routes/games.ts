import { Router } from 'express';
import { db } from '../db';
import { hasCustomController } from '../games/registry';

export const gamesRouter = Router();

gamesRouter.get('/', (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const players = req.query.players ? Number(req.query.players) : undefined;
  const games = db
    .listGames({
      category,
      q,
      players: players && Number.isFinite(players) ? players : undefined,
    })
    .map((game) => ({ ...game, hasController: hasCustomController(game.id) }));
  res.json({ games });
});

gamesRouter.get('/categories', (_req, res) => {
  res.json({ categories: db.listCategories() });
});

gamesRouter.get('/:slug', (req, res) => {
  const game = db.getGameBySlug(req.params.slug);
  if (!game || !game.available) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Game not found.' });
  }
  return res.json({ game: { ...game, hasController: hasCustomController(game.id) } });
});
