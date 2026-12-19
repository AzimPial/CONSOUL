import type { Game, Session, SessionPlayer, SessionSnapshot } from '@shared/types';

const BASE = '';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isForm = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
    ...init,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message = data?.message || `Request failed (${res.status})`;
    const error = new Error(message) as Error & { code?: string; status?: number };
    error.code = data?.error;
    error.status = res.status;
    throw error;
  }
  return data as T;
}

export const api = {
  async games(params: { category?: string; q?: string; players?: number } = {}) {
    const search = new URLSearchParams();
    if (params.category && params.category !== 'all') search.set('category', params.category);
    if (params.q) search.set('q', params.q);
    if (params.players) search.set('players', String(params.players));
    const qs = search.toString();
    return request<{ games: Game[] }>(`/api/games${qs ? `?${qs}` : ''}`);
  },
  async categories() {
    return request<{ categories: Array<{ slug: string; name: string; sort: number }> }>(
      '/api/games/categories',
    );
  },
  async game(slug: string) {
    return request<{ game: Game }>(`/api/games/${encodeURIComponent(slug)}`);
  },
  async createSession(gameSlug: string) {
    return request<{
      session: Session;
      game: Game;
      screenToken: string;
      joinUrl: string;
    }>('/api/sessions', { method: 'POST', body: JSON.stringify({ gameSlug }) });
  },
  async session(code: string) {
    return request<{ session: Session; game: Game; players: SessionPlayer[] }>(
      `/api/sessions/${encodeURIComponent(code)}`,
    );
  },
  async config() {
    return request<{ publicUrl: string; lanAddress: string; adminEnabled: boolean }>('/api/config');
  },
  async adminLogin(password: string) {
    return request<{ ok: boolean }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },
  async adminLogout() {
    return request<{ ok: boolean }>('/api/admin/logout', { method: 'POST' });
  },
  async adminSession() {
    return request<{ authenticated: boolean }>('/api/admin/session');
  },
  async adminStats() {
    return request<{
      stats: import('@shared/types').AdminStats;
      liveSessions: Array<{
        id: string;
        code: string;
        gameId: string;
        status: string;
        players: Array<{ name: string; seat: number; connected: boolean }>;
      }>;
    }>('/api/admin/stats');
  },
  async adminGames() {
    return request<{ games: Game[] }>('/api/admin/games');
  },
  async adminCreateGame(payload: Partial<Game> & { id: string; slug: string; title: string }) {
    return request<{ game: Game }>('/api/admin/games', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async adminUpdateGame(id: string, payload: Partial<Game>) {
    return request<{ game: Game }>(`/api/admin/games/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  async adminDeleteGame(id: string) {
    return request<{ ok: boolean }>(`/api/admin/games/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
  async adminCategories() {
    return request<{ categories: Array<{ slug: string; name: string; sort: number }> }>(
      '/api/admin/categories',
    );
  },
  async adminCreateCategory(slug: string, name: string, sort = 100) {
    return request<{ category: { slug: string; name: string } }>('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ slug, name, sort }),
    });
  },
  async adminDeleteCategory(slug: string) {
    return request<{ ok: boolean }>(`/api/admin/categories/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    });
  },
  async adminUpload(file: File) {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch('/api/admin/uploads', {
      method: 'POST',
      body: form,
      credentials: 'include',
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.message || 'Upload failed');
    return data as { url: string };
  },
};

export type { SessionSnapshot };
