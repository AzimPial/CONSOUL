import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config } from '../config';
import { db } from '../db';
import { createLogger } from '../logger';

const log = createLogger('games');

export const gameManifestSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
  title: z.string().min(2).max(60),
  tagline: z.string().max(140).default(''),
  description: z.string().max(4000).default(''),
  category: z.string().min(2).max(40),
  categoryName: z.string().max(40).optional(),
  players: z.object({
    min: z.number().int().min(1).max(16),
    max: z.number().int().min(1).max(16),
  }),
  orientation: z.enum(['landscape', 'portrait', 'any']).default('landscape'),
  controllerType: z.enum(['custom', 'dpad', 'steering', 'quiz', 'party']).default('custom'),
  cover: z.string().default(''),
  hero: z.string().default(''),
  accent: z.string().default('#08F78F'),
  featured: z.boolean().default(false),
});

export type GameManifest = z.infer<typeof gameManifestSchema> & {
  entryScreen: string;
  entryController: string;
};

export interface InstalledGame extends GameManifest {
  dir: string;
}

/**
 * Games are plain folders dropped into /games. On boot every folder with a
 * consoul.game.json is validated, upserted into the database and exposed by
 * the library API. No platform code changes are required to add a game.
 */
export function scanGames(): InstalledGame[] {
  if (!fs.existsSync(config.gamesDir)) {
    log.warn('games directory missing', config.gamesDir);
    return [];
  }

  const installed: InstalledGame[] = [];
  const entries = fs.readdirSync(config.gamesDir, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(config.gamesDir, entry.name);
    const manifestPath = path.join(dir, 'consoul.game.json');
    if (!fs.existsSync(manifestPath)) {
      log.warn(`skipping ${entry.name}: missing consoul.game.json`);
      continue;
    }

    try {
      const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const manifest = gameManifestSchema.parse(raw);
      if (manifest.id !== entry.name) {
        log.warn(`skipping ${entry.name}: manifest id "${manifest.id}" must match the folder name`);
        continue;
      }
      const screenFile = path.join(dir, 'screen.html');
      const controllerFile = path.join(dir, 'controller.html');
      if (!fs.existsSync(screenFile)) {
        log.warn(`skipping ${entry.name}: missing screen.html`);
        continue;
      }
      if (manifest.players.max < manifest.players.min) {
        log.warn(`skipping ${entry.name}: players.max < players.min`);
        continue;
      }

      db.upsertCategory(
        manifest.category,
        manifest.categoryName || titleCase(manifest.category),
        100,
      );

      db.upsertFilesystemGame({
        id: manifest.id,
        slug: manifest.id,
        title: manifest.title,
        tagline: manifest.tagline,
        description: manifest.description,
        categorySlug: manifest.category,
        minPlayers: manifest.players.min,
        maxPlayers: manifest.players.max,
        orientation: manifest.orientation,
        controllerType: manifest.controllerType,
        cover: manifest.cover || `/games/${manifest.id}/cover.svg`,
        hero: manifest.hero || manifest.cover || `/games/${manifest.id}/hero.svg`,
        accent: manifest.accent,
        featured: manifest.featured,
      });

      installed.push({
        ...manifest,
        entryScreen: `/games/${manifest.id}/screen.html`,
        entryController: fs.existsSync(controllerFile)
          ? `/games/${manifest.id}/controller.html`
          : '',
        dir,
      });
      log.info(`installed ${manifest.id} — ${manifest.title} (${manifest.players.min}-${manifest.players.max}p)`);
    } catch (error) {
      log.error(`failed to install ${entry.name}`, error);
    }
  }

  return installed;
}

function titleCase(value: string) {
  return value
    .split(/[-_ ]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function gameEntryPoints(gameId: string) {
  const dir = path.join(config.gamesDir, gameId);
  return {
    dir,
    screen: path.join(dir, 'screen.html'),
    controller: path.join(dir, 'controller.html'),
  };
}

/** True when the game folder ships its own phone UI. */
export function hasCustomController(gameId: string) {
  try {
    return fs.existsSync(gameEntryPoints(gameId).controller);
  } catch {
    return false;
  }
}
