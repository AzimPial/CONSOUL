import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { config } from './config';
import { createLogger } from './logger';
import { gamesRouter } from './routes/games';
import { sessionsRouter } from './routes/sessions';
import { adminRouter } from './routes/admin';
import { attachSockets } from './sockets';
import { scanGames } from './games/registry';
import { rateLimit } from './rateLimit';

const log = createLogger('http');

function lanAddress(): string {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return 'localhost';
}

const app = express();
const server = http.createServer(app);

export const io = new Server(server, {
  cors: { origin: config.corsOrigins, credentials: true },
  maxHttpBufferSize: 64 * 1024,
  pingInterval: 20_000,
  pingTimeout: 25_000,
});

app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: '256kb' }));

/* ── static assets ─────────────────────────────────────────────── */

app.use(
  '/games',
  express.static(config.gamesDir, {
    setHeaders(res) {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.setHeader('Cache-Control', 'no-cache');
    },
  }),
);

app.use(
  '/sdk',
  express.static(config.sdkDir, {
    setHeaders(res) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-cache');
    },
  }),
);

fs.mkdirSync(config.uploadsDir, { recursive: true });
app.use(
  '/uploads',
  express.static(config.uploadsDir, {
    maxAge: '7d',
    fallthrough: true,
    setHeaders(res) {
      // Uploads are user content. Never let a browser sniff one into HTML/JS.
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    },
  }),
);

/* ── API ──────────────────────────────────────────────────────── */

app.use(
  '/api',
  rateLimit({
    scope: 'api',
    windowMs: 60_000,
    max: 600,
    message: 'Too many API requests. Give it a second.',
  }),
);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, name: 'consoul', time: new Date().toISOString() });
});

/**
 * Tells the browser which base URL phones should use to join.
 * Locally this is the LAN address so a phone on the same Wi-Fi can connect.
 */
app.get('/api/config', (_req, res) => {
  res.json({
    publicUrl: config.publicUrl || `http://${lanAddress()}:${config.isProd ? config.port : 5173}`,
    lanAddress: lanAddress(),
    adminEnabled: true,
  });
});

app.use('/api/games', gamesRouter);
app.use('/api/sessions', sessionsRouter);
app.use('/api/admin', adminRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'NOT_FOUND', message: 'Unknown API route.' });
});

// Centralised error handling (including multer limits).
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    log.error('request failed', err.message);
    const known = err as Error & { status?: number; code?: string };
    const status =
      known.status ||
      (known.name === 'MulterError'
        ? known.code === 'LIMIT_FILE_SIZE'
          ? 413
          : 400
        : 500);
    res.status(status).json({
      error: status === 500 ? 'SERVER_ERROR' : 'BAD_REQUEST',
      message: err.message || 'Unexpected error.',
    });
  },
);

/* ── client (production build) ────────────────────────────────── */

if (fs.existsSync(config.clientDist)) {
  app.use(express.static(config.clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(config.clientDist, 'index.html'));
  });
}

/* ── boot ─────────────────────────────────────────────────────── */

const games = scanGames();
log.info(`game registry ready — ${games.length} game(s) installed`);

attachSockets(io);

server.listen(config.port, () => {
  const shown = config.publicUrl || `http://localhost:${config.port}`;
  log.info(`consoul server listening on ${shown}`);
  log.info(`admin password: ${config.isProd ? 'set via ADMIN_PASSWORD' : config.adminPassword}`);
});
