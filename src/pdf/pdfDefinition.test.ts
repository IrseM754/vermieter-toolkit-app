import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isoDate } from '../core/dates';
import { computeStatement } from '../core/statement';
import { DISCLAIMER } from '../core/texts';
import { createSampleBackup } from '../storage/sampleData';
import { LETTER_LAYOUT, statementPdfDefinition, statementPdfFileName } from './pdfDefinition';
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

  it('places sender and recipient in the DIN 5008 form B window, text below it (T-54.19)', () => {
    const doc = documents[0];
    if (!doc) throw new Error('no document');
    const definition = statementPdfDefinition(doc, { draft: false });
    const content = definition.content as unknown as Record<string, unknown>[];
    const pt = (mm: number) => (mm * 72) / 25.4;
    const near = (a: unknown, b: number) => {
      expect(typeof a).toBe('number');
      expect(Math.abs((a as number) - b)).toBeLessThan(0.01);
    };
    const [returnAddress, recipient, date] = content;
    // address field: 20 mm from the left edge plus 5 mm inner margin; 45 mm + 17.7 mm from the top
    near((recipient?.absolutePosition as { x: number }).x, pt(25));
    near((recipient?.absolutePosition as { y: number }).y, pt(62.7));
    expect(texts(recipient)).toEqual(expect.arrayContaining([...doc.recipient]));
    expect(texts(returnAddress)).toContain(doc.sender.join(', '));
    const returnTop = (returnAddress?.absolutePosition as { y: number }).y;
    expect(returnTop).toBeGreaterThan(pt(45));
    expect(returnTop).toBeLessThan(pt(62.7));
    // the recipient (max. 6 lines at 10 pt × 1.2) fits the 27.3 mm address zone
    expect(doc.recipient.length * 12).toBeLessThanOrEqual(pt(27.3));
    // the flowing text starts below the 90 mm end of the address field
    const margins = definition.pageMargins as number[];
    const dateTop = (date?.margin as number[])[1] ?? 0;
    expect((margins[1] ?? 0) + dateTop).toBeGreaterThan(pt(90));
    near(margins[0], pt(25));
    expect(LETTER_LAYOUT.foldMarks.map((y) => Math.round((y * 25.4) / 72))).toEqual([105, 210]);
  });

  it('draws fold marks on the first page only', () => {
    const doc = documents[0];
    if (!doc) throw new Error('no document');
    const background = statementPdfDefinition(doc, { draft: false }).background;
    if (typeof background !== 'function') throw new Error('background must be a function');
    const size = { width: 595.28, height: 841.89, orientation: 'portrait' as const };
    expect(texts(background(1, size))).not.toEqual([]);
    expect(background(2, size)).toBe('');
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
