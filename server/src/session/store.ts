import crypto from 'node:crypto';
import { db } from '../db';
import { hasCustomController } from '../games/registry';
import { colorForSeat } from '@shared/ids';
import type {
  ControllerInput,
  Game,
  PlayerColor,
  Session,
  SessionPlayer,
  SessionResult,
  SessionSnapshot,
  SessionStatus,
} from '@shared/types';
import { MAX_INPUTS_PER_SECOND, PLAYER_RECONNECT_GRACE_MS } from '../config';

export class SessionError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface LivePlayer extends SessionPlayer {
  token: string;
  socketId: string | null;
  disconnectTimer: NodeJS.Timeout | null;
  inputWindow: { count: number; resetAt: number };
}

export interface LiveSession {
  session: Session;
  game: Game;
  /** Lets this screen reattach after a reload. It grants no control. */
  screenToken: string;
  players: Map<string, LivePlayer>;
  /** The first player to join owns the room and drives the screen. */
  hostPlayerId: string | null;
  screenSocketId: string | null;
  controlState: { shared?: unknown; perPlayer?: Record<string, unknown> } | null;
  result: SessionResult | null;
  recorded: boolean;
  lastActivity: number;
  hostAwayAt: number | null;
}

const sessions = new Map<string, LiveSession>();

export function uid(prefix = '') {
  return prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}

export function makeToken() {
  return crypto.randomBytes(24).toString('base64url');
}

function generateCode(): string {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const code = String(crypto.randomInt(100000, 1000000));
    if (![...sessions.values()].some((s) => s.session.code === code && s.session.status !== 'closed')) {
      return code;
    }
  }
  throw new SessionError('CODE_EXHAUSTED', 'Could not allocate a session code, try again.');
}

export function createSession(game: Game, screenToken = makeToken()): LiveSession {
  const now = new Date().toISOString();
  const session: Session = {
    id: uid('ses_'),
    code: generateCode(),
    gameId: game.id,
    status: 'lobby',
    minPlayers: game.minPlayers,
    maxPlayers: game.maxPlayers,
    createdAt: now,
    startedAt: null,
    endedAt: null,
    closeReason: null,
    result: null,
  };

  const live: LiveSession = {
    session,
    game,
    screenToken,
    players: new Map(),
    hostPlayerId: null,
    screenSocketId: null,
    controlState: null,
    result: null,
    recorded: false,
    lastActivity: Date.now(),
    hostAwayAt: null,
  };
  sessions.set(session.id, live);
  db.persistSession(session, screenToken);
  return live;
}

export function getByCode(code: string): LiveSession | null {
  for (const live of sessions.values()) {
    if (live.session.code === code) return live;
  }
  return null;
}

export function getById(id: string): LiveSession | null {
  return sessions.get(id) ?? null;
}

export function allSessions(): LiveSession[] {
  return [...sessions.values()];
}

export function snapshot(live: LiveSession): SessionSnapshot {
  return {
    session: { ...live.session },
    game: live.game
      ? { ...live.game, hasController: hasCustomController(live.game.id) }
      : null,
    players: [...live.players.values()]
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        color: p.color,
        connected: p.connected,
        ready: p.ready,
        isHost: p.isHost,
        joinedAt: p.joinedAt,
      })),
  };
}

export function publicPlayer(player: LivePlayer): SessionPlayer {
  return {
    id: player.id,
    name: player.name,
    seat: player.seat,
    color: player.color,
    connected: player.connected,
    ready: player.ready,
    isHost: player.isHost,
    joinedAt: player.joinedAt,
  };
}

