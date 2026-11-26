import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { RETURN_PARAM, safeReturnPath, withReturn } from './returnPath';

describe('return path (T-49.13)', () => {
  it('accepts wizard paths only', () => {
    expect(safeReturnPath('/abrechnung/abc-123/pruefung')).toBe('/abrechnung/abc-123/pruefung');
    for (const bad of [
      null,
      undefined,
      '',
      'https://example.org',
      '//example.org/abrechnung/a/b',
      '/objekte/p1',
      '/abrechnung/a/b/c',
      '/abrechnung/a/B',
      '/abrechnung/a b/objekt',
    ]) {
      expect(safeReturnPath(bad)).toBeUndefined();
    }
  });

  it('attaches the encoded path, or nothing if unsafe', () => {
    expect(withReturn('/objekte/p1', '/abrechnung/s1/objekt')).toBe(
      `/objekte/p1?${RETURN_PARAM}=%2Fabrechnung%2Fs1%2Fobjekt`,
    );
    expect(withReturn('/objekte/p1?x=1', '/abrechnung/s1/objekt')).toBe(
      `/objekte/p1?x=1&${RETURN_PARAM}=%2Fabrechnung%2Fs1%2Fobjekt`,
    );
    expect(withReturn('/objekte/p1', 'https://example.org')).toBe('/objekte/p1');
    expect(withReturn('/objekte/p1', undefined)).toBe('/objekte/p1');
  });

  it('round-trips through URL encoding (property)', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Za-z0-9-]{1,40}$/),
        fc.stringMatching(/^[a-z]{1,20}$/),
        (id, step) => {
          const path = `/abrechnung/${id}/${step}`;
          const query = withReturn('/objekte/p', path).split('?')[1] ?? '';
          expect(safeReturnPath(new URLSearchParams(query).get(RETURN_PARAM))).toBe(path);
        },
      ),
    );
  });
});
