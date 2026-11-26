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

/** Millimetres to PDF points (1 pt = 1/72 inch). */
const mm = (value: number) => (value * 72) / 25.4;

/**
 * DIN 5008 form B (T-54.19), so the address shows in a DL window envelope: the address field is
 * 85 mm wide and starts 45 mm from the top and 20 mm from the left; its upper 17.7 mm hold the
 * return address, the recipient starts at 62.7 mm. Text starts 25 mm from the left. Fold marks at
 * 105 mm and 210 mm, punch mark at 148.5 mm. Not a legal rule; checked by printing (HUMAN_QUEUE).
 */
export const LETTER_LAYOUT = {
  left: mm(25),
  right: mm(20),
  top: mm(20),
  bottom: mm(28),
  addressWidth: mm(75),
  returnAddressTop: mm(58),
  recipientTop: mm(62.7),
  bodyTop: mm(98.5),
  foldMarks: [mm(105), mm(210)],
  punchMark: mm(148.5),
} as const;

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
  const L = LETTER_LAYOUT;
  const content: Content[] = [
    {
      columns: [{ width: L.addressWidth, text: doc.sender.join(', '), style: 'returnAddress' }],
      absolutePosition: { x: L.left, y: L.returnAddressTop },
    },
    {
      columns: [{ width: L.addressWidth, stack: doc.recipient.map((line) => ({ text: line })) }],
      absolutePosition: { x: L.left, y: L.recipientTop },
    },
    // The address block does not take up space in the flow; start the text below the window.
    { text: doc.date, alignment: 'right', margin: [0, L.bodyTop - L.top, 0, 16] },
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
    pageMargins: [L.left, L.top, L.right, L.bottom],
    // Fold and punch marks on the first page only.
    background: (currentPage: number): Content =>
      currentPage === 1
        ? {
            canvas: [...L.foldMarks, L.punchMark].map((y) => ({
              type: 'line' as const,
              x1: mm(4),
              y1: y,
              x2: y === L.punchMark ? mm(10) : mm(8),
              y2: y,
              lineWidth: 0.4,
              lineColor: '#999999',
            })),
          }
        : '',
    ...(options.draft ? { watermark: { text: 'ENTWURF', opacity: 0.12, bold: true } } : {}),
    content,
    footer: (currentPage: number, pageCount: number): Content => ({
      margin: [L.left, 8, L.right, 0],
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
      returnAddress: { fontSize: 7, color: '#444444' },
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
