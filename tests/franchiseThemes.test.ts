import { describe, it, expect } from 'vitest';
import { FRANCHISES } from '../shared/franchises.js';
import { getFranchiseTheme } from '../client/src/lib/franchiseThemes.js';

describe('Scorecard Franchise Theme System', () => {
  it('provides distinct theme tokens for all 10 IPL franchises and a safe fallback', () => {
    const themes = FRANCHISES.map((f) => getFranchiseTheme(f.id));
    expect(themes).toHaveLength(10);

    const primaryColors = new Set(themes.map((t) => `${t.primary}:${t.accent}`));
    expect(primaryColors.size).toBe(10);

    for (const f of FRANCHISES) {
      const t = getFranchiseTheme(f.id);
      expect(t.id).toBe(f.id);
      expect(t.code).toBe(f.code);
      expect(t.name).toBe(f.name);
      expect(t.primary).toMatch(/^#/);
      expect(t.textOnDark).toMatch(/^#/);
    }

    const fallback = getFranchiseTheme('unknown-id');
    expect(fallback.code).toBe('IPL');
  });
});
