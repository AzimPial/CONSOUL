/**
 * Shared domain types. Imported by both the client and the server so the
 * realtime contract can never drift between the two.
 */

export type GameOrientation = 'landscape' | 'portrait' | 'any';

export type ControllerType =
  | 'custom'
  | 'dpad'
  | 'steering'
  | 'quiz'
  | 'party';

export interface GameCategory {
  slug: string;
  name: string;
  sort: number;
}

export interface Game {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  categorySlug: string;
  categoryName: string;
  minPlayers: number;
  maxPlayers: number;
  orientation: GameOrientation;
  controllerType: ControllerType;
  cover: string;
  hero: string;
  accent: string;
  featured: boolean;
  available: boolean;
  source: 'filesystem' | 'admin';
  plays: number;
  /** True when the game ships a custom controller.html. */
  hasController?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type SessionStatus = 'lobby' | 'loading' | 'playing' | 'finished' | 'closed';

export interface PlayerColor {
  key: 'red' | 'green' | 'blue' | 'yellow' | 'pink' | 'cyan';
  name: string;
  hex: string;
}

export interface SessionPlayer {
  id: string;
  name: string;
  seat: number;
  color: PlayerColor;
  connected: boolean;
  ready: boolean;
  isHost: boolean;
  joinedAt: string;
}

export interface Session {
  id: string;
  code: string;
  gameId: string;
  status: SessionStatus;
  minPlayers: number;
  maxPlayers: number;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  closeReason: string | null;
  result?: SessionResult | null;
}

/** Public view of a session — never contains host/player tokens. */
export interface SessionSnapshot {
  session: Session;
  game: Game | null;
  players: SessionPlayer[];
}

export interface SessionResult {
  winnerPlayerId?: string | null;
  winnerName?: string | null;
  scores?: Array<{ playerId: string; name: string; score: number }>;
  summary?: string;
}

/** Generic controller input envelope. Games interpret `input`. */
export interface ControllerInput {
  type: 'button' | 'axis' | 'action';
  button?: string;
  value?: number;
  payload?: Record<string, unknown>;
}

export interface LiveSessionStats {
  activeSessions: number;
  connectedPlayers: number;
  gamesAvailable: number;
}

export interface AdminStats extends LiveSessionStats {
  totalSessions: number;
  totalPlays: number;
  averageSessionMs: number;
  topGames: Array<{ gameId: string; title: string; plays: number }>;
  recentSessions: Array<{
    code: string;
    gameTitle: string;
    players: number;
    durationMs: number;
    endedAt: string;
  }>;
}