function uniqueName(live: LiveSession, wanted: string): string {
  const taken = new Set([...live.players.values()].map((p) => p.name.toLowerCase()));
  if (!taken.has(wanted.toLowerCase())) return wanted;
  for (let i = 2; i < 20; i += 1) {
    const candidate = `${wanted} ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${wanted} ${Math.floor(Math.random() * 900 + 100)}`;
}

export function joinPlayer(
  live: LiveSession,
  name: string,
  reconnectToken?: string,
): { player: LivePlayer; rejoin: boolean } {
  if (reconnectToken) {
    for (const player of live.players.values()) {
      if (player.token === reconnectToken) {
        if (player.disconnectTimer) {
          clearTimeout(player.disconnectTimer);
          player.disconnectTimer = null;
        }
        player.connected = true;
        live.lastActivity = Date.now();
        // If every connected player had dropped, the room may have lost its
        // host. The first player back takes ownership rather than waiting for
        // a player who is no longer in the room.
        if (live.hostPlayerId === null) {
          player.isHost = true;
          live.hostPlayerId = player.id;
          live.hostAwayAt = null;
        }
        if (player.isHost) live.hostAwayAt = null;
        db.setPlayerConnected(player.id, true);
        db.upsertPlayerRow(live.session.id, player);
        return { player, rejoin: true };
      }
    }
  }

  if (live.session.status === 'closed') {
    throw new SessionError('SESSION_CLOSED', 'This session has ended.');
  }
  if (live.session.status !== 'lobby') {
    throw new SessionError('GAME_IN_PROGRESS', 'This game has already started.');
  }
  if (live.players.size >= live.session.maxPlayers) {
    throw new SessionError('SESSION_FULL', 'This session is full.');
  }

  const usedSeats = new Set([...live.players.values()].map((p) => p.seat));
  let seat = 0;
  while (usedSeats.has(seat)) seat += 1;

  const displayName = uniqueName(live, name.trim());
  const color: PlayerColor = colorForSeat(seat);
  // The first person in the room is the host. The screen never owns the room.
  const isHost = live.hostPlayerId === null;
  const player: LivePlayer = {
    id: uid('ply_'),
    name: displayName,
    seat,
    color,
    connected: true,
    ready: false,
    isHost,
    joinedAt: new Date().toISOString(),
    token: makeToken(),
    socketId: null,
    disconnectTimer: null,
    inputWindow: { count: 0, resetAt: 0 },
  };

  live.players.set(player.id, player);
  if (isHost) {
    live.hostPlayerId = player.id;
    live.hostAwayAt = null;
  }
  live.lastActivity = Date.now();
  db.upsertPlayerRow(live.session.id, player);
  return { player, rejoin: false };
}

/** Returns true only for the player that currently owns the room. */
export function isHostPlayer(live: LiveSession, playerId: string | null | undefined): boolean {
  return Boolean(playerId && live.hostPlayerId === playerId);
}

/**
 * Hands the room to the longest-present connected player when the host
 * drops out. Called after the reconnect grace expires.
 */
export function promoteHost(live: LiveSession, excludeId?: string): LivePlayer | null {
  if (live.hostPlayerId && live.hostPlayerId !== excludeId) {
    const current = live.players.get(live.hostPlayerId);
    if (current?.connected && current.isHost) return current;
  }
  const next = [...live.players.values()]
    .filter((p) => p.id !== excludeId && p.connected)
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt) || a.seat - b.seat)[0];
  if (!next) {
    live.hostPlayerId = null;
    return null;
  }
  for (const p of live.players.values()) {
    const shouldHost = p.id === next.id;
    if (p.isHost !== shouldHost) {
      p.isHost = shouldHost;
      db.upsertPlayerRow(live.session.id, p);
    }
  }
  live.hostPlayerId = next.id;
  live.hostAwayAt = null;
  live.lastActivity = Date.now();
  return next;
}

export function setPlayerSocket(player: LivePlayer, socketId: string | null) {
  player.socketId = socketId;
}

export function markPlayerDisconnected(live: LiveSession, player: LivePlayer, onExpire: (playerId: string) => void) {
  player.connected = false;
  player.socketId = null;
  if (player.isHost && !live.hostAwayAt) live.hostAwayAt = Date.now();
  db.setPlayerConnected(player.id, false);
  if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
  player.disconnectTimer = setTimeout(() => {
    if (!player.connected && live.players.has(player.id)) {
      onExpire(player.id);
    }
  }, PLAYER_RECONNECT_GRACE_MS);
}

export function removePlayer(live: LiveSession, playerId: string) {
  const player = live.players.get(playerId);
  if (!player) return;
  if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
  const wasHost = player.isHost;
  live.players.delete(playerId);
  db.removePlayerRow(playerId);
  if (wasHost) {
    live.hostPlayerId = null;
    promoteHost(live, playerId);
  }
}

export function setReady(live: LiveSession, player: LivePlayer, ready: boolean) {
  player.ready = ready;
  db.upsertPlayerRow(live.session.id, player);
}

export function startSession(live: LiveSession) {
  if (live.session.status !== 'lobby') {
    throw new SessionError('INVALID_STATE', 'Game already started.');
  }
  const connected = [...live.players.values()].filter((player) => player.connected).length;
  if (connected < live.session.minPlayers) {
    throw new SessionError(
      'NOT_ENOUGH_PLAYERS',
      `This game needs at least ${live.session.minPlayers} connected players.`,
    );
  }
  const now = new Date().toISOString();
  live.session.status = 'playing';
  live.session.startedAt = now;
  live.lastActivity = Date.now();
  db.setSessionStatus(live.session.id, 'playing', { startedAt: now });
}

