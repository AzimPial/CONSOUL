import { Link } from 'react-router-dom';
import { MarkOnly } from '../components/Logo';

export function NotFoundPage() {
  return (
    <div className="shell flex min-h-[70vh] flex-col items-center justify-center text-center">
      <MarkOnly size={54} />
      <p className="eyebrow mt-6">404</p>
      <h1 className="h1 mt-3 text-4xl">This screen is off</h1>
      <p className="mt-3 max-w-sm text-sm text-muted">
        The page you were looking for isn&apos;t part of the console. Try the library or start a
        fresh session.
      </p>
      <div className="mt-7 flex gap-3">
        <Link to="/" className="btn-primary">
          Back home
        </Link>
        <Link to="/games" className="btn-ghost">
          Browse games
        </Link>
      </div>
    </div>
  );
}
