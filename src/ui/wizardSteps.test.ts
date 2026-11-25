import { describe, expect, it } from 'vitest';
import { stepIndex, WIZARD_STEPS } from './wizardSteps';

describe('wizard steps', () => {
  it('has the eight SPEC steps with unique URL-safe slugs', () => {
    expect(WIZARD_STEPS).toHaveLength(8);
    const slugs = WIZARD_STEPS.map((s) => s.slug);
    expect(new Set(slugs).size).toBe(8);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z]+$/);
  });

  it('finds steps by slug, -1 for unknown', () => {
    expect(stepIndex('objekt')).toBe(0);
    expect(stepIndex('pdf')).toBe(7);
    expect(stepIndex('gibtsnicht')).toBe(-1);
    expect(stepIndex(undefined)).toBe(-1);
  });
});
