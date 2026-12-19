import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config';
import { createLogger } from './logger';
import type {
  AdminStats,
  Game,
  GameCategory,
  PlayerColor,
  SessionResult,
  SessionPlayer,
  SessionStatus,
} from '@shared/types';

const log = createLogger('db');

type Row = Record<string, any>;

export interface StoredSessionPlayer extends SessionPlayer {
  token: string;
}

export interface SessionHistoryRow {
  code: string;
  gameTitle: string;
  players: number;
  durationMs: number;
  endedAt: string;
}

export interface GamePatch {
  title?: string;
  tagline?: string;
  description?: string;
  categorySlug?: string;
  minPlayers?: number;
  maxPlayers?: number;
  orientation?: string;
  controllerType?: string;
  cover?: string;
  hero?: string;
  accent?: string;
  featured?: boolean;
  available?: boolean;
}

function mapGame(row: Row): Game {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    tagline: row.tagline ?? '',
    description: row.description ?? '',
    categorySlug: row.category_slug,
    categoryName: row.category_name ?? row.category_slug,
    minPlayers: row.min_players,
    maxPlayers: row.max_players,
    orientation: row.orientation,
    controllerType: row.controller_type,
    cover: row.cover ?? '',
    hero: row.hero ?? row.cover ?? '',
    accent: row.accent ?? '#08F78F',
    featured: Boolean(row.featured),
    available: Boolean(row.available),
    source: row.source,
    plays: row.plays ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

class Store {
  private db: DatabaseSync;

  constructor(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS categories (
        slug TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        sort INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        tagline TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        category_slug TEXT NOT NULL DEFAULT 'arcade',
        min_players INTEGER NOT NULL DEFAULT 1,
        max_players INTEGER NOT NULL DEFAULT 4,
        orientation TEXT NOT NULL DEFAULT 'landscape',
        controller_type TEXT NOT NULL DEFAULT 'custom',
        cover TEXT NOT NULL DEFAULT '',
        hero TEXT NOT NULL DEFAULT '',
        accent TEXT NOT NULL DEFAULT '#08F78F',
        featured INTEGER NOT NULL DEFAULT 0,
        available INTEGER NOT NULL DEFAULT 1,
        source TEXT NOT NULL DEFAULT 'filesystem',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        game_id TEXT NOT NULL,
        status TEXT NOT NULL,
        -- Display key only. It lets the TV reattach; it never grants room control.
        screen_token TEXT NOT NULL,
        min_players INTEGER NOT NULL,
        max_players INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        started_at TEXT,
        ended_at TEXT,
        close_reason TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_code ON sessions(code);

      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        name TEXT NOT NULL,
        seat INTEGER NOT NULL,
        color TEXT NOT NULL,
        token TEXT NOT NULL,
        connected INTEGER NOT NULL DEFAULT 1,
        ready INTEGER NOT NULL DEFAULT 0,
        is_host INTEGER NOT NULL DEFAULT 0,
        joined_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS session_history (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        code TEXT NOT NULL,
        game_id TEXT NOT NULL,
        player_count INTEGER NOT NULL,
        duration_ms INTEGER NOT NULL,
        result TEXT,
        ended_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS game_stats (
        game_id TEXT PRIMARY KEY,
        plays INTEGER NOT NULL DEFAULT 0,
        total_players INTEGER NOT NULL DEFAULT 0,
        total_play_ms INTEGER NOT NULL DEFAULT 0
      );
    `);

    // Older local databases called this column host_token. It was always the
    // display key, so rename it instead of dropping persisted session rows.
    const columns = this.db.prepare("PRAGMA table_info('sessions')").all() as Row[];
    const names = new Set(columns.map((column) => String(column.name)));
    if (names.has('host_token') && !names.has('screen_token')) {
      this.db.exec('ALTER TABLE sessions RENAME COLUMN host_token TO screen_token;');
      log.info('migrated sessions.host_token → sessions.screen_token');
    }

    const seedCategories: Array<[string, string, number]> = [
      ['party', 'Party', 10],
      ['board', 'Board', 20],
      ['arcade', 'Arcade', 30],
      ['racing', 'Racing', 40],
      ['puzzle', 'Puzzle', 50],
      ['strategy', 'Strategy', 60],
      ['action', 'Action', 70],
      ['sports', 'Sports', 80],
      ['quiz', 'Quiz', 90],
      ['casual', 'Casual', 100],
    ];
    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO categories (slug, name, sort) VALUES (?, ?, ?)',
    );
    for (const [slug, name, sort] of seedCategories) insert.run(slug, name, sort);
  }

  /* ── categories ─────────────────────────────────────────────── */

  listCategories(): GameCategory[] {
    return this.db
      .prepare('SELECT slug, name, sort FROM categories ORDER BY sort ASC, name ASC')
      .all() as unknown as GameCategory[];
  }

  upsertCategory(slug: string, name: string, sort = 100) {
    this.db
      .prepare(
        `INSERT INTO categories (slug, name, sort) VALUES (?, ?, ?)
         ON CONFLICT(slug) DO UPDATE SET name = excluded.name, sort = excluded.sort`,
      )
      .run(slug, name, sort);
  }

  deleteCategory(slug: string) {
    this.db.prepare('DELETE FROM categories WHERE slug = ?').run(slug);
  }

  countGamesInCategory(slug: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM games WHERE category_slug = ?')
      .get(slug) as Row;
    return Number(row?.n || 0);
  }

  /* ── games ──────────────────────────────────────────────────── */

  listGames(filters: {
    category?: string;
    q?: string;
    players?: number;
    includeUnavailable?: boolean;
  } = {}): Game[] {
    const where: string[] = [];
    const params: unknown[] = [];
    if (!filters.includeUnavailable) where.push('g.available = 1');
    if (filters.category && filters.category !== 'all') {
      where.push('g.category_slug = ?');
      params.push(filters.category);
    }
    if (filters.q) {
      where.push('(lower(g.title) LIKE ? OR lower(g.tagline) LIKE ? OR lower(g.description) LIKE ?)');
      const like = `%${filters.q.toLowerCase()}%`;
      params.push(like, like, like);
    }
    if (filters.players) {
      where.push('g.min_players <= ? AND g.max_players >= ?');
      params.push(filters.players, filters.players);
    }
    const sql = `
      SELECT g.*, c.name AS category_name, COALESCE(s.plays, 0) AS plays
      FROM games g
      LEFT JOIN categories c ON c.slug = g.category_slug
      LEFT JOIN game_stats s ON s.game_id = g.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY g.featured DESC, g.updated_at DESC, g.title ASC
    `;
    return (this.db.prepare(sql).all(...(params as any[])) as Row[]).map(mapGame);
  }

  getGameBySlug(slug: string): Game | null {
    const row = this.db
      .prepare(
        `SELECT g.*, c.name AS category_name, COALESCE(s.plays, 0) AS plays
         FROM games g
         LEFT JOIN categories c ON c.slug = g.category_slug
         LEFT JOIN game_stats s ON s.game_id = g.id
         WHERE g.slug = ? OR g.id = ?`,
      )
      .get(slug, slug) as Row | undefined;
    return row ? mapGame(row) : null;
  }

  upsertFilesystemGame(input: {
    id: string;
    slug: string;
    title: string;
    tagline: string;
    description: string;
    categorySlug: string;
    minPlayers: number;
    maxPlayers: number;
    orientation: string;
    controllerType: string;
    cover: string;
    hero: string;
    accent: string;
    featured: boolean;
  }) {
    const now = new Date().toISOString();
    const existing = this.db.prepare('SELECT id FROM games WHERE id = ?').get(input.id);
    if (existing) {
      this.db
        .prepare(
          `UPDATE games SET slug=?, title=?, tagline=?, description=?, category_slug=?,
             min_players=?, max_players=?, orientation=?, controller_type=?, cover=?, hero=?, accent=?,
             source='filesystem', updated_at=?
           WHERE id=?`,
        )
        .run(
          input.slug,
          input.title,
          input.tagline,
          input.description,
          input.categorySlug,
          input.minPlayers,
          input.maxPlayers,
          input.orientation,
          input.controllerType,
          input.cover,
          input.hero,
          input.accent,
          now,
          input.id,
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO games (id, slug, title, tagline, description, category_slug, min_players,
             max_players, orientation, controller_type, cover, hero, accent, featured, available,
             source, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'filesystem',?,?)`,
        )
        .run(
          input.id,
          input.slug,
          input.title,
          input.tagline,
          input.description,
          input.categorySlug,
          input.minPlayers,
          input.maxPlayers,
          input.orientation,
          input.controllerType,
          input.cover,
          input.hero,
          input.accent,
          input.featured ? 1 : 0,
          now,
          now,
        );
    }
  }

  createGame(input: {
    id: string;
    slug: string;
    title: string;
    tagline: string;
    description: string;
    categorySlug: string;
    minPlayers: number;
    maxPlayers: number;
    orientation: string;
    controllerType: string;
    cover: string;
    hero: string;
    accent: string;
    featured: boolean;
    available?: boolean;
  }): Game {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO games (id, slug, title, tagline, description, category_slug, min_players,
           max_players, orientation, controller_type, cover, hero, accent, featured, available,
           source, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'admin',?,?)`,
      )
      .run(
        input.id,
        input.slug,
        input.title,
        input.tagline,
        input.description,
        input.categorySlug,
        input.minPlayers,
        input.maxPlayers,
        input.orientation,
        input.controllerType,
        input.cover,
        input.hero,
        input.accent,
        input.featured ? 1 : 0,
        input.available === false ? 0 : 1,
        now,
        now,
      );
    return this.getGameBySlug(input.slug) as Game;
  }

  updateGame(id: string, patch: GamePatch): Game | null {
    const fields: string[] = [];
    const values: unknown[] = [];
    const map: Record<string, string> = {
      title: 'title',
      tagline: 'tagline',
      description: 'description',
      categorySlug: 'category_slug',
      minPlayers: 'min_players',
      maxPlayers: 'max_players',
      orientation: 'orientation',
      controllerType: 'controller_type',
      cover: 'cover',
      hero: 'hero',
      accent: 'accent',
    };
    for (const [key, column] of Object.entries(map)) {
      const value = (patch as Row)[key];
      if (value !== undefined) {
        fields.push(`${column} = ?`);
        values.push(value);
      }
    }
    if (patch.featured !== undefined) {
      fields.push('featured = ?');
      values.push(patch.featured ? 1 : 0);
    }
    if (patch.available !== undefined) {
      fields.push('available = ?');
      values.push(patch.available ? 1 : 0);
    }
    if (!fields.length) return this.getGameBySlug(id);
    fields.push('updated_at = ?');
    values.push(new Date().toISOString());
    this.db.prepare(`UPDATE games SET ${fields.join(', ')} WHERE id = ? OR slug = ?`).run(
      ...(values as any[]),
      id,
      id,
    );
    return this.getGameBySlug(id);
  }

  deleteGame(id: string) {
    this.db.prepare('DELETE FROM game_stats WHERE game_id = ?').run(id);
    this.db.prepare('DELETE FROM games WHERE id = ? OR slug = ?').run(id, id);
  }

  /* ── live session persistence (admin visibility) ────────────── */

  persistSession(session: {
    id: string;
    code: string;
    gameId: string;
    status: string;
    minPlayers: number;
    maxPlayers: number;
    createdAt: string;
  }, screenToken: string) {
    this.db
      .prepare(
        `INSERT INTO sessions (id, code, game_id, status, screen_token, min_players, max_players, created_at)
         VALUES (?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status`,
      )
      .run(
        session.id,
        session.code,
        session.gameId,
        session.status,
        screenToken,
        session.minPlayers,
        session.maxPlayers,
        session.createdAt,
      );
  }

  setSessionStatus(
    id: string,
    status: string,
    extra: { startedAt?: string | null; endedAt?: string | null; reason?: string | null } = {},
  ) {
    this.db
      .prepare(
        `UPDATE sessions SET status = ?,
           started_at = COALESCE(?, started_at),
           ended_at = COALESCE(?, ended_at),
           close_reason = COALESCE(?, close_reason)
         WHERE id = ?`,
      )
      .run(status, extra.startedAt ?? null, extra.endedAt ?? null, extra.reason ?? null, id);
  }

  upsertPlayerRow(
    sessionId: string,
    player: {
      id: string;
      name: string;
      seat: number;
      color: unknown;
      token: string;
      connected: boolean;
      ready: boolean;
      isHost: boolean;
      joinedAt: string;
    },
  ) {
    this.db
      .prepare(
        `INSERT INTO players (id, session_id, name, seat, color, token, connected, ready, is_host, joined_at, last_seen_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, seat=excluded.seat,
           color=excluded.color, connected=excluded.connected, ready=excluded.ready,
           is_host=excluded.is_host, last_seen_at=excluded.last_seen_at`,
      )
      .run(
        player.id,
        sessionId,
        player.name,
        player.seat,
        JSON.stringify(player.color),
        player.token,
        player.connected ? 1 : 0,
        player.ready ? 1 : 0,
        player.isHost ? 1 : 0,
        player.joinedAt,
        new Date().toISOString(),
      );
  }

  setPlayerConnected(playerId: string, connected: boolean) {
    this.db
      .prepare('UPDATE players SET connected = ?, last_seen_at = ? WHERE id = ?')
      .run(connected ? 1 : 0, new Date().toISOString(), playerId);
  }

  removePlayerRow(playerId: string) {
    this.db.prepare('DELETE FROM players WHERE id = ?').run(playerId);
  }

  removeSessionRows(sessionId: string) {
    this.db.prepare('DELETE FROM players WHERE session_id = ?').run(sessionId);
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
  }

  /* ── history & stats ────────────────────────────────────────── */

  destroySessionRow(sessionId: string) {
    this.db.prepare('DELETE FROM players WHERE session_id = ?').run(sessionId);
  }

  recordSession(input: {
    id: string;
    sessionId: string;
    code: string;
    gameId: string;
    playerCount: number;
    durationMs: number;
    result?: SessionResult | null;
  }) {
    this.db
      .prepare(
        `INSERT INTO session_history (id, session_id, code, game_id, player_count, duration_ms, result, ended_at)
         VALUES (?,?,?,?,?,?,?,?)`,
      )
      .run(
        input.id,
        input.sessionId,
        input.code,
        input.gameId,
        input.playerCount,
        input.durationMs,
        input.result ? JSON.stringify(input.result) : null,
        new Date().toISOString(),
      );
    this.db
      .prepare(
        `INSERT INTO game_stats (game_id, plays, total_players, total_play_ms)
         VALUES (?, 1, ?, ?)
         ON CONFLICT(game_id) DO UPDATE SET
           plays = plays + 1,
           total_players = total_players + excluded.total_players,
           total_play_ms = total_play_ms + excluded.total_play_ms`,
      )
      .run(input.gameId, input.playerCount, input.durationMs);
  }

  adminStats(live: { activeSessions: number; connectedPlayers: number; gamesAvailable: number }): AdminStats {
    const totalSessions = (this.db.prepare('SELECT COUNT(*) AS n FROM session_history').get() as Row).n as number;
    const totals = this.db
      .prepare('SELECT COUNT(*) AS plays, COALESCE(AVG(NULLIF(duration_ms,0)),0) AS avg FROM session_history')
      .get() as Row;
    const topGames = this.db
      .prepare(
        `SELECT g.id AS gameId, g.title AS title, COALESCE(s.plays,0) AS plays
         FROM games g LEFT JOIN game_stats s ON s.game_id = g.id
         ORDER BY COALESCE(s.plays,0) DESC, g.title ASC LIMIT 5`,
      )
      .all() as Row[];
    const recentSessions = this.db
      .prepare(
        `SELECT h.code AS code, COALESCE(g.title, h.game_id) AS gameTitle, h.player_count AS players,
                h.duration_ms AS durationMs, h.ended_at AS endedAt
         FROM session_history h LEFT JOIN games g ON g.id = h.game_id
         ORDER BY h.ended_at DESC LIMIT 10`,
      )
      .all() as unknown as SessionHistoryRow[];
    return {
      ...live,
      totalSessions,
      totalPlays: totals.plays as number,
      averageSessionMs: Math.round(totals.avg as number),
      topGames: topGames as AdminStats['topGames'],
      recentSessions,
    };
  }

  /* ── session snapshots for admin ────────────────────────────── */

  allSessionRows(): Array<{
    id: string;
    code: string;
    gameId: string;
    status: SessionStatus;
    createdAt: string;
    startedAt: string | null;
  }> {
    return this.db
      .prepare('SELECT id, code, game_id AS gameId, status, created_at AS createdAt, started_at AS startedAt FROM sessions ORDER BY created_at DESC LIMIT 100')
      .all() as any;
  }

  playerRowsFor(sessionId: string): StoredSessionPlayer[] {
    return this.db
      .prepare('SELECT * FROM players WHERE session_id = ? ORDER BY seat ASC')
      .all(sessionId)
      .map((row: Row) => ({
        id: row.id,
        name: row.name,
        seat: row.seat,
        color: JSON.parse(row.color) as PlayerColor,
        connected: Boolean(row.connected),
        ready: Boolean(row.ready),
        isHost: Boolean(row.is_host),
        joinedAt: row.joined_at,
        token: row.token,
      })) as StoredSessionPlayer[];
  }
}

export const db = new Store(config.dbPath);
