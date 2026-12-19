import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Runs before every test file. The server reads config at import time, so
 * point it at a throwaway SQLite database before any module is loaded.
 */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'consoul-test-'));

process.env.NODE_ENV = 'test';
process.env.DB_PATH = path.join(dir, 'consoul.db');
process.env.ADMIN_PASSWORD = 'test-admin';
process.env.SESSION_SECRET = 'test-secret';
delete process.env.PUBLIC_URL;

process.on('exit', () => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
});
