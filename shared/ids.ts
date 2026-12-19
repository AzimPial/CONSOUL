import type { PlayerColor } from './types';

/** Human friendly palette assigned to seats in order. */
export const PLAYER_COLORS: PlayerColor[] = [
  { key: 'red', name: 'Red', hex: '#FF4D5E' },
  { key: 'green', name: 'Green', hex: '#22E07A' },
  { key: 'blue', name: 'Blue', hex: '#4D8DFF' },
  { key: 'yellow', name: 'Yellow', hex: '#FFC53D' },
  { key: 'pink', name: 'Pink', hex: '#FF6FD8' },
  { key: 'cyan', name: 'Cyan', hex: '#3DE0E8' },
];

export function colorForSeat(seat: number): PlayerColor {
  const index = ((seat % PLAYER_COLORS.length) + PLAYER_COLORS.length) % PLAYER_COLORS.length;
  return PLAYER_COLORS[index];
}

export function formatCode(code: string): string {
  const clean = code.replace(/\s+/g, '');
  if (clean.length <= 3) return clean;
  if (clean.length === 6) return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
}

export function normalizeCode(input: string): string {
  return input.replace(/[^0-9]/g, '').slice(0, 9);
}

export function isCodeComplete(input: string): boolean {
  const c = normalizeCode(input);
  return c.length === 6 || c.length === 9;
}

export const ADJECTIVES = [
  'Turbo',
  'Neon',
  'Cosmic',
  'Pixel',
  'Lucky',
  'Wild',
  'Hyper',
  'Retro',
  'Mega',
  'Sneaky',
];

export const NOUNS = [
  'Pickle',
  'Falcon',
  'Comet',
  'Panda',
  'Gizmo',
  'Wizard',
  'Rocket',
  'Noodle',
  'Tiger',
  'Ghost',
];

export function randomName(): string {
  const a = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const n = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  return `${a}${n}`;
}
