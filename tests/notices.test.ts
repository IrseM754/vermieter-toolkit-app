import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** T-54.25: the shipped notices file must cover every direct runtime dependency and the font. */
describe('third-party notices', () => {
  const notices = readFileSync('public/THIRD_PARTY_NOTICES.txt', 'utf8');
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
    dependencies: Record<string, string>;
  };

  it('lists every runtime dependency (run `npm run notices` after changing dependencies)', () => {
    for (const name of Object.keys(pkg.dependencies)) {
      expect(notices, name).toContain(`\n- ${name} `);
    }
  });

  it('includes the Roboto font licence and the service-worker runtime', () => {
    expect(notices).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(notices).toContain('- workbox-precaching ');
  });
});
