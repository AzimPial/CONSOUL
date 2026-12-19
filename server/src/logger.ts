type Level = 'info' | 'warn' | 'error' | 'debug';

const colors: Record<Level, string> = {
  info: '\x1b[36m',
  warn: '\x1b[33m',
  error: '\x1b[31m',
  debug: '\x1b[90m',
};

function stamp() {
  return new Date().toISOString().slice(11, 19);
}

function log(level: Level, scope: string, message: string, extra?: unknown) {
  const line = `${colors[level]}${level.toUpperCase().padEnd(5)}\x1b[0m \x1b[90m${stamp()}\x1b[0m \x1b[1m${scope}\x1b[0m ${message}`;
  if (level === 'error') console.error(line, extra ?? '');
  else console.log(line, extra ?? '');
}

export function createLogger(scope: string) {
  return {
    info: (m: string, e?: unknown) => log('info', scope, m, e),
    warn: (m: string, e?: unknown) => log('warn', scope, m, e),
    error: (m: string, e?: unknown) => log('error', scope, m, e),
    debug: (m: string, e?: unknown) => {
      if (process.env.DEBUG) log('debug', scope, m, e);
    },
  };
}

export const logger = createLogger('consoul');
