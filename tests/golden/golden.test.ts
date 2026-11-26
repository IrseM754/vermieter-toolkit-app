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
      ...(t.householdServices.length > 0
        ? {
            householdServices: Object.fromEntries(
              t.householdServices.map((h) => [h.costItemId, h.amount as number]),
            ),
          }
        : {}),
    })),
    landlordTotal: result.landlordTotal,
  };
}

if (process.env.UPDATE_GOLDEN === '1') {
  it('case 14 matches the hand calculation in its description (interim reading, T-44b)', () => {
    const file = JSON.parse(
      readFileSync(fileFor('14-interim-reading-with-area-part'), 'utf8'),
    ) as GoldenFile;
    expect(
      file.expected.tenancies.map((t) => [t.tenancyId, t.totalShare, t.advances, t.balance]),
    ).toEqual([
      ['a', 22926, 24000, -1074],
      ['c', 30074, 30000, 74],
      ['b', 47000, 48000, -1000],
    ]);
    expect(file.expected.landlordTotal).toBe(0);
  });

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
    expect(GOLDEN_CASES.length).toBe(14);
    for (const c of GOLDEN_CASES) expect(existsSync(fileFor(c.name))).toBe(true);
  });

  it('case 11 matches the hand calculation in its description', () => {
    const file = JSON.parse(
      readFileSync(fileFor('11-heating-split-and-lease-categories'), 'utf8'),
    ) as GoldenFile;
    // Heizung 2.000,00: 1.400,00 by consumption 300:100 → 1.050,00 / 350,00;
    // 600,00 by area 60:40 → 360,00 / 240,00. Hauswart 300,00 by units → b's 150,00 to landlord.
    expect(file.expected.tenancies.map((t) => [t.tenancyId, t.totalShare, t.balance])).toEqual([
      ['a', 216000, 0],
      ['b', 99000, 3000],
    ]);
    expect(file.expected.landlordTotal).toBe(15000);
  });

  it('case 12 matches the hand calculation in its description (LR-09)', () => {
    const file = JSON.parse(
      readFileSync(fileFor('12-household-services-labour'), 'utf8'),
    ) as GoldenFile;
    expect(file.expected.tenancies).toEqual([
      {
        tenancyId: 'a',
        lines: { c1: 72000, c2: 50000 },
        totalShare: 122000,
        advances: 120000,
        balance: 2000,
        householdServices: { c1: 60000, c2: 33333 },
      },
      {
        tenancyId: 'b',
        lines: { c1: 23803, c2: 25000 },
        totalShare: 48803,
        advances: 48000,
        balance: 803,
        householdServices: { c1: 19836, c2: 16667 },
      },
    ]);
    expect(file.expected.landlordTotal).toBe(39197);
  });

  it('case 13 matches the hand calculation in its description (Feb 29, non-calendar)', () => {
    const file = JSON.parse(
      readFileSync(fileFor('13-non-calendar-across-feb-29'), 'utf8'),
    ) as GoldenFile;
    expect(file.expected.tenancies).toEqual([
      {
        tenancyId: 'a',
        lines: { c1: 114375, c2: 36600 },
        totalShare: 150975,
        advances: 129034,
        balance: 21941,
      },
      {
        tenancyId: 'b',
        lines: { c1: 45750, c2: 24400 },
        totalShare: 70150,
        advances: 64000,
        balance: 6150,
      },
    ]);
    expect(file.expected.landlordTotal).toBe(35075);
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
