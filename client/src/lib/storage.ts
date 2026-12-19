const HOST_KEY = 'consoul.screens';
const PLAYER_KEY = 'consoul.players';
const NAME_KEY = 'consoul.name';

type Dict = Record<string, string>;

function read(key: string): Dict {
  try {
    const raw = sessionStorage.getItem(key) || localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Dict) : {};
  } catch {
    return {};
  }
}

function write(key: string, value: Dict) {
  const json = JSON.stringify(value);
  sessionStorage.setItem(key, json);
  try {
    localStorage.setItem(key, json);
  } catch {
    /* private mode */
  }
}

/** Display key for /play. It only authorises rendering, never room control. */
export const screens = {
  get(code: string): string | null {
    return read(HOST_KEY)[code] ?? null;
  },
  set(code: string, token: string) {
    const all = read(HOST_KEY);
    all[code] = token;
    write(HOST_KEY, all);
  },
  remove(code: string) {
    const all = read(HOST_KEY);
    delete all[code];
    write(HOST_KEY, all);
  },
};

export const players = {
  get(code: string): { token: string; playerId: string } | null {
    const raw = read(PLAYER_KEY)[code];
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },
  set(code: string, value: { token: string; playerId: string }) {
    const all = read(PLAYER_KEY);
    all[code] = JSON.stringify(value);
    write(PLAYER_KEY, all);
  },
  remove(code: string) {
    const all = read(PLAYER_KEY);
    delete all[code];
    write(PLAYER_KEY, all);
  },
};

export function rememberedName(): string {
  return localStorage.getItem(NAME_KEY) || '';
}

export function rememberName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* ignore */
  }
}
