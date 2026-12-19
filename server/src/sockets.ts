import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  controllerInputSchema,
  controlStateSchema,
  finishGameSchema,
  playerInputSchema,
  playerJoinSchema,
  screenJoinSchema,
  setReadySchema,
  startGameSchema,
} from '@shared/protocol';
import type { SessionResult } from '@shared/types';
import { createLogger } from './logger';
import {
  SessionError,
  allowInput,
  closeSession,
  controllerStateFor,
  finishSession,
  getByCode,
  getById,
  isHostPlayer,
  joinPlayer,
  markPlayerDisconnected,
  promoteHost,
  publicPlayer,
  removePlayer,
  resetToLobby,
  setControlState,
  setGameResult,
  setPlayerSocket,
  setReady,
  snapshot,
  startSession,
  touch,
  type LiveSession,
  type LivePlayer,
} from './session/store';

const log = createLogger('socket');

interface SocketData {
  sessionId?: string;
  playerId?: string;
  role?: 'screen' | 'controller';
  ip?: string;
}

type AppSocket = Socket<any, any, any, SocketData>;

const screenRoom = (id: string) => `screen:${id}`;
const sessionRoom = (id: string) => `session:${id}`;
const playerRoom = (id: string) => `player:${id}`;

function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function fail(socket: AppSocket, code: string, message: string) {
  socket.emit('error', { code, message });
}

function context(socket: AppSocket): { live: LiveSession; player: LivePlayer | null } | null {
  const sessionId = socket.data.sessionId;
  if (!sessionId) {
    fail(socket, 'NO_SESSION', 'Join a session first.');
    return null;
  }
  const live = getById(sessionId);
  if (!live) {
    fail(socket, 'SESSION_CLOSED', 'This session has ended.');
    return null;
  }
  const player = socket.data.playerId ? live.players.get(socket.data.playerId) ?? null : null;
  return { live, player };
}

