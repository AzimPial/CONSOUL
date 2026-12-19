import type { NavigateFunction } from 'react-router-dom';
import { api } from './api';
import { screens } from './storage';

/**
 * Creates a real session on the server, remembers this display's key, then
 * opens the TV page. The first phone to join will own the room.
 */
export async function startConsole(gameSlug: string, navigate: NavigateFunction) {
  const res = await api.createSession(gameSlug);
  screens.set(res.session.code, res.screenToken);
  navigate(`/play/${res.session.code}`);
  return res;
}
