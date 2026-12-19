import { beforeAll, describe, expect, it } from 'vitest';
import {
  gameManifestSchema,
  hasCustomController,
  scanGames,
} from '../../server/src/games/registry';
import { db } from '../../server/src/db';

beforeAll(() => {
  scanGames();
});

describe('game registry', () => {
  it('installs the bundled Ludo game from its folder', () => {
    const installed = scanGames();
    const ludo = installed.find((g) => g.id === 'ludo');
    expect(ludo).toBeTruthy();
    expect(ludo?.title).toBeTruthy();
    expect(ludo?.players.min).toBeLessThanOrEqual(ludo?.players.max ?? 0);
    expect(ludo?.entryScreen).toMatch(/^\/games\/ludo\/screen\.html$/);
    expect(ludo?.entryController).toMatch(/^\/games\/ludo\/controller\.html$/);
  });

  it('exposes installed games through the database', () => {
    const games = db.listGames();
    expect(games.some((g) => g.slug === 'ludo')).toBe(true);
    const ludo = db.getGameBySlug('ludo');
    expect(ludo?.available).toBe(true);
    expect(ludo?.categoryName).toBeTruthy();
  });

  it('reports whether a game ships a custom controller', () => {
    expect(hasCustomController('ludo')).toBe(true);
    expect(hasCustomController('does-not-exist')).toBe(false);
  });

  it('rejects unsafe game ids and impossible player ranges', () => {
    expect(
      gameManifestSchema.safeParse({
        id: '../escape',
        title: 'Bad',
        category: 'party',
        players: { min: 1, max: 2 },
      }).success,
    ).toBe(false);
    expect(
      gameManifestSchema.safeParse({
        id: 'ok',
        title: 'Bad',
        category: 'party',
        players: { min: 0, max: 2 },
      }).success,
    ).toBe(false);
    expect(
      gameManifestSchema.safeParse({
        id: 'ok',
        title: 'Bad',
        category: 'party',
        players: { min: 1, max: 17 },
      }).success,
    ).toBe(false);
  });

  it('applies manifest defaults without extra platform code', () => {
    const manifest = gameManifestSchema.parse({
      id: 'example',
      title: 'Example Game',
      category: 'party',
      players: { min: 1, max: 4 },
    });
    expect(manifest.orientation).toBe('landscape');
    expect(manifest.controllerType).toBe('custom');
    expect(manifest.accent).toBe('#08F78F');
    expect(manifest.featured).toBe(false);
  });
});
