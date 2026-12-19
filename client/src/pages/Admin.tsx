import { useEffect, useState } from 'react';
import type { AdminStats, Game, GameCategory } from '@shared/types';
import { api } from '../lib/api';
import { Logo } from '../components/Logo';
import { Spinner } from '../components/Feedback';

type Tab = 'overview' | 'games' | 'categories' | 'sessions';

export function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .adminSession()
      .then((r) => setAuthed(r.authenticated))
      .catch(() => setAuthed(false));
  }, []);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.adminLogin(password);
      setAuthed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setBusy(false);
    }
  }

  if (authed === null) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner size={30} className="text-accent" />
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="shell flex min-h-[80vh] items-center justify-center py-16">
        <form onSubmit={login} className="card w-full max-w-md p-8">
          <Logo size={30} />
          <h1 className="h2 mt-6">Admin dashboard</h1>
          <p className="mt-2 text-sm text-muted">
            Manage games, categories and live sessions. Password is set with{' '}
            <code className="text-accent">ADMIN_PASSWORD</code>.
          </p>
          <label className="mt-6 block text-[11px] font-black uppercase tracking-[0.2em] text-white/40">
            Password
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input mt-2"
            placeholder="••••••••"
            autoComplete="current-password"
          />
          {error && <p className="mt-3 text-sm text-danger">{error}</p>}
          <button type="submit" className="btn-primary mt-5 w-full" disabled={busy}>
            {busy ? <Spinner size={18} /> : null}
            Sign in
          </button>
          <p className="mt-4 text-xs text-white/25">
            Default local password: <code>consoul-admin</code> — change it in <code>.env</code>.
          </p>
        </form>
      </div>
    );
  }

  return <Dashboard onLogout={() => setAuthed(false)} />;
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');

  return (
    <div className="shell py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Operations</p>
          <h1 className="h2 mt-2">Admin dashboard</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await api.adminLogout();
              onLogout();
            }}
            className="btn-ghost !py-2.5 text-sm"
          >
            Sign out
          </button>
        </div>
      </div>

      <div className="mt-7 flex flex-wrap gap-2 border-b border-white/[0.06] pb-3">
        {(
          [
            ['overview', 'Overview'],
            ['games', 'Games'],
            ['categories', 'Categories'],
            ['sessions', 'Live sessions'],
          ] as Array<[Tab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === key ? 'bg-accent text-ink-950' : 'text-muted hover:bg-white/5 hover:text-paper'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-7">
        {tab === 'overview' && <Overview />}
        {tab === 'games' && <GamesPanel />}
        {tab === 'categories' && <CategoriesPanel />}
        {tab === 'sessions' && <SessionsPanel />}
      </div>
    </div>
  );
}

function Overview() {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.adminStats>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    api
      .adminStats()
      .then(setData)
      .catch((e) => setError(e.message));
  };
  useEffect(load, []);

  if (error) return <p className="text-sm text-danger">{error}</p>;
  if (!data) return <Spinner className="text-accent" />;

  const s: AdminStats = data.stats;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Live sessions" value={s.activeSessions} />
        <Stat label="Connected players" value={s.connectedPlayers} />
        <Stat label="Games available" value={s.gamesAvailable} />
        <Stat label="Sessions all time" value={s.totalSessions} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel">
          <div className="flex items-center justify-between">
            <p className="h3">Top games</p>
            <span className="text-xs text-white/30">{s.totalPlays} plays</span>
          </div>
          <ul className="mt-4 space-y-2">
            {s.topGames.length === 0 && <p className="text-sm text-muted">No plays recorded yet.</p>}
            {s.topGames.map((g) => (
              <li key={g.gameId} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-4 py-2.5">
                <span className="text-sm">{g.title}</span>
                <span className="font-display font-black text-accent">{g.plays}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="panel">
          <p className="h3">Recent sessions</p>
          <ul className="mt-4 space-y-2">
            {s.recentSessions.length === 0 && (
              <p className="text-sm text-muted">Finish a round to see history here.</p>
            )}
            {s.recentSessions.map((row) => (
              <li
                key={`${row.code}-${row.endedAt}`}
                className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.03] px-4 py-2.5"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm">{row.gameTitle}</span>
                  <span className="text-[11px] text-white/35">
                    {row.code} · {row.players} players · {Math.round(row.durationMs / 1000)}s
                  </span>
                </span>
                <span className="flex-shrink-0 text-[11px] text-white/35">
                  {new Date(row.endedAt).toLocaleTimeString()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="panel">
      <p className="text-[11px] font-black uppercase tracking-[0.18em] text-white/35">{label}</p>
      <p className="mt-2 font-display text-4xl font-black text-accent">{value}</p>
    </div>
  );
}

function GamesPanel() {
  const [games, setGames] = useState<Game[]>([]);
  const [categories, setCategories] = useState<GameCategory[]>([]);
  const [editing, setEditing] = useState<Partial<Game> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [g, c] = await Promise.all([api.adminGames(), api.adminCategories()]);
      setGames(g.games);
      setCategories(c.categories);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load games.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  async function toggle(game: Game, key: 'featured' | 'available') {
    try {
      const res = await api.adminUpdateGame(game.id, { [key]: !game[key] });
      setGames((prev) => prev.map((g) => (g.id === game.id ? res.game : g)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed.');
    }
  }

  async function remove(game: Game) {
    if (!confirm(`Delete ${game.title}? This removes it from the database (game files stay on disk).`)) return;
    try {
      await api.adminDeleteGame(game.id);
      setGames((prev) => prev.filter((g) => g.id !== game.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed.');
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-2xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</div>
      )}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">{games.length} games in the registry</p>
        <button
          type="button"
          onClick={() =>
            setEditing({
              minPlayers: 1,
              maxPlayers: 4,
              orientation: 'landscape',
              controllerType: 'custom',
              accent: '#08F78F',
              featured: false,
              available: true,
              categorySlug: categories[0]?.slug ?? 'party',
            })
          }
          className="btn-primary !py-2.5 text-sm"
        >
          New game
        </button>
      </div>

      {loading ? (
        <Spinner className="text-accent" />
      ) : (
        <div className="overflow-x-auto rounded-card border border-white/[0.07]">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="bg-white/[0.03] text-[11px] uppercase tracking-wider text-white/35">
              <tr>
                <th className="px-4 py-3">Game</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Players</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Featured</th>
                <th className="px-4 py-3">Available</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {games.map((game) => (
                <tr key={game.id} className="border-t border-white/[0.05]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <img src={game.cover} alt="" className="h-9 w-14 rounded-md object-cover" />
                      <div>
                        <p className="font-semibold">{game.title}</p>
                        <p className="text-[11px] text-white/35">{game.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted">{game.categoryName}</td>
                  <td className="px-4 py-3 text-muted">
                    {game.minPlayers}–{game.maxPlayers}
                  </td>
                  <td className="px-4 py-3 text-muted">{game.source}</td>
                  <td className="px-4 py-3">
                    <Toggle on={game.featured} onClick={() => toggle(game, 'featured')} />
                  </td>
                  <td className="px-4 py-3">
                    <Toggle on={game.available} onClick={() => toggle(game, 'available')} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" className="btn-quiet !px-2 text-xs" onClick={() => setEditing(game)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn-quiet !px-2 text-xs !text-danger"
                      onClick={() => remove(game)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <GameEditor
          initial={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative h-6 w-11 rounded-full transition ${on ? 'bg-accent' : 'bg-white/15'}`}
      aria-pressed={on}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-ink-950 transition ${on ? 'left-[22px]' : 'left-0.5'}`}
      />
    </button>
  );
}

function GameEditor({
  initial,
  categories,
  onClose,
  onSaved,
}: {
  initial: Partial<Game>;
  categories: GameCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = !initial.createdAt;
  const [form, setForm] = useState({
    id: initial.id ?? '',
    slug: initial.slug ?? '',
    title: initial.title ?? '',
    tagline: initial.tagline ?? '',
    description: initial.description ?? '',
    categorySlug: initial.categorySlug ?? categories[0]?.slug ?? 'party',
    minPlayers: initial.minPlayers ?? 1,
    maxPlayers: initial.maxPlayers ?? 4,
    orientation: initial.orientation ?? 'landscape',
    controllerType: initial.controllerType ?? 'custom',
    cover: initial.cover ?? '',
    hero: initial.hero ?? '',
    accent: initial.accent ?? '#08F78F',
    featured: initial.featured ?? false,
    available: initial.available ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof typeof form, value: unknown) => setForm((f) => ({ ...f, [key]: value }));

  async function upload(file: File, field: 'cover' | 'hero') {
    try {
      const res = await api.adminUpload(file);
      set(field, res.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (isNew) {
        if (!form.id || !form.slug) throw new Error('id and slug are required.');
        await api.adminCreateGame(form as any);
      } else {
        await api.adminUpdateGame(initial.id as string, form);
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-950/80 p-4 backdrop-blur sm:p-8">
      <form onSubmit={submit} className="card my-4 w-full max-w-2xl p-6 sm:p-8">
        <div className="flex items-center justify-between">
          <p className="h3">{isNew ? 'Add a game' : `Edit ${initial.title}`}</p>
          <button type="button" onClick={onClose} className="btn-quiet !px-2" aria-label="Close">
            ✕
          </button>
        </div>

        <p className="mt-2 text-xs text-muted">
          Admin entries point at a game folder with the same id. Add
          <code className="mx-1 text-accent">/games/{'{id}'}/screen.html</code> to make it playable.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="ID" hint="lowercase-dashes">
            <input
              value={form.id}
              onChange={(e) => {
                set('id', e.target.value);
                if (isNew) set('slug', e.target.value);
              }}
              disabled={!isNew}
              className="input !py-2.5 !text-base disabled:opacity-50"
              placeholder="my-game"
            />
          </Field>
          <Field label="Slug">
            <input
              value={form.slug}
              onChange={(e) => set('slug', e.target.value)}
              disabled={!isNew}
              className="input !py-2.5 !text-base disabled:opacity-50"
              placeholder="my-game"
            />
          </Field>
          <Field label="Title">
            <input value={form.title} onChange={(e) => set('title', e.target.value)} className="input !py-2.5 !text-base" />
          </Field>
          <Field label="Tagline">
            <input value={form.tagline} onChange={(e) => set('tagline', e.target.value)} className="input !py-2.5 !text-base" />
          </Field>
          <Field label="Category">
            <select
              value={form.categorySlug}
              onChange={(e) => set('categorySlug', e.target.value)}
              className="input !py-2.5 !text-base"
            >
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Controller">
            <select
              value={form.controllerType}
              onChange={(e) => set('controllerType', e.target.value)}
              className="input !py-2.5 !text-base"
            >
              {['custom', 'dpad', 'steering', 'quiz', 'party'].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Min players">
            <input
              type="number"
              min={1}
              max={16}
              value={form.minPlayers}
              onChange={(e) => set('minPlayers', Number(e.target.value))}
              className="input !py-2.5 !text-base"
            />
          </Field>
          <Field label="Max players">
            <input
              type="number"
              min={1}
              max={16}
              value={form.maxPlayers}
              onChange={(e) => set('maxPlayers', Number(e.target.value))}
              className="input !py-2.5 !text-base"
            />
          </Field>
          <Field label="Orientation">
            <select
              value={form.orientation}
              onChange={(e) => set('orientation', e.target.value)}
              className="input !py-2.5 !text-base"
            >
              {['landscape', 'portrait', 'any'].map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Accent">
            <input value={form.accent} onChange={(e) => set('accent', e.target.value)} className="input !py-2.5 !text-base" />
          </Field>
          <Field label="Cover URL">
            <input value={form.cover} onChange={(e) => set('cover', e.target.value)} className="input !py-2.5 !text-base" placeholder="/games/my-game/cover.svg" />
          </Field>
          <Field label="Hero URL">
            <input value={form.hero} onChange={(e) => set('hero', e.target.value)} className="input !py-2.5 !text-base" placeholder="/games/my-game/hero.svg" />
          </Field>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="flex items-center justify-between rounded-xl border border-white/10 px-4 py-3 text-sm">
            Cover upload
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="text-xs"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0], 'cover')}
            />
          </label>
          <label className="flex items-center justify-between rounded-xl border border-white/10 px-4 py-3 text-sm">
            Hero upload
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="text-xs"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0], 'hero')}
            />
          </label>
        </div>

        <Field label="Description" className="mt-4">
          <textarea
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            rows={3}
            className="input !py-2.5 !text-base"
          />
        </Field>

        <div className="mt-4 flex flex-wrap gap-5 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.featured} onChange={(e) => set('featured', e.target.checked)} />
            Featured
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.available} onChange={(e) => set('available', e.target.checked)} />
            Available
          </label>
        </div>

        {error && <p className="mt-4 text-sm text-danger">{error}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-ghost !py-2.5 text-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary !py-2.5 text-sm" disabled={busy}>
            {busy ? <Spinner size={16} /> : null}
            {isNew ? 'Create game' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({
  label,
  hint,
  className = '',
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 flex items-baseline justify-between text-[11px] font-black uppercase tracking-[0.16em] text-white/40">
        {label}
        {hint && <span className="normal-case tracking-normal text-white/20">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function CategoriesPanel() {
  const [categories, setCategories] = useState<GameCategory[]>([]);
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api
      .adminCategories()
      .then((r) => setCategories(r.categories))
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!slug || !name) return;
    try {
      await api.adminCreateCategory(slug, name);
      setSlug('');
      setName('');
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add.');
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div className="panel">
        <p className="h3">Categories</p>
        <ul className="mt-4 space-y-2">
          {categories.map((c) => (
            <li key={c.slug} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-4 py-2.5">
              <span>
                <span className="font-semibold">{c.name}</span>
                <span className="ml-2 text-xs text-white/35">{c.slug}</span>
              </span>
              <button
                type="button"
                className="btn-quiet !px-2 text-xs !text-danger"
                onClick={async () => {
                  await api.adminDeleteCategory(c.slug);
                  void load();
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      </div>

      <form onSubmit={add} className="panel h-fit">
        <p className="h3">Add a category</p>
        <Field label="Slug" className="mt-4">
          <input value={slug} onChange={(e) => setSlug(e.target.value)} className="input !py-2.5 !text-base" placeholder="word-games" />
        </Field>
        <Field label="Name" className="mt-3">
          <input value={name} onChange={(e) => setName(e.target.value)} className="input !py-2.5 !text-base" placeholder="Word games" />
        </Field>
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
        <button type="submit" className="btn-primary mt-4 w-full !py-2.5 text-sm">
          Add category
        </button>
      </form>
    </div>
  );
}

function SessionsPanel() {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.adminStats>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () =>
      api
        .adminStats()
        .then(setData)
        .catch((e) => setError(e.message));
    void load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, []);

  if (error) return <p className="text-sm text-danger">{error}</p>;
  if (!data) return <Spinner className="text-accent" />;

  return (
    <div className="space-y-3">
      {data.liveSessions.length === 0 && (
        <div className="panel text-sm text-muted">No live sessions. Start a console to see one here.</div>
      )}
      {data.liveSessions.map((s) => (
        <div key={s.id} className="panel flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-lg font-black code-digits">{s.code}</p>
            <p className="text-xs text-white/35">
              {s.gameId} · {s.players.length} players · {s.status}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {s.players.map((p) => (
              <span
                key={p.seat}
                className={`rounded-full px-3 py-1 text-xs ${
                  p.connected ? 'bg-accent/10 text-accent' : 'bg-warn/10 text-warn'
                }`}
              >
                {p.name}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
