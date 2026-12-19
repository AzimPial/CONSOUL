import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Game } from '@shared/types';
import { db } from '../../server/src/db';
import { scanGames } from '../../server/src/games/registry';
import {
  SessionError,
  __resetSessions,
  allPlayersConnected,
  allowInput,
  cleanupStaleSessions,
  closeSession,
  controllerStateFor,
  createSession,
  finishSession,
  getByCode,
  getById,
  isHostPlayer,
  joinPlayer,
  markPlayerDisconnected,
  promoteHost,
  removePlayer,
  resetToLobby,
  setControlState,
  setGameResult,
  setPlayerSocket,
  setReady,
  snapshot,
  startSession,
} from '../../server/src/session/store';

let ludo: Game;

beforeAll(() => {
  const installed = scanGames();
  expect(installed.length).toBeGreaterThan(0);
  expect(installed.some((g) => g.id === 'ludo')).toBe(true);
  const game = db.getGameBySlug('ludo');
  expect(game).toBeTruthy();
  ludo = game as Game;
});

afterEach(() => {
  __resetSessions();
  vi.useRealTimers();
});

describe('session creation', () => {
  it('creates a six digit code and a display-only screen token', () => {
    const live = createSession(ludo);
    expect(live.session.code).toMatch(/^\d{6}$/);
    expect(live.session.status).toBe('lobby');
    expect(live.game.id).toBe('ludo');
    expect(live.screenToken.length).toBeGreaterThan(20);
    expect(live.hostPlayerId).toBeNull();
    expect(getByCode(live.session.code)).toBe(live);
    expect(getById(live.session.id)).toBe(live);
  });

  it('creates unique codes across sessions', () => {
    const codes = new Set(
      Array.from({ length: 25 }, () => createSession(ludo).session.code),
    );
    expect(codes.size).toBe(25);
  });

  it('starts with an empty, ordered snapshot and a live controller flag', () => {
    const live = createSession(ludo);
    const snap = snapshot(live);
    expect(snap.players).toEqual([]);
    expect(snap.game?.hasController).toBe(true);
    expect(snap.session.maxPlayers).toBe(ludo.maxPlayers);
  });
});

