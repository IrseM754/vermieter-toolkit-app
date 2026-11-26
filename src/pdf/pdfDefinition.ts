/**
 * Layout of one tenant's statement letter as a pdfmake document definition (T-50b). Pure: it maps
 * the renderer-independent StatementDocument (T-50a) to plain objects; no pdfmake code runs here,
 * so the layout is unit-tested without a browser. Rendering happens in ./renderPdf.ts.
 *
 * SPEC §6: the disclaimer is printed in the footer of every page. Drafts carry an "ENTWURF"
 * watermark so an unfinished statement is never mistaken for the final one.
 */
import type { Content, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import type { DateInterval } from '../core/dates';
import type { StatementDocument } from './statementDocument';

export interface PdfOptions {
  /** True while the statement is not finalised: adds the ENTWURF watermark. */
  draft: boolean;
}

const COST_TABLE_HEADER: TableCell[] = [
  { text: 'Kostenart', style: 'tableHeader' },
  { text: 'Gesamtkosten', style: 'tableHeader', alignment: 'right' },
  { text: 'Verteilung und Rechenweg', style: 'tableHeader' },
  { text: 'Ihr Anteil', style: 'tableHeader', alignment: 'right' },
];

function costTable(doc: StatementDocument): Content {
  const body: TableCell[][] = [COST_TABLE_HEADER];
  for (const row of doc.rows) {
    body.push([
      {
        stack: [
          { text: row.label, bold: true },
          { text: row.category, style: 'small' },
        ],
      },
      { text: row.total, alignment: 'right' },
      {
        stack: [{ text: `${row.key}: ${row.basis}` }, { text: row.calculation, style: 'small' }],
      },
      { text: row.share, alignment: 'right' },
    ]);
  }
  body.push([
    { text: 'Summe Ihrer Kosten', bold: true, colSpan: 3 },
    {},
    {},
    { text: doc.totalShare, bold: true, alignment: 'right' },
  ]);
  body.push([
    { text: doc.advancesLabel, colSpan: 3 },
    {},
    {},
    { text: doc.advances, alignment: 'right' },
  ]);
  return {
    table: { headerRows: 1, widths: ['*', 'auto', '*', 'auto'], body, dontBreakRows: true },
    layout: 'lightHorizontalLines',
    margin: [0, 8, 0, 8],
  };
}

function householdServices(doc: StatementDocument): Content[] {
  if (doc.householdServices.length === 0 || doc.householdServicesTotal === undefined) return [];
  return [
    { text: 'Haushaltsnahe Dienstleistungen (§ 35a EStG)', style: 'heading' },
    {
      text: 'In Ihren Kosten sind folgende Arbeitskosten enthalten, die nach § 35a EStG begünstigt sein können. Ob und in welcher Höhe, klärt Ihre Steuerberatung.',
    },
    {
      table: {
        widths: ['*', 'auto'],
        body: [
          ...doc.householdServices.map((h): TableCell[] => [
            h.label,
            { text: h.amount, alignment: 'right' },
          ]),
          [
            { text: 'Summe', bold: true },
            { text: doc.householdServicesTotal, bold: true, alignment: 'right' },
          ],
        ],
      },
      layout: 'lightHorizontalLines',
      margin: [0, 4, 0, 8],
    },
  ];
}

export function statementPdfDefinition(
  doc: StatementDocument,
  options: PdfOptions,
): TDocumentDefinitions {
  const content: Content[] = [
    { text: doc.sender.join(', '), style: 'small', margin: [0, 0, 0, 12] },
    { stack: doc.recipient.map((line) => ({ text: line })), margin: [0, 0, 0, 24] },
    { text: doc.date, alignment: 'right', margin: [0, 0, 0, 16] },
    { text: doc.subject, style: 'title' },
    { text: doc.salutation, margin: [0, 0, 0, 6] },
    ...(doc.intro === '' ? [] : [{ text: doc.intro, margin: [0, 0, 0, 8] } satisfies Content]),
    { text: doc.propertyLine },
    { text: doc.tenancyLine, margin: [0, 0, 0, 8] },
    costTable(doc),
    { text: doc.result, style: 'result' },
    ...(doc.payment === undefined
      ? []
      : [{ text: doc.payment, margin: [0, 0, 0, 8] } satisfies Content]),
    ...doc.notes.map((note): Content => ({ text: note, style: 'small', margin: [0, 2, 0, 0] })),
    ...householdServices(doc),
    ...(doc.objectionNote === undefined
      ? []
      : [{ text: doc.objectionNote, margin: [0, 12, 0, 0] } satisfies Content]),
    { text: doc.closing, margin: [0, 16, 0, 24] },
    { text: doc.signature },
  ];
  return {
    info: { title: doc.subject },
    pageSize: 'A4',
    pageMargins: [56, 56, 56, 80],
    ...(options.draft ? { watermark: { text: 'ENTWURF', opacity: 0.12, bold: true } } : {}),
    content,
    footer: (currentPage: number, pageCount: number): Content => ({
      margin: [56, 8, 56, 0],
      stack: [
        { text: doc.disclaimer, style: 'footer' },
        {
          text: `Seite ${String(currentPage)} von ${String(pageCount)}`,
          style: 'footer',
          alignment: 'right',
        },
      ],
    }),
    defaultStyle: { fontSize: 10, lineHeight: 1.2 },
    styles: {
      title: { fontSize: 13, bold: true, margin: [0, 0, 0, 8] },
      heading: { fontSize: 11, bold: true, margin: [0, 12, 0, 4] },
      tableHeader: { bold: true },
      small: { fontSize: 8.5, color: '#444444' },
      result: { fontSize: 11, bold: true, margin: [0, 4, 0, 8] },
      footer: { fontSize: 7, color: '#555555' },
    },
  };
}

/** Letters, digits and hyphens only (Unicode letters kept, e.g. "García"). */
const fileSafe = (text: string) => text.replace(/[^\p{L}\p{N}-]+/gu, '');

/**
 * File name for one tenant's PDF (T-54.20): period, unit and surname, so two tenants with the same
 * surname or a non-calendar period do not collide, e.g.
 * "Betriebskostenabrechnung-2025-Erdgeschoss-Mustermann.pdf" or "…-2024-07_2025-06-…".
 */
export function statementPdfFileName(
  period: DateInterval,
  unitLabel: string,
  tenantNames: readonly string[],
): string {
  const calendarYear =
    period.start.slice(0, 4) === period.end.slice(0, 4) &&
    period.start.endsWith('-01-01') &&
    period.end.endsWith('-12-31');
  const periodLabel = calendarYear
    ? period.start.slice(0, 4)
    : `${period.start.slice(0, 7)}_${period.end.slice(0, 7)}`;
  const surname = fileSafe((tenantNames[0] ?? '').trim().split(/\s+/).pop() ?? '') || 'Mieter';
  const unit = fileSafe(unitLabel);
  return `Betriebskostenabrechnung-${periodLabel}${unit ? `-${unit}` : ''}-${surname}.pdf`;
}
