import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Boots a real server process against a temporary database and drives it
 * over HTTP + WebSocket, exactly like a console and two phones would.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 4599;
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN_PASSWORD = 'integration-admin';

let child: ChildProcessWithoutNullStreams;
let dataDir: string;
let output = '';

function waitFor(
  socket: Socket,
  event: string,
  timeout = 4_000,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), timeout);
    socket.once(event, (payload: unknown) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function waitForEvent<T extends { once: (...args: any[]) => any }>(
  target: T,
  event: string,
  timeout = 4_000,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), timeout);
    target.once(event, (payload: unknown) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

async function waitForHealth() {
  for (let i = 0; i < 150; i += 1) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server did not start\n${output}`);
}

async function json(pathname: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${pathname}`, init);
  return { status: res.status, body: await res.json() };
}

beforeAll(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'consoul-integration-'));
  child = spawn(path.join(ROOT, 'node_modules/.bin/tsx'), ['src/index.ts'], {
    // Run from the server workspace so tsx resolves the `@shared/*` paths from
    // server/tsconfig.json exactly like the real dev/start scripts.
    cwd: path.join(ROOT, 'server'),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(PORT),
      DB_PATH: path.join(dataDir, 'test.db'),
      ADMIN_PASSWORD,
      SESSION_SECRET: 'integration-secret',
      PUBLIC_URL: BASE,
      CORS_ORIGINS: BASE,
    },
  });
  child.stdout.on('data', (chunk) => (output += chunk.toString()));
  child.stderr.on('data', (chunk) => (output += chunk.toString()));
  await waitForHealth();
}, 30_000);