describe('joining', () => {
  it('assigns seats and palette colours in order', () => {
    const live = createSession(ludo);
    const a = joinPlayer(live, 'Alice');
    const b = joinPlayer(live, 'Bob');
    expect(a.player.seat).toBe(0);
    expect(b.player.seat).toBe(1);
    expect(a.player.color.key).toBe('red');
    expect(b.player.color.key).toBe('green');
    expect(snapshot(live).players.map((p) => p.name)).toEqual(['Alice', 'Bob']);
  });

  it('makes the first phone the host and never the display', () => {
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    const second = joinPlayer(live, 'Bob');
    expect(first.player.isHost).toBe(true);
    expect(second.player.isHost).toBe(false);
    expect(live.hostPlayerId).toBe(first.player.id);
    expect(isHostPlayer(live, first.player.id)).toBe(true);
    expect(isHostPlayer(live, second.player.id)).toBe(false);
  });

  it('keeps host ownership across a host reconnect', () => {
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    joinPlayer(live, 'Bob');
    markPlayerDisconnected(live, first.player, () => {});
    const again = joinPlayer(live, 'Alice', first.player.token);
    expect(again.player.isHost).toBe(true);
    expect(live.hostPlayerId).toBe(first.player.id);
  });

  it('promotes the longest-present connected phone when the host leaves', () => {
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    const second = joinPlayer(live, 'Bob');
    const third = joinPlayer(live, 'Cara');
    removePlayer(live, first.player.id);
    expect(live.hostPlayerId).toBe(second.player.id);
    expect(second.player.isHost).toBe(true);
    expect(third.player.isHost).toBe(false);
  });

  it('promotes another phone after the host grace period', () => {
    vi.useFakeTimers();
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    const second = joinPlayer(live, 'Bob');
    markPlayerDisconnected(live, first.player, (playerId) => {
      removePlayer(live, playerId);
      promoteHost(live, playerId);
    });
    vi.advanceTimersByTime(21_000);
    expect(live.players.has(first.player.id)).toBe(false);
    expect(live.hostPlayerId).toBe(second.player.id);
    expect(snapshot(live).players[0].isHost).toBe(true);
  });

  it('keeps display names unique without rejecting the join', () => {
    const live = createSession(ludo);
    joinPlayer(live, 'Alice');
    const second = joinPlayer(live, 'alice');
    expect(second.player.name.toLowerCase()).not.toBe('alice');
    expect(second.player.name.toLowerCase()).toContain('alice');
  });

  it('trims the name and rejects joins after the room is full', () => {
    const live = createSession({ ...ludo, maxPlayers: 2 });
    joinPlayer(live, '  Alice  ');
    joinPlayer(live, 'Bob');
    expect(snapshot(live).players[0].name).toBe('Alice');
    expect(() => joinPlayer(live, 'Cara')).toThrowError(SessionError);
    try {
      joinPlayer(live, 'Cara');
    } catch (error) {
      expect((error as SessionError).code).toBe('SESSION_FULL');
    }
  });

  it('refuses new players once the game started', () => {
    const live = createSession(ludo);
    joinPlayer(live, 'Alice');
    joinPlayer(live, 'Bob');
    startSession(live);
    expect(() => joinPlayer(live, 'Cara')).toThrowError(/already started/);
  });

  it('reconnects with a token and keeps the same seat and id', () => {
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    markPlayerDisconnected(live, first.player, () => {});
    expect(snapshot(live).players[0].connected).toBe(false);

    const again = joinPlayer(live, 'Alice', first.player.token);
    expect(again.rejoin).toBe(true);
    expect(again.player.id).toBe(first.player.id);
    expect(again.player.seat).toBe(first.player.seat);
    expect(snapshot(live).players[0].connected).toBe(true);
  });

  it('ignores an unknown reconnect token and creates a new player', () => {
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    const second = joinPlayer(live, 'Alice', 'z'.repeat(30));
    expect(second.rejoin).toBe(false);
    expect(second.player.id).not.toBe(first.player.id);
  });

  it('expires a disconnected player after the grace period', () => {
    vi.useFakeTimers();
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    const expired = vi.fn();
    markPlayerDisconnected(live, first.player, expired);

    vi.advanceTimersByTime(19_000);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    expect(expired).toHaveBeenCalledWith(first.player.id);
  });

  it('cancels the expiry timer when the player reconnects', () => {
    vi.useFakeTimers();
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    const expired = vi.fn();
    markPlayerDisconnected(live, first.player, expired);
    joinPlayer(live, 'Alice', first.player.token);
    vi.advanceTimersByTime(60_000);
    expect(expired).not.toHaveBeenCalled();
  });

  it('removes a player and frees the seat', () => {
    const live = createSession(ludo);
    const a = joinPlayer(live, 'Alice');
    const b = joinPlayer(live, 'Bob');
    removePlayer(live, a.player.id);
    expect(snapshot(live).players.map((p) => p.name)).toEqual(['Bob']);
    const c = joinPlayer(live, 'Cara');
    expect(c.player.seat).toBe(0);
    expect(b.player.seat).toBe(1);
  });
});

describe('lobby and game lifecycle', () => {
  it('tracks readiness per player', () => {
    const live = createSession(ludo);
    const a = joinPlayer(live, 'Alice');
    setReady(live, a.player, true);
    expect(snapshot(live).players[0].ready).toBe(true);
    expect(allPlayersConnected(live)).toBe(true);
  });

  it('requires the minimum number of connected players to start', () => {
    const live = createSession(ludo);
    joinPlayer(live, 'Alice');
    expect(() => startSession(live)).toThrowError(/at least 2/);
    expect(live.session.status).toBe('lobby');
  });

  it('does not count disconnected players toward the minimum', () => {
    const live = createSession(ludo);
    const a = joinPlayer(live, 'Alice');
    joinPlayer(live, 'Bob');
    markPlayerDisconnected(live, a.player, () => {});
    expect(() => startSession(live)).toThrowError(/at least 2/);
  });

  it('starts once enough players are connected', () => {
    const live = createSession(ludo);
    joinPlayer(live, 'Alice');
    joinPlayer(live, 'Bob');
    expect(allPlayersConnected(live)).toBe(true);
    startSession(live);
    expect(live.session.status).toBe('playing');
    expect(live.session.startedAt).toBeTruthy();
    expect(() => startSession(live)).toThrowError(/already started/);
  });

  it('resets to the lobby for a replay without dropping players', () => {
    const live = createSession(ludo);
    joinPlayer(live, 'Alice');
    joinPlayer(live, 'Bob');
    startSession(live);
    finishSession(live, { winnerName: 'Alice' });
    expect(live.session.status).toBe('finished');

    resetToLobby(live);
    expect(live.session.status).toBe('lobby');
    expect(live.session.startedAt).toBeNull();
    expect(live.session.endedAt).toBeNull();
    expect(live.result).toBeNull();
    expect(snapshot(live).players).toHaveLength(2);
    expect(snapshot(live).players.every((p) => !p.ready)).toBe(true);
  });

  it('closes a session and makes it unreachable by code', () => {
    const live = createSession(ludo);
    const code = live.session.code;
    joinPlayer(live, 'Alice');
    joinPlayer(live, 'Bob');
    startSession(live);
    closeSession(live, 'host-closed');
    expect(live.session.status).toBe('closed');
    expect(live.session.closeReason).toBe('host-closed');
    expect(getByCode(code)).toBeNull();
    expect(getById(live.session.id)).toBeNull();
  });
});

