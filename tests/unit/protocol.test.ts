import { describe, expect, it } from 'vitest';
import {
  controllerInputSchema,
  controlStateSchema,
  finishGameSchema,
  playerInputSchema,
  playerJoinSchema,
  screenJoinSchema,
  setReadySchema,
} from '@shared/protocol';

describe('screen:join', () => {
  it('accepts a code and a long display token', () => {
    expect(
      screenJoinSchema.safeParse({ code: '342078', screenToken: 'x'.repeat(32) }).success,
    ).toBe(true);
  });

  it('rejects short codes and short tokens', () => {
    expect(screenJoinSchema.safeParse({ code: '12', screenToken: 'x'.repeat(32) }).success).toBe(
      false,
    );
    expect(screenJoinSchema.safeParse({ code: '342078', screenToken: 'short' }).success).toBe(false);
    expect(screenJoinSchema.safeParse({ code: 342078, screenToken: 'x'.repeat(32) }).success).toBe(
      false,
    );
  });

  it('does not accept the old host token field', () => {
    expect(screenJoinSchema.safeParse({ code: '342078', hostToken: 'x'.repeat(32) }).success).toBe(
      false,
    );
  });
});

describe('player:join', () => {
  it('requires a trimmed name within 18 characters', () => {
    expect(playerJoinSchema.safeParse({ code: '342078', name: '  Alice  ' }).success).toBe(true);
    expect(playerJoinSchema.safeParse({ code: '342078', name: '   ' }).success).toBe(false);
    expect(
      playerJoinSchema.safeParse({ code: '342078', name: 'x'.repeat(19) }).success,
    ).toBe(false);
  });

  it('accepts an optional reconnect token', () => {
    const parsed = playerJoinSchema.safeParse({
      code: '342078',
      name: 'Alice',
      reconnectToken: 'y'.repeat(24),
    });
    expect(parsed.success).toBe(true);
  });
});

describe('controller input', () => {
  it('accepts buttons, axes and actions', () => {
    expect(controllerInputSchema.safeParse({ type: 'button', button: 'roll' }).success).toBe(true);
    expect(controllerInputSchema.safeParse({ type: 'axis', value: -1 }).success).toBe(true);
    expect(controllerInputSchema.safeParse({ type: 'action', payload: { jump: true } }).success).toBe(
      true,
    );
  });

  it('rejects unknown types, long buttons and out-of-range axes', () => {
    expect(controllerInputSchema.safeParse({ type: 'hack' }).success).toBe(false);
    expect(controllerInputSchema.safeParse({ type: 'button', button: 'x'.repeat(41) }).success).toBe(
      false,
    );
    expect(controllerInputSchema.safeParse({ type: 'axis', value: 2 }).success).toBe(false);
    expect(controllerInputSchema.safeParse({ type: 'axis', value: -1.5 }).success).toBe(false);
  });

  it('wraps input in the player:input envelope', () => {
    expect(playerInputSchema.safeParse({ input: { type: 'button', button: 'a' } }).success).toBe(
      true,
    );
    expect(playerInputSchema.safeParse({}).success).toBe(false);
    expect(playerInputSchema.safeParse({ input: { type: 'button', value: 5 } }).success).toBe(false);
  });
});

describe('control state', () => {
  it('accepts shared state and per-player maps', () => {
    expect(controlStateSchema.safeParse({ shared: { phase: 'idle' } }).success).toBe(true);
    expect(
      controlStateSchema.safeParse({ perPlayer: { ply_1: { canRoll: true } } }).success,
    ).toBe(true);
    expect(controlStateSchema.safeParse({}).success).toBe(true);
  });

  it('rejects a non-object per-player map', () => {
    expect(controlStateSchema.safeParse({ perPlayer: [] }).success).toBe(false);
  });
});

describe('ready and finish payloads', () => {
  it('requires an explicit boolean for ready', () => {
    expect(setReadySchema.safeParse({ ready: true }).success).toBe(true);
    expect(setReadySchema.safeParse({ ready: 'yes' }).success).toBe(false);
  });

  it('validates optional results', () => {
    expect(finishGameSchema.safeParse({}).success).toBe(true);
    expect(
      finishGameSchema.safeParse({
        result: {
          winnerName: 'Alice',
          scores: [{ playerId: 'ply_1', name: 'Alice', score: 4 }],
          summary: 'Clean sweep',
        },
      }).success,
    ).toBe(true);
    expect(
      finishGameSchema.safeParse({ result: { summary: 'x'.repeat(241) } }).success,
    ).toBe(false);
    expect(
      finishGameSchema.safeParse({ result: { scores: [{ playerId: 'p', name: 'n', score: '4' }] } })
        .success,
    ).toBe(false);
  });
});
