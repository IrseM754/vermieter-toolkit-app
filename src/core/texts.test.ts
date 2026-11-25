import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DISCLAIMER } from './texts';

describe('DISCLAIMER', () => {
  it('matches docs/SPEC.md §6 word for word', () => {
    const spec = readFileSync(resolve(__dirname, '../../docs/SPEC.md'), 'utf8');
    const section = spec.split('## 6.')[1]?.split('## 7.')[0] ?? '';
    const quoted = /"([^"]+)"/s.exec(section)?.[1]?.replace(/\s+/g, ' ');
    expect(quoted).toBe(DISCLAIMER);
  });
});