describe('controller state and input', () => {
  it('routes shared and per-player control state', () => {
    const live = createSession(ludo);
    const a = joinPlayer(live, 'Alice');
    const b = joinPlayer(live, 'Bob');

    setControlState(live, { shared: { phase: 'idle' } });
    expect(controllerStateFor(live, a.player.id)).toEqual({ phase: 'idle' });

    setControlState(live, {
      shared: { phase: 'idle' },
      perPlayer: { [a.player.id]: { canRoll: true } },
    });
    expect(controllerStateFor(live, a.player.id)).toEqual({ canRoll: true });
    expect(controllerStateFor(live, b.player.id)).toEqual({ phase: 'idle' });
    expect(controllerStateFor(live, 'nobody')).toEqual({ phase: 'idle' });
  });

  it('returns null before the game publishes state', () => {
    const live = createSession(ludo);
    const a = joinPlayer(live, 'Alice');
    expect(controllerStateFor(live, a.player.id)).toBeNull();
  });

  it('throttles players to the configured inputs per second', () => {
    const live = createSession(ludo);
    const a = joinPlayer(live, 'Alice');
    let allowed = 0;
    for (let i = 0; i < 80; i += 1) if (allowInput(a.player)) allowed += 1;
    expect(allowed).toBe(60);

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 1_500);
    expect(allowInput(a.player)).toBe(true);
  });

  it('records the socket id for takeover handling', () => {
    const live = createSession(ludo);
    const a = joinPlayer(live, 'Alice');
    setPlayerSocket(a.player, 'socket-1');
    expect(a.player.socketId).toBe('socket-1');
    setPlayerSocket(a.player, null);
    expect(a.player.socketId).toBeNull();
  });
});

describe('cleanup', () => {
  it('closes idle lobby sessions', () => {
    const live = createSession(ludo);
    live.lastActivity = Date.now() - 31 * 60 * 1000;
    const removed = cleanupStaleSessions({ idleMs: 30 * 60 * 1000, hostAwayMs: 10 * 60 * 1000 });
    expect(removed).toContain(live.session.code);
    expect(getById(live.session.id)).toBeNull();
  });

  it('keeps fresh lobby sessions alive', () => {
    const live = createSession(ludo);
    const removed = cleanupStaleSessions({ idleMs: 30 * 60 * 1000, hostAwayMs: 10 * 60 * 1000 });
    expect(removed).not.toContain(live.session.code);
    expect(getById(live.session.id)).toBe(live);
  });

  it('moves the room when the host is away but another phone is present', () => {
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    const second = joinPlayer(live, 'Bob');
    startSession(live);
    markPlayerDisconnected(live, first.player, () => {});
    live.hostAwayAt = Date.now() - 11 * 60 * 1000;
    const removed = cleanupStaleSessions({ idleMs: 30 * 60 * 1000, hostAwayMs: 10 * 60 * 1000 });
    expect(removed).not.toContain(live.session.code);
    expect(live.hostPlayerId).toBe(second.player.id);
  });

  it('closes games whose host has been away with nobody left', () => {
    const live = createSession(ludo);
    const first = joinPlayer(live, 'Alice');
    const second = joinPlayer(live, 'Bob');
    startSession(live);
    markPlayerDisconnected(live, first.player, () => {});
    markPlayerDisconnected(live, second.player, () => {});
    live.hostAwayAt = Date.now() - 11 * 60 * 1000;
    const removed = cleanupStaleSessions({ idleMs: 30 * 60 * 1000, hostAwayMs: 10 * 60 * 1000 });
    expect(removed).toContain(live.session.code);
    expect(getById(live.session.id)).toBeNull();
  });
});