/** Simple per-IP connection throttle. */
const connectionWindows = new Map<string, { count: number; resetAt: number }>();
function allowConnection(ip: string) {
  const now = Date.now();
  const win = connectionWindows.get(ip);
  if (!win || now > win.resetAt) {
    connectionWindows.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  win.count += 1;
  return win.count <= 60;
}

export function attachSockets(io: Server) {
  io.on('connection', (socket: AppSocket) => {
    const ip = socket.handshake.address || 'unknown';
    if (!allowConnection(ip)) {
      fail(socket, 'RATE_LIMITED', 'Too many connections, slow down.');
      socket.disconnect(true);
      return;
    }

    log.debug(`connect ${socket.id} (${ip})`);

    /* ── screen (TV) joins ─────────────────────────────────────── */
    socket.on('screen:join', (raw: unknown) => {
      const parsed = screenJoinSchema.safeParse(raw);
      if (!parsed.success) return fail(socket, 'BAD_REQUEST', 'Invalid screen payload.');
      const live = getByCode(parsed.data.code);
      if (!live) return fail(socket, 'SESSION_NOT_FOUND', 'That session code does not exist.');
      if (!safeEqual(live.screenToken, parsed.data.screenToken)) {
        return fail(socket, 'UNAUTHORIZED', 'This screen is not attached to this session.');
      }

      // Two screens fighting over the same TV would be confusing; take over.
      if (live.screenSocketId && live.screenSocketId !== socket.id) {
        const old = io.sockets.sockets.get(live.screenSocketId);
        if (old) {
          old.emit('error', { code: 'TAKEN_OVER', message: 'This display moved to another tab.' });
          old.disconnect(true);
        }
      }

      socket.data.sessionId = live.session.id;
      socket.data.role = 'screen';
      socket.data.playerId = undefined;
      socket.join(sessionRoom(live.session.id));
      socket.join(screenRoom(live.session.id));
      live.screenSocketId = socket.id;
      touch(live);

      socket.emit('session:state', snapshot(live));
      socket.to(sessionRoom(live.session.id)).emit('session:state', snapshot(live));
    });

    /* ── player (phone) joins ──────────────────────────────────── */
    socket.on('player:join', (raw: unknown) => {
      const parsed = playerJoinSchema.safeParse(raw);
      if (!parsed.success) {
        return fail(socket, 'BAD_REQUEST', 'Enter a code and a name (max 18 characters).');
      }
      const live = getByCode(parsed.data.code);
      if (!live) return fail(socket, 'SESSION_NOT_FOUND', 'That session code does not exist.');

      let result;
      try {
        result = joinPlayer(live, parsed.data.name, parsed.data.reconnectToken);
      } catch (error) {
        if (error instanceof SessionError) return fail(socket, error.code, error.message);
        return fail(socket, 'JOIN_FAILED', 'Could not join the session.');
      }

      const { player, rejoin } = result;

      // Take over from a stale socket, if any.
      if (player.socketId && player.socketId !== socket.id) {
        const old = io.sockets.sockets.get(player.socketId);
        if (old) {
          old.emit('error', { code: 'TAKEN_OVER', message: 'This player reconnected elsewhere.' });
          old.disconnect(true);
        }
      }

      setPlayerSocket(player, socket.id);
      socket.data.sessionId = live.session.id;
      socket.data.playerId = player.id;
      socket.data.role = 'controller';
      socket.join(sessionRoom(live.session.id));
      socket.join(playerRoom(player.id));

      socket.emit('you:joined', {
        playerId: player.id,
        token: player.token,
        seat: player.seat,
        color: player.color,
        isHost: player.isHost,
      });
      io.to(screenRoom(live.session.id)).emit('player:joined', { player: publicPlayer(player) });
      io.to(sessionRoom(live.session.id)).emit('session:state', snapshot(live));
      if (live.session.status === 'playing') {
        socket.emit('control:state', { state: controllerStateFor(live, player.id) });
      }
      if (rejoin) {
        log.info(`player reconnected: ${player.name} (${live.session.code})`);
      } else {
        log.info(`player joined: ${player.name} (${live.session.code})`);
      }
    });

    /* ── ready toggle ──────────────────────────────────────────── */
    socket.on('player:ready', (raw: unknown) => {
      const parsed = setReadySchema.safeParse(raw);
      if (!parsed.success) return fail(socket, 'BAD_REQUEST', 'Invalid ready payload.');
      const ctx = context(socket);
      if (!ctx || !ctx.player) return;
      setReady(ctx.live, ctx.player, parsed.data.ready);
      io.to(sessionRoom(ctx.live.session.id)).emit('session:state', snapshot(ctx.live));
    });

    /* ── host starts a game ────────────────────────────────────── */
    socket.on('game:start', (raw: unknown) => {
      const parsed = startGameSchema.safeParse(raw);
      if (!parsed.success) return fail(socket, 'BAD_REQUEST', 'Invalid start payload.');
      const ctx = context(socket);
      if (!ctx) return;
      if (!ctx.player || !isHostPlayer(ctx.live, ctx.player.id)) {
        return fail(socket, 'UNAUTHORIZED', 'Only the host phone can start the game.');
      }
      const { live } = ctx;
      try {
        if (live.session.status === 'finished' || live.session.status === 'playing') {
          // "Play again" — reset and start a fresh round.
          resetToLobby(live);
          io.to(sessionRoom(live.session.id)).emit('session:state', snapshot(live));
        }
        startSession(live);
      } catch (error) {
        if (error instanceof SessionError) return fail(socket, error.code, error.message);
        return fail(socket, 'START_FAILED', 'Could not start the game.');
      }

      io.to(sessionRoom(live.session.id)).emit('session:started', {
        gameId: live.session.gameId,
      });
      io.to(sessionRoom(live.session.id)).emit('session:state', snapshot(live));
      log.info(`game started: ${live.session.gameId} in ${live.session.code}`);
    });

    /* ── controller input ──────────────────────────────────────── */
    socket.on('player:input', (raw: unknown) => {
      const parsed = playerInputSchema.safeParse(raw);
      if (!parsed.success) return fail(socket, 'BAD_REQUEST', 'Invalid input.');
      const ctx = context(socket);
      if (!ctx || !ctx.player) return;
      if (ctx.live.session.status !== 'playing') return;
      if (!ctx.player.connected) return;
      if (!allowInput(ctx.player)) return; // silently drop floods

      io.to(screenRoom(ctx.live.session.id)).emit('player:input', {
        playerId: ctx.player.id,
        seat: ctx.player.seat,
        color: ctx.player.color.key,
        input: parsed.data.input,
      });
      touch(ctx.live);
    });

    /* ── screen publishes game data (not a host command) ──────── */
    socket.on('game:state', (raw: unknown) => {
      const parsed = controlStateSchema.safeParse(raw);
      if (!parsed.success) return fail(socket, 'BAD_REQUEST', 'Invalid state payload.');
      const ctx = context(socket);
      if (!ctx) return;
      if (socket.data.role !== 'screen') {
        return fail(socket, 'UNAUTHORIZED', 'Only the game screen can publish state.');
      }
      setControlState(ctx.live, parsed.data);
      for (const player of ctx.live.players.values()) {
        if (!player.connected) continue;
        io.to(playerRoom(player.id)).emit('control:state', {
          state: controllerStateFor(ctx.live, player.id),
        });
      }
    });

    /* ── game reports an outcome; host phone confirms it ──────── */
    socket.on('game:result', (raw: unknown) => {
      const parsed = finishGameSchema.safeParse(raw);
      if (!parsed.success) return fail(socket, 'BAD_REQUEST', 'Invalid result payload.');
      const ctx = context(socket);
      if (!ctx) return;
      if (socket.data.role !== 'screen' || ctx.live.session.status !== 'playing') return;
      setGameResult(ctx.live, (parsed.data.result ?? null) as SessionResult | null);
      io.to(sessionRoom(ctx.live.session.id)).emit('game:over', {
        result: ctx.live.result,
      });
    });

    /* ── game finished ─────────────────────────────────────────── */
    socket.on('game:finish', (raw: unknown) => {
      const parsed = finishGameSchema.safeParse(raw);
      if (!parsed.success) return fail(socket, 'BAD_REQUEST', 'Invalid result payload.');
      const ctx = context(socket);
      if (!ctx) return;
      if (!ctx.player || !isHostPlayer(ctx.live, ctx.player.id)) {
        return fail(socket, 'UNAUTHORIZED', 'Only the host phone can end the round.');
      }
      if (ctx.live.session.status !== 'playing' && ctx.live.session.status !== 'finished') {
        return fail(socket, 'INVALID_STATE', 'There is no round to finish.');
      }
      const result = (parsed.data.result ?? ctx.live.result ?? null) as SessionResult | null;
      finishSession(ctx.live, result);
      io.to(sessionRoom(ctx.live.session.id)).emit('session:finished', {
        result: ctx.live.result,
      });
      io.to(sessionRoom(ctx.live.session.id)).emit('session:state', snapshot(ctx.live));
      log.info(`game finished in ${ctx.live.session.code}`);
    });

    /* ── host screen navigates away ────────────────────────────── */
    socket.on('screen:leave', () => {
      const sessionId = socket.data.sessionId;
      if (!sessionId || socket.data.role !== 'screen') return;
      const live = getById(sessionId);
      socket.leave(sessionRoom(sessionId));
      socket.leave(screenRoom(sessionId));
      if (live && live.screenSocketId === socket.id) {
        live.screenSocketId = null;
        log.info(`screen detached: ${live.session.code}`);
      }
      socket.data.sessionId = undefined;
      socket.data.role = undefined;
    });

    /* ── host closes session ───────────────────────────────────── */
    socket.on('session:close', () => {
      const ctx = context(socket);
      if (!ctx) return;
      if (!ctx.player || !isHostPlayer(ctx.live, ctx.player.id)) {
        return fail(socket, 'UNAUTHORIZED', 'Only the host phone can close the room.');
      }
      const { live } = ctx;
      const code = live.session.code;
      io.to(sessionRoom(live.session.id)).emit('session:closed', { reason: 'host-closed' });
      closeSession(live, 'host-closed');
      io.in(sessionRoom(live.session.id)).socketsLeave(sessionRoom(live.session.id));
      io.in(screenRoom(live.session.id)).socketsLeave(screenRoom(live.session.id));
      log.info(`session closed: ${code}`);
    });

    /* ── player leaves deliberately ────────────────────────────── */
    socket.on('player:leave', () => {
      const ctx = context(socket);
      if (!ctx || !ctx.player) return;
      const { live, player } = ctx;
      removePlayer(live, player.id);
      const nextHost = promoteHost(live, player.id);
      if (nextHost) log.info(`host moved to ${nextHost.name} (${live.session.code})`);
      socket.leave(playerRoom(player.id));
      socket.leave(sessionRoom(live.session.id));
      io.to(screenRoom(live.session.id)).emit('player:left', {
        playerId: player.id,
        reason: 'left',
      });
      io.to(sessionRoom(live.session.id)).emit('session:state', snapshot(live));
      socket.data.playerId = undefined;
      socket.data.sessionId = undefined;
    });

    socket.on('ping', (payload: { t?: number } | undefined) => {
      socket.emit('pong', { t: payload?.t ?? Date.now() });
    });

    /* ── disconnect ────────────────────────────────────────────── */
    socket.on('disconnect', () => {
      const sessionId = socket.data.sessionId;
      if (!sessionId) return;
      const live = getById(sessionId);
      if (!live) return;

      if (socket.data.role === 'screen') {
        // The TV is a display. Losing it never changes room ownership.
        if (live.screenSocketId === socket.id) live.screenSocketId = null;
        return;
      }

      const player = socket.data.playerId ? live.players.get(socket.data.playerId) : null;
      if (!player) return;
      if (player.socketId !== socket.id) return;

      // Every disconnect gets the reconnect grace, including in the lobby.
      // A phone that locks its screen should be able to come straight back.
      markPlayerDisconnected(live, player, (playerId) => {
        removePlayer(live, playerId);
        const nextHost = promoteHost(live, playerId);
        if (nextHost) log.info(`host moved to ${nextHost.name} (${live.session.code})`);
        io.to(screenRoom(live.session.id)).emit('player:left', {
          playerId,
          reason: 'disconnected',
        });
        io.to(sessionRoom(live.session.id)).emit('session:state', snapshot(live));
      });
      io.to(sessionRoom(live.session.id)).emit('session:state', snapshot(live));
    });
  });

  // Periodic sweep for abandoned sessions.
  setInterval(() => {
    void import('./session/store').then(({ cleanupStaleSessions }) => {
      const removed = cleanupStaleSessions({
        idleMs: 30 * 60 * 1000,
        hostAwayMs: 10 * 60 * 1000,
      });
      if (removed.length) log.info(`cleaned up ${removed.length} stale session(s)`);
    });
  }, 60_000).unref();
}

export { controllerInputSchema };