export function finishSession(live: LiveSession, result?: SessionResult | null) {
  if (live.session.status === 'closed') return;
  const now = new Date().toISOString();
  live.session.status = 'finished';
  live.session.endedAt = now;
  live.result = result ?? null;
  live.session.result = live.result;
  live.lastActivity = Date.now();
  db.setSessionStatus(live.session.id, 'finished', { endedAt: now });
  record(live);
}

export function closeSession(live: LiveSession, reason: string) {
  if (live.session.status === 'closed') return;
  const now = new Date().toISOString();
  live.session.status = 'closed';
  live.session.endedAt = now;
  live.session.closeReason = reason;
  live.lastActivity = Date.now();
  db.setSessionStatus(live.session.id, 'closed', { endedAt: now, reason });
  record(live);
  db.removeSessionRows(live.session.id);
  sessions.delete(live.session.id);
}

export function resetToLobby(live: LiveSession) {
  live.session.status = 'lobby';
  live.session.startedAt = null;
  live.session.endedAt = null;
  live.result = null;
  live.session.result = null;
  live.session.closeReason = null;
  live.recorded = false;
  live.controlState = null;
  for (const player of live.players.values()) {
    player.ready = false;
    db.upsertPlayerRow(live.session.id, player);
  }
  db.setSessionStatus(live.session.id, 'lobby');
}

function record(live: LiveSession) {
  if (live.recorded) return;
  if (!live.session.startedAt) return;
  live.recorded = true;
  const ended = live.session.endedAt ? new Date(live.session.endedAt).getTime() : Date.now();
  const started = new Date(live.session.startedAt).getTime();
  db.recordSession({
    id: uid('hist_'),
    sessionId: live.session.id,
    code: live.session.code,
    gameId: live.session.gameId,
    playerCount: live.players.size,
    durationMs: Math.max(0, ended - started),
    result: live.result,
  });
}

export function touch(live: LiveSession) {
  live.lastActivity = Date.now();
}

export function allowInput(player: LivePlayer): boolean {
  const now = Date.now();
  if (now > player.inputWindow.resetAt) {
    player.inputWindow = { count: 0, resetAt: now + 1000 };
  }
  player.inputWindow.count += 1;
  return player.inputWindow.count <= MAX_INPUTS_PER_SECOND;
}

export function setControlState(
  live: LiveSession,
  state: { shared?: unknown; perPlayer?: Record<string, unknown> },
) {
  live.controlState = state;
  live.lastActivity = Date.now();
}

export function controllerStateFor(live: LiveSession, playerId: string): unknown {
  if (!live.controlState) return null;
  if (live.controlState.perPlayer && playerId in live.controlState.perPlayer) {
    return live.controlState.perPlayer[playerId];
  }
  return live.controlState.shared ?? null;
}

export function cleanupStaleSessions(limits: { idleMs: number; hostAwayMs: number }) {
  const now = Date.now();
  const removed: string[] = [];
  for (const live of [...sessions.values()]) {
    const idle = now - live.lastActivity;
    const hostAway = live.hostAwayAt ? now - live.hostAwayAt : 0;
    const inLobby = live.session.status === 'lobby';
    const host = live.hostPlayerId ? live.players.get(live.hostPlayerId) : null;
    if (hostAway > limits.hostAwayMs && host && !host.connected) {
      if (promoteHost(live)) continue; // another phone is still here
      closeSession(live, 'host-disconnected');
      removed.push(live.session.code);
      continue;
    }
    if (inLobby && idle > limits.idleMs) {
      closeSession(live, 'idle-timeout');
      removed.push(live.session.code);
    }
  }
  return removed;
}

/**
 * A game can publish its outcome on its own. Nothing is final until the host
 * phone confirms with game:finish, so the screen never ends a session.
 */
export function setGameResult(live: LiveSession, result: SessionResult | null) {
  live.result = result;
  live.session.result = result;
  live.lastActivity = Date.now();
}

/** Test hook — clears in-memory state without touching the database. */
export function __resetSessions() {
  for (const live of sessions.values()) {
    for (const p of live.players.values()) if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
  }
  sessions.clear();
}

export function sessionStatusOf(live: LiveSession): SessionStatus {
  return live.session.status;
}

export function allPlayersConnected(live: LiveSession) {
  return [...live.players.values()].every((p) => p.connected);
}

export type { ControllerInput };
