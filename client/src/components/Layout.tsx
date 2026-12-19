import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Logo } from './Logo';
import { useEffect, useState } from 'react';

const links = [
  { to: '/', label: 'Home' },
  { to: '/games', label: 'Games' },
  { to: '/play', label: 'Console' },
];

export function Layout() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div className="screen">
      <header
        className={`sticky top-0 z-40 transition-colors duration-300 ${
          scrolled ? 'border-b border-white/[0.06] bg-ink-950/85 backdrop-blur-xl' : 'bg-transparent'
        }`}
      >
        <div className="shell flex h-[72px] items-center justify-between">
          <Link to="/" aria-label="consoul home" className="transition hover:opacity-90">
            <Logo />
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  `rounded-full px-4 py-2 text-sm font-semibold transition ${
                    isActive ? 'text-paper' : 'text-muted hover:text-paper'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link to="/controller" className="btn-ghost hidden !py-2.5 !px-5 text-sm sm:inline-flex">
              Use my phone
            </Link>
            <Link to="/play" className="btn-primary !py-2.5 !px-5 text-sm">
              Play now
            </Link>
            <button
              type="button"
              aria-label="Menu"
              onClick={() => setOpen((v) => !v)}
              className="ml-1 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 text-paper md:hidden"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                {open ? (
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {open && (
          <div className="border-t border-white/[0.06] bg-ink-950/95 px-5 pb-5 pt-2 backdrop-blur-xl md:hidden">
            <div className="flex flex-col gap-1">
              {links.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.to === '/'}
                  className={({ isActive }) =>
                    `rounded-xl px-3 py-3 text-base font-semibold ${
                      isActive ? 'bg-white/[0.05] text-paper' : 'text-muted'
                    }`
                  }
                >
                  {link.label}
                </NavLink>
              ))}
              <NavLink to="/controller" className="rounded-xl px-3 py-3 text-base font-semibold text-muted">
                Use my phone
              </NavLink>
              <NavLink to="/admin" className="rounded-xl px-3 py-3 text-base font-semibold text-muted">
                Admin
              </NavLink>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-24 border-t border-white/[0.06] bg-ink-950">
        <div className="shell flex flex-col gap-8 py-12 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <Logo size={28} />
            <p className="mt-4 text-sm leading-relaxed text-muted">
              Your phone is the controller. Your screen is the console. No installs, no cables —
              just a code and the people in the room.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-x-14 gap-y-8 sm:grid-cols-3">
            <FooterCol
              title="Play"
              items={[
                { label: 'All games', to: '/games' },
                { label: 'Start a console', to: '/play' },
                { label: 'Join with phone', to: '/controller' },
              ]}
            />
            <FooterCol
              title="Platform"
              items={[
                { label: 'Admin', to: '/admin' },
                { label: 'Add a game', to: '/docs#games' },
                { label: 'Architecture', to: '/docs#architecture' },
              ]}
            />
            <FooterCol
              title="Info"
              items={[
                { label: 'Docs', to: '/docs' },
                { label: 'Status', to: '/api/health' },
              ]}
            />
          </div>
        </div>
        <div className="shell flex flex-col gap-2 border-t border-white/[0.05] py-6 text-xs text-white/35 sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} consoul. An original local-multiplayer platform.</span>
          <span>Built for phones, screens and the people between them.</span>
        </div>
      </footer>
    </div>
  );
}

function FooterCol({ title, items }: { title: string; items: Array<{ label: string; to: string }> }) {
  return (
    <div>
      <p className="font-display text-xs font-black uppercase tracking-[0.2em] text-white/40">{title}</p>
      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li key={item.label}>
            <Link to={item.to} className="text-sm text-muted transition hover:text-accent">
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
