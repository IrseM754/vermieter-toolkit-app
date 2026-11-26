/**
 * T-54.12 (review M12): the PDF shows the independently derived golden amounts. For every golden
 * case, each tenant's PDF definition must contain every expected line share, the total, the
 * deducted advances and the result amount, plus the disclaimer in the footer.
 */
import { describe, expect, it } from 'vitest';
import { isoDate } from '../core/dates';
import { statementInputSchema } from '../core/domain';
import { cents, formatEuro } from '../core/money';
import { computeStatement } from '../core/statement';
import { DISCLAIMER } from '../core/texts';
import { statementPdfDefinition } from './pdfDefinition';
import { buildStatementDocument } from './statementDocument';
import type { RefResult } from '../../tests/reference/reference';

interface GoldenFile {
  name: string;
  input: unknown;
  expected: RefResult;
}

function texts(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (node !== null && typeof node === 'object') return Object.values(node).flatMap(texts);
  return [];
}

const files = Object.values(
  import.meta.glob<GoldenFile>('../../tests/golden/*.json', { eager: true, import: 'default' }),
);

describe('golden amounts on the PDF (T-54.12)', () => {
  it('has golden files', () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
  });

  for (const golden of files) {
    it(golden.name, () => {
      const parsed = statementInputSchema.parse(golden.input);
      const input = {
        ...parsed,
        property: {
          ...parsed.property,
          landlord: {
            name: 'Paula Beispiel',
            street: 'Beispielweg 2',
            zip: '54321',
            city: 'Beispielstadt',
          },
        },
      };
      const result = computeStatement(input);
      if (!result.ok) throw new Error('golden input does not compute');
      for (const expected of golden.expected.tenancies) {
        const statement = result.tenancies.find((t) => t.tenancy.id === expected.tenancyId);
        if (!statement) throw new Error(`no statement for ${expected.tenancyId}`);
        const built = buildStatementDocument({
          statement,
          property: input.property,
          period: input.period,
          costItems: input.costItems,
          statementDate: isoDate('2030-01-15'),
        });
        if (!built.ok) throw new Error(built.reason);
        const definition = statementPdfDefinition(built.document, { draft: false });
        const all = texts(definition.content).join('\n');
        for (const share of Object.values(expected.lines)) {
          expect(all).toContain(formatEuro(cents(share)));
        }
        expect(all).toContain(formatEuro(cents(expected.totalShare)));
        expect(all).toContain(formatEuro(cents(expected.advances)));
        expect(all).toContain(formatEuro(cents(Math.abs(expected.balance))));
        const footer = definition.footer;
        if (typeof footer !== 'function') throw new Error('footer');
        expect(texts(footer(1, 1, { width: 595, height: 842, orientation: 'portrait' }))).toContain(
          DISCLAIMER,
        );
      }
    });
  }
});
