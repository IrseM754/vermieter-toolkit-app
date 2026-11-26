import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isoDate } from '../core/dates';
import { computeStatement } from '../core/statement';
import { DISCLAIMER } from '../core/texts';
import { createSampleBackup } from '../storage/sampleData';
import { statementPdfDefinition, statementPdfFileName } from './pdfDefinition';
import { buildStatementDocument, type StatementDocument } from './statementDocument';

function sampleDocuments(year: number): StatementDocument[] {
  const backup = createSampleBackup(year);
  const draft = backup.statements[0];
  const property = backup.properties[0];
  if (!draft || !property) throw new Error('sample incomplete');
  const result = computeStatement({
    property,
    period: draft.period,
    tenancies: backup.tenancies.map((t) => t.tenancy),
    costItems: draft.costItems,
  });
  if (!result.ok) throw new Error('sample does not compute');
  return result.tenancies.map((statement) => {
    const built = buildStatementDocument({
      statement,
      property,
      period: draft.period,
      costItems: draft.costItems,
      statementDate: isoDate(`${String(year + 1)}-02-15`),
    });
    if (!built.ok) throw new Error(built.reason);
    return built.document;
  });
}

/** All strings anywhere in a definition (texts, table cells, stacks). */
function texts(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(texts);
  if (node !== null && typeof node === 'object') return Object.values(node).flatMap(texts);
  return [];
}

describe('PDF definition (T-50b)', () => {
  const documents = sampleDocuments(2025);

  it('prints every LR-04 element of every row, the result and the advances', () => {
    for (const doc of documents) {
      const all = texts(statementPdfDefinition(doc, { draft: false }).content).join('\n');
      for (const row of doc.rows) {
        for (const part of [row.label, row.total, row.key, row.calculation, row.share]) {
          expect(all).toContain(part);
        }
      }
      for (const part of [
        doc.subject,
        doc.totalShare,
        doc.advancesLabel,
        doc.advances,
        doc.result,
      ]) {
        expect(all).toContain(part);
      }
      for (const line of doc.recipient) expect(all).toContain(line);
      for (const part of [doc.salutation, doc.intro, doc.closing, doc.signature]) {
        expect(all).toContain(part);
      }
    }
  });

  it('puts the disclaimer and the page number in the footer of every page (property)', () => {
    const doc = documents[0];
    if (!doc) throw new Error('no document');
    const definition = statementPdfDefinition(doc, { draft: false });
    const footer = definition.footer;
    if (typeof footer !== 'function') throw new Error('footer must be a function');
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 0, max: 50 }),
        (page, extra) => {
          const all = texts(
            footer(page, page + extra, { width: 595, height: 842, orientation: 'portrait' }),
          );
          expect(all).toContain(DISCLAIMER);
          expect(all).toContain(`Seite ${String(page)} von ${String(page + extra)}`);
        },
      ),
    );
  });

  it('marks drafts with a watermark, final statements without', () => {
    const doc = documents[0];
    if (!doc) throw new Error('no document');
    expect(statementPdfDefinition(doc, { draft: true }).watermark).toMatchObject({
      text: 'ENTWURF',
    });
    expect(statementPdfDefinition(doc, { draft: false }).watermark).toBeUndefined();
  });

  it('builds safe, distinct file names (T-54.20)', () => {
    const year2025 = { start: isoDate('2025-01-01'), end: isoDate('2025-12-31') };
    expect(statementPdfFileName(year2025, 'EG', ['Erika Mustermann', 'Max Mustermann'])).toBe(
      'Betriebskostenabrechnung-2025-EG-Mustermann.pdf',
    );
    expect(statementPdfFileName(year2025, '1. Obergeschoss', ['José García/Test'])).toBe(
      'Betriebskostenabrechnung-2025-1Obergeschoss-GarcíaTest.pdf',
    );
    expect(
      statementPdfFileName({ start: isoDate('2024-07-01'), end: isoDate('2025-06-30') }, 'DG', []),
    ).toBe('Betriebskostenabrechnung-2024-07_2025-06-DG-Mieter.pdf');
    expect(statementPdfFileName(year2025, '', ['  '])).toBe(
      'Betriebskostenabrechnung-2025-Mieter.pdf',
    );
  });

  it('contains no remote URL, image or font reference (T-54.30, no external requests)', () => {
    for (const doc of documents) {
      for (const draft of [true, false]) {
        const definition = statementPdfDefinition(doc, { draft });
        expect(definition.images).toBeUndefined();
        const json = JSON.stringify(definition);
        expect(json).not.toMatch(/https?:|\/\//);
      }
    }
  });
});