afterAll(() => {
  child?.kill('SIGTERM');
  try {
    fs.rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
});

describe('HTTP surface', () => {
  it('reports health, config and the installed game library', async () => {
    const health = await json('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);

    const config = await json('/api/config');
    expect(config.body.publicUrl).toContain(`:${PORT}`);

    const games = await json('/api/games');
    expect(games.body.games.map((g: any) => g.slug)).toContain('ludo');

    const categories = await json('/api/games/categories');
    expect(categories.body.categories.length).toBeGreaterThan(0);
  });

  it('validates session creation input', async () => {
    const bad = await json('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gameSlug: '../../etc/passwd' }),
    });
    expect(bad.status).toBe(404);

    const missing = await json('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(missing.status).toBe(400);
  });

  it('protects admin routes and accepts the configured password', async () => {
    const unauth = await json('/api/admin/stats');
    expect(unauth.status).toBe(401);

    const wrong = await json('/api/admin/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'nope' }),
    });
    expect(wrong.status).toBe(401);

    const login = await fetch(`${BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: ADMIN_PASSWORD }),
    });
    expect(login.status).toBe(200);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    expect(cookie).toContain('consoul_admin');

    const stats = await json('/api/admin/stats', { headers: { cookie } });
    expect(stats.status).toBe(200);
    expect(stats.body).toBeTruthy();
  });
});

describe('realtime lifecycle', () => {
  it('runs create → join → start → play → finish → replay → close', async () => {
    const created = await json('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gameSlug: 'ludo' }),
    });
    expect(created.status).toBe(201);
    expect(created.body.joinUrl).toBe(`/controller/${created.body.session.code}`);
    const { code, id } = created.body.session;
    const screenToken = created.body.screenToken;
    expect(screenToken).toBeTruthy();
    expect(created.body.hostToken).toBeUndefined();

    const screen = io(BASE, { transports: ['websocket'] });
    const phoneA = io(BASE, { transports: ['websocket'] });
    const phoneB = io(BASE, { transports: ['websocket'] });
    await Promise.all([
      waitForEvent(screen, 'connect'),
      waitForEvent(phoneA, 'connect'),
      waitForEvent(phoneB, 'connect'),
    ]);

    // A stolen code without the display token cannot hijack the TV.
    const wrongScreen = waitFor(screen, 'error');
    screen.emit('screen:join', { code, screenToken: 'x'.repeat(40) });
    expect((await wrongScreen).code).toBe('UNAUTHORIZED');

    // Unknown codes fail cleanly.
    const unknown = waitFor(phoneA, 'error');
    phoneA.emit('player:join', { code: '999999', name: 'Ghost' });
    expect((await unknown).code).toBe('SESSION_NOT_FOUND');

    const joined = waitFor(screen, 'session:state');
    screen.emit('screen:join', { code, screenToken });
    const empty = await joined;
    expect(empty.session.id).toBe(id);
    expect(empty.players).toHaveLength(0);

    const joinedA = waitFor(phoneA, 'you:joined');
    phoneA.emit('player:join', { code, name: 'Alice' });
    const a = await joinedA;
    expect(a.token).toBeTruthy();
    expect(a.isHost).toBe(true);

    const joinedB = waitFor(phoneB, 'you:joined');
    phoneB.emit('player:join', { code, name: 'Bob' });
    const b = await joinedB;
    expect(b.playerId).not.toBe(a.playerId);
    expect(b.isHost).toBe(false);

    // The display cannot start a round, and neither can a non-host phone.
    const displayStart = waitFor(screen, 'error');
    screen.emit('game:start', { code });
    expect((await displayStart).code).toBe('UNAUTHORIZED');

    const notHost = waitFor(phoneB, 'error');
    phoneB.emit('game:start', { code });
    expect((await notHost).code).toBe('UNAUTHORIZED');

    // Bad payloads are rejected.
    const badInput = waitFor(phoneA, 'error');
    phoneA.emit('player:input', { input: { type: 'nonsense' } });
    expect((await badInput).code).toBe('BAD_REQUEST');

    // The display publishes per-player control state.
    const controlA = waitFor(phoneA, 'control:state');
    screen.emit('game:state', {
      shared: { phase: 'idle' },
      perPlayer: { [a.playerId]: { canRoll: true } },
    });
    expect((await controlA).state).toEqual({ canRoll: true });

    const started = waitForEvent(phoneA, 'session:started');
    const playing = waitFor(screen, 'session:state');
    phoneA.emit('game:start', { code });
    await started;
    expect((await playing).session.status).toBe('playing');

    // Phone input reaches the screen with seat metadata.
    const relayed = waitFor(screen, 'player:input');
    phoneA.emit('player:input', { input: { type: 'button', button: 'roll' } });
    const input = await relayed;
    expect(input.playerId).toBe(a.playerId);
    expect(input.input).toEqual({ type: 'button', button: 'roll' });

    // The game screen may propose an outcome, but only the host confirms it.
    const proposed = waitForEvent(phoneA, 'game:over');
    screen.emit('game:result', {
      result: {
        winnerName: 'Alice',
        scores: [{ playerId: a.playerId, name: 'Alice', score: 4 }],
      },
    });
    expect((await proposed).result.winnerName).toBe('Alice');

    const notHostFinish = waitFor(phoneB, 'error');
    phoneB.emit('game:finish', {});
    expect((await notHostFinish).code).toBe('UNAUTHORIZED');

    const displayFinish = waitFor(screen, 'error');
    screen.emit('game:finish', {});
    expect((await displayFinish).code).toBe('UNAUTHORIZED');

    const finished = waitForEvent(phoneB, 'session:finished');
    const finishedState = waitFor(screen, 'session:state');
    phoneA.emit('game:finish', { result: null });
    const result = await finished;
    expect(result.result.winnerName).toBe('Alice');
    expect((await finishedState).session.status).toBe('finished');

    // Replay returns everyone to the lobby and starts a fresh round.
    const replayed = waitForEvent(phoneB, 'session:started');
    phoneA.emit('game:start', { code });
    await replayed;

    // A phone that drops can rejoin with its token and keep its seat.
    phoneB.disconnect();
    await new Promise((r) => setTimeout(r, 150));
    phoneB.connect();
    await waitForEvent(phoneB, 'connect');
    const rejoined = waitFor(phoneB, 'you:joined');
    phoneB.emit('player:join', { code, name: 'Bob', reconnectToken: b.token });
    const again = await rejoined;
    expect(again.playerId).toBe(b.playerId);

    // Closing ends the session for every phone and removes it from the API.
    const closed = waitForEvent(phoneB, 'session:closed');
    phoneA.emit('session:close', {});
    expect((await closed).reason).toBe('host-closed');

    const gone = await json(`/api/sessions/${code}`);
    expect(gone.status).toBe(404);

    screen.close();
    phoneA.close();
    phoneB.close();
  }, 30_000);

  it('refuses to start below the minimum player count', async () => {
    const created = await json('/api/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ gameSlug: 'ludo' }),
    });
    const { code } = created.body.session;

    const screen = io(BASE, { transports: ['websocket'] });
    const phone = io(BASE, { transports: ['websocket'] });
    await Promise.all([waitForEvent(screen, 'connect'), waitForEvent(phone, 'connect')]);
    screen.emit('screen:join', { code, screenToken: created.body.screenToken });
    await waitFor(screen, 'session:state');

    const joined = waitFor(phone, 'you:joined');
    phone.emit('player:join', { code, name: 'Solo' });
    await joined;

    const error = waitFor(phone, 'error');
    phone.emit('game:start', { code });
    expect((await error).code).toBe('NOT_ENOUGH_PLAYERS');

    phone.emit('session:close', {});
    screen.close();
    phone.close();
  }, 15_000);

  it('rejects invalid screen payloads and unknown sockets', async () => {
    const screen = io(BASE, { transports: ['websocket'] });
    await waitForEvent(screen, 'connect');

    const bad = waitFor(screen, 'error');
    screen.emit('screen:join', { code: 123 });
    expect((await bad).code).toBe('BAD_REQUEST');

    const noSession = waitFor(screen, 'error');
    screen.emit('player:input', { input: { type: 'button', button: 'a' } });
    expect((await noSession).code).toBe('NO_SESSION');

    screen.close();
  }, 15_000);
});
