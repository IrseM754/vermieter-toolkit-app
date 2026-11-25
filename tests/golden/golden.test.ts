/**
 * Golden tests (CLAUDE.md §5).
 * - Expected values in tests/golden/*.json come from the independent reference implementation.
 * - Core (src/core) must reproduce them exactly.
 * - The reference must still reproduce them too (guards against accidental reference edits).
 * Regenerate expected values only deliberately:  UPDATE_GOLDEN=1 npx vitest run tests/golden
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { statementInputSchema } from '../../src/core/domain';
import { computeStatement } from '../../src/core/statement';
import { referenceStatement, type RefResult } from '../reference/reference';
import { GOLDEN_CASES, type GoldenCaseInput } from './cases';

interface GoldenFile extends GoldenCaseInput {
  verifiedByHuman: boolean;
  expected: RefResult;
}

const fileFor = (name: string) => resolve(__dirname, `${name}.json`);

function coreResult(input: GoldenCaseInput['input']): RefResult {
  const result = computeStatement(statementInputSchema.parse(input));
  if (!result.ok) throw new Error(`core reported problems: ${JSON.stringify(result.problems)}`);
  return {
    tenancies: result.tenancies.map((t) => ({
      tenancyId: t.tenancy.id,
      lines: Object.fromEntries(t.lines.map((l) => [l.costItemId, l.share as number])),
      totalShare: t.totalShare,
      advances: t.advances.credited,
      balance: t.balance,
    })),
    landlordTotal: result.landlordTotal,
  };
}

if (process.env.UPDATE_GOLDEN === '1') {
  for (const c of GOLDEN_CASES) {
    const path = fileFor(c.name);
    const previous = existsSync(path)
      ? (JSON.parse(readFileSync(path, 'utf8')) as GoldenFile)
      : undefined;
    const file: GoldenFile = {
      ...c,
      // Keep a human verification only if the expected values did not change.
      verifiedByHuman: false,
      expected: referenceStatement(c.input),
    };
    if (previous && JSON.stringify(previous.expected) === JSON.stringify(file.expected)) {
      file.verifiedByHuman = previous.verifiedByHuman;
    }
    writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
  }
}

describe('golden cases', () => {
  it('there are exactly the expected golden files', () => {
    expect(GOLDEN_CASES.length).toBe(10);
    for (const c of GOLDEN_CASES) expect(existsSync(fileFor(c.name))).toBe(true);
  });

  for (const c of GOLDEN_CASES) {
    describe(c.name, () => {
      const file = JSON.parse(readFileSync(fileFor(c.name), 'utf8')) as GoldenFile;

      it('the stored input matches cases.ts', () => {
        expect(file.input).toEqual(c.input);
      });

      it('the reference implementation reproduces the expected values', () => {
        expect(referenceStatement(file.input)).toEqual(file.expected);
      });

      it('core reproduces the expected values', () => {
        expect(coreResult(file.input)).toEqual(file.expected);
      });

      it('money is conserved: tenants + landlord = all costs', () => {
        const allCosts = file.input.costItems.reduce((s, i) => s + i.amount, 0);
        const tenants = file.expected.tenancies.reduce((s, t) => s + t.totalShare, 0);
        expect(tenants + file.expected.landlordTotal).toBe(allCosts);
      });
    });
  }
});
