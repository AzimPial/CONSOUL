import { describe, expect, it } from 'vitest';
import {
  PLAYER_COLORS,
  colorForSeat,
  formatCode,
  isCodeComplete,
  normalizeCode,
  randomName,
} from '@shared/ids';

describe('join codes', () => {
  it('groups six digit codes as 3 + 3', () => {
    expect(formatCode('342078')).toBe('342 078');
    expect(formatCode('342 078')).toBe('342 078');
  });

  it('handles shorter and padded input without throwing', () => {
    expect(formatCode('12')).toBe('12');
    expect(formatCode('')).toBe('');
    expect(formatCode('123456789')).toBe('123 456 789');
  });

  it('strips everything that is not a digit', () => {
    expect(normalizeCode(' 34a-20 78 ')).toBe('342078');
    expect(normalizeCode('abc')).toBe('');
    expect(normalizeCode('1234567890123')).toBe('123456789');
  });

  it('treats 6 and 9 digit codes as complete only', () => {
    expect(isCodeComplete('342 078')).toBe(true);
    expect(isCodeComplete('342078123')).toBe(true);
    expect(isCodeComplete('34207')).toBe(false);
    expect(isCodeComplete('3420781')).toBe(false);
  });
});

describe('player colours', () => {
  it('assigns the palette in seat order and wraps around', () => {
    expect(colorForSeat(0)).toBe(PLAYER_COLORS[0]);
    expect(colorForSeat(3)).toBe(PLAYER_COLORS[3]);
    expect(colorForSeat(PLAYER_COLORS.length)).toBe(PLAYER_COLORS[0]);
  });

  it('never returns undefined for negative or huge seats', () => {
    expect(PLAYER_COLORS).toContain(colorForSeat(-1));
    expect(PLAYER_COLORS).toContain(colorForSeat(999));
  });
});

describe('randomName', () => {
  it('builds a readable two-part nickname', () => {
    for (let i = 0; i < 50; i += 1) {
      const name = randomName();
      expect(name).toMatch(/^[A-Z][a-z]+[A-Z][a-z]+$/);
      expect(name.length).toBeLessThanOrEqual(18);
    }
  });
});
