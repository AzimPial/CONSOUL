import { z } from 'zod';

/**
 * Wire protocol shared by client and server.
 * Every inbound socket payload is validated against these schemas.
 */

export const playerColorSchema = z.object({
  key: z.enum(['red', 'green', 'blue', 'yellow', 'pink', 'cyan']),
  name: z.string(),
  hex: z.string(),
});

export const controllerInputSchema = z.object({
  type: z.enum(['button', 'axis', 'action']),
  button: z.string().max(40).optional(),
  value: z.number().min(-1).max(1).optional(),
  payload: z.record(z.unknown()).optional(),
});

/* ── client → server ─────────────────────────────────────────────── */

/** A screen attaches with a display key. This key has no room control. */
export const screenJoinSchema = z.object({
  code: z.string().trim().min(4).max(12),
  screenToken: z.string().min(10).max(120),
});

export const playerJoinSchema = z.object({
  code: z.string().trim().min(4).max(12),
  name: z.string().trim().min(1).max(18),
  reconnectToken: z.string().min(10).max(120).optional(),
});

export const playerLeaveSchema = z.object({}).passthrough();

export const startGameSchema = z.object({
  code: z.string().trim().min(4).max(12),
});

export const playerInputSchema = z.object({
  input: controllerInputSchema,
});

export const controlStateSchema = z.object({
  shared: z.unknown().optional(),
  perPlayer: z.record(z.unknown()).optional(),
});

export const finishGameSchema = z.object({
  // `null` is meaningful: the host may end a round without a structured
  // result, and the game screen may propose an empty outcome.
  result: z
    .object({
      winnerPlayerId: z.string().nullable().optional(),
      winnerName: z.string().nullable().optional(),
      scores: z
        .array(
          z.object({
            playerId: z.string(),
            name: z.string(),
            score: z.number(),
          }),
        )
        .optional(),
      summary: z.string().max(240).optional(),
    })
    .nullable()
    .optional(),
});

export const setReadySchema = z.object({ ready: z.boolean() });

/* ── server → client ─────────────────────────────────────────────── */

export interface SocketErrorPayload {
  code: string;
  message: string;
}

/**
 * Typed event maps for socket.io. Keeping them here gives the client
 * autocomplete and makes the contract reviewable in one place.
 */
export interface ServerToClientEvents {
  'session:state': (snapshot: unknown) => void;
  'session:closed': (payload: { reason: string }) => void;
  'session:started': (payload: { gameId: string }) => void;
  'session:finished': (payload: { result?: unknown }) => void;
  'player:joined': (payload: { player: unknown }) => void;
  'player:left': (payload: { playerId: string; reason: string }) => void;
  'player:updated': (payload: { player: unknown }) => void;
  'player:input': (payload: {
    playerId: string;
    seat: number;
    color: string;
    input: unknown;
  }) => void;
  'control:state': (payload: { state: unknown }) => void;
  /** The game has produced an outcome; the host phone still confirms it. */
  'game:over': (payload: { result?: unknown }) => void;
  'you:joined': (payload: {
    playerId: string;
    token: string;
    seat: number;
    color: unknown;
    isHost: boolean;
  }) => void;
  error: (payload: SocketErrorPayload) => void;
  pong: (payload: { t: number }) => void;
}

export interface ClientToServerEvents {
  'screen:join': (payload: unknown) => void;
  'screen:leave': () => void;
  'game:start': (payload: unknown) => void;
  'game:finish': (payload: unknown) => void;
  'session:close': (payload: unknown) => void;
  'player:join': (payload: unknown) => void;
  'player:leave': () => void;
  'player:ready': (payload: unknown) => void;
  'player:input': (payload: unknown) => void;
  /** Screen → game data push (controller hints), never a host command. */
  'game:state': (payload: unknown) => void;
  /** Screen → server game outcome proposal, confirmed by the host phone. */
  'game:result': (payload: unknown) => void;
  ping: (payload: { t: number }) => void;
}

export const CODE_ALPHABET = '0123456789';
