import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isoDate } from '../core/dates';
import type { StatementInput } from '../core/domain';
import { parseEuro, sumCents, type Cents } from '../core/money';
import { computeStatement, type TenancyStatement } from '../core/statement';
import { DISCLAIMER } from '../core/texts';
import { createSampleBackup } from '../storage/sampleData';
import {
  buildStatementDocument,
  DEFAULT_CREDIT_TEXT,
  DEFAULT_LETTER,
  LABOUR_BY_AMOUNT,
  paymentParagraph,
  PROVIDER_ENCLOSED,
  ROUNDING_NOTE,
} from './statementDocument';

function sampleInput(year: number): StatementInput {
  const backup = createSampleBackup(year);
  const draft = backup.statements[0];
  const property = backup.properties[0];
  if (!draft || !property) throw new Error('sample incomplete');
  return {
    property,
    period: draft.period,
    tenancies: backup.tenancies.map((t) => t.tenancy),
    costItems: draft.costItems,
  };
}

function statements(input: StatementInput): readonly TenancyStatement[] {
  const result = computeStatement(input);
  if (!result.ok) throw new Error('sample does not compute');
  return result.tenancies;
}

const money = (text: string): Cents => {
  const parsed = parseEuro(text);
  if (!parsed.ok) throw new Error(`not an amount: ${text}`);
  return parsed.value;
};

describe('statement document (T-50a)', () => {
  const input = sampleInput(2025);
  const all = statements(input);

  it('contains the LR-04 elements for every cost line and the disclaimer', () => {
    for (const statement of all) {
      const result = buildStatementDocument({
        statement,
        property: input.property,
        period: input.period,
        costItems: input.costItems,
        statementDate: isoDate('2026-02-15'),
      });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      const doc = result.document;
      expect(doc.rows).toHaveLength(statement.lines.length);
      for (const row of doc.rows) {
        expect(row.total).toMatch(/€$/); // (a)
        expect(row.key.length).toBeGreaterThan(0); // (b)
        expect(row.calculation).toContain(row.share); // (c)
        expect(row.share).toMatch(/€$/);
      }
      expect(doc.advancesLabel).toMatch(/Vorauszahlungen/); // (d)
      expect(doc.disclaimer).toBe(DISCLAIMER);
      expect(doc.date).toBe('15.02.2026');
      expect(doc.subject).toBe('Betriebskostenabrechnung für den Zeitraum 01.01.2025 – 31.12.2025');
      expect(doc.sender[0]).toBe('Paula Beispiel');
    }
  });

  it('describes one tenancy fully (hand-checked fields)', () => {
    const eg = all.find((s) => s.tenancy.id === 'demo-t-eg');
    if (!eg) throw new Error('missing');
    const result = buildStatementDocument({
      statement: eg,
      property: input.property,
      period: input.period,
      costItems: input.costItems,
      statementDate: isoDate('2026-02-15'),
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.document.recipient).toEqual([
      'Erika Mustermann, Max Mustermann',
      'Erdgeschoss',
      'Musterstraße 1',
      '12345 Musterstadt',
    ]);
    expect(result.document.propertyLine).toBe(
      'Mietobjekt: Musterstraße 1, 12345 Musterstadt, Erdgeschoss',
    );
    expect(result.document.tenancyLine).toBe(
      'Abrechnungszeitraum: 01.01.2025 – 31.12.2025; davon Ihre Mietzeit: 01.01.2025 – 31.12.2025 (365 Tage)',
    );
    // The non-allocatable repair never appears on a tenant's statement.
    expect(result.document.rows.map((r) => r.label)).not.toContain('Reparatur Dachrinne');
  });

  it('refuses without sender address or statement date (T-22.12b)', () => {
    const statement = all[0];
    if (!statement) throw new Error('missing');
    const noLandlord = { ...input.property };
    delete noLandlord.landlord;
    expect(
      buildStatementDocument({
        statement,
        property: noLandlord,
        period: input.period,
        costItems: input.costItems,
        statementDate: isoDate('2026-02-15'),
      }),
    ).toEqual({ ok: false, reason: 'noSender' });
    expect(
      buildStatementDocument({
        statement,
        property: input.property,
        period: input.period,
        costItems: input.costItems,
        statementDate: undefined,
      }),
    ).toEqual({ ok: false, reason: 'noStatementDate' });
    expect(
      buildStatementDocument({
        statement,
        property: input.property,
        period: input.period,
        costItems: [],
        statementDate: isoDate('2026-02-15'),
      }),
    ).toEqual({ ok: false, reason: 'unknownCostItem' });
  });

  it('printed shares add up to the printed total, and the result follows (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2024, max: 2090 }), (year) => {
        const yearInput = sampleInput(year);
        for (const statement of statements(yearInput)) {
          const result = buildStatementDocument({
            statement,
            property: yearInput.property,
            period: yearInput.period,
            costItems: yearInput.costItems,
            statementDate: isoDate(`${String(year + 1)}-03-01`),
          });
          if (!result.ok) throw new Error(result.reason);
          const doc = result.document;
          const total = money(doc.totalShare);
          expect(sumCents(doc.rows.map((r) => money(r.share)))).toBe(total);
          const balance = total - money(doc.advances);
          const expected = balance > 0 ? 'Nachzahlung' : balance < 0 ? 'Guthaben' : 'Ausgeglichen';
          expect(doc.result.startsWith(expected)).toBe(true);
        }
      }),
      { numRuns: 25 },
    );
  });

  it('prints the objection period only on request (LR-13, T-50c)', () => {
    const statement = all[0];
    if (!statement) throw new Error('no statement');
    const base = {
      statement,
      property: input.property,
      period: input.period,
      costItems: input.costItems,
      statementDate: isoDate('2026-02-15'),
    };
    const without = buildStatementDocument(base);
    const withNote = buildStatementDocument({ ...base, includeObjectionNote: true });
    if (!without.ok || !withNote.ok) throw new Error('not built');
    expect(without.document.objectionNote).toBeUndefined();
    expect(withNote.document.objectionNote).toContain('12. Monats nach Zugang');
  });

  it('uses the default letter texts or the edited ones (T-51)', () => {
    const statement = all.find((s) => s.householdServices.length > 0) ?? all[0];
    if (!statement) throw new Error('no statement');
    const base = {
      statement,
      property: input.property,
      period: input.period,
      costItems: input.costItems,
      statementDate: isoDate('2026-02-15'),
    };
    const standard = buildStatementDocument(base);
    if (!standard.ok) throw new Error('not built');
    expect(standard.document.intro).toBe(DEFAULT_LETTER.intro);
    expect(standard.document.closing).toBe('Mit freundlichen Grüßen');
    expect(standard.document.signature).toBe(input.property.landlord?.name);

    const edited = buildStatementDocument({
      ...base,
      letter: {
        intro: '  Anbei die Abrechnung.  ',
        closing: 'Viele Grüße',
        householdServices: false,
      },
    });
    if (!edited.ok) throw new Error('not built');
    expect(edited.document.intro).toBe('Anbei die Abrechnung.');
    expect(edited.document.closing).toBe('Viele Grüße');
    expect(edited.document.householdServices).toEqual([]);
    expect(edited.document.householdServicesTotal).toBeUndefined();
  });

  it('labels labour costs of provider heating amounts as split by amount (T-54.15)', () => {
    const withLabour: StatementInput = {
      ...input,
      costItems: input.costItems.map((c) =>
        c.key.type === 'fixedAmounts' ? { ...c, householdServicesLabour: money('300,00') } : c,
      ),
    };
    const statement = statements(withLabour)[0];
    if (!statement) throw new Error('no statement');
    const built = buildStatementDocument({
      statement,
      property: withLabour.property,
      period: withLabour.period,
      costItems: withLabour.costItems,
      statementDate: isoDate('2026-02-15'),
    });
    if (!built.ok) throw new Error('not built');
    const heating = withLabour.costItems.find((c) => c.key.type === 'fixedAmounts');
    const garden = withLabour.costItems.find((c) => c.category === 'gartenpflege');
    const labels = built.document.householdServices.map((h) => h.label);
    expect(labels).toContain(`${heating?.label ?? ''} ${LABOUR_BY_AMOUNT}`);
    expect(labels).toContain(garden?.label);
  });

  it('greets every tenant by name (T-51)', () => {
    const statement = all[0];
    if (!statement) throw new Error('no statement');
    const greet = (tenantNames: string[]) => {
      const built = buildStatementDocument({
        statement: { ...statement, tenancy: { ...statement.tenancy, tenantNames } },
        property: input.property,
        period: input.period,
        costItems: input.costItems,
        statementDate: isoDate('2026-02-15'),
      });
      if (!built.ok) throw new Error('not built');
      return built.document.salutation;
    };
    expect(greet(['Erika Mustermann'])).toBe('Guten Tag Erika Mustermann,');
    expect(greet(['Erika Mustermann', 'Max Mustermann'])).toBe(
      'Guten Tag Erika Mustermann und Max Mustermann,',
    );
    expect(greet(['A', 'B', 'C'])).toBe('Guten Tag A, B und C,');
  });

  it('says the provider statement is enclosed when a provider amount is used (T-54.6)', () => {
    for (const statement of all) {
      const built = buildStatementDocument({
        statement,
        property: input.property,
        period: input.period,
        costItems: input.costItems,
        statementDate: isoDate('2026-02-15'),
      });
      if (!built.ok) throw new Error('not built');
      const usesProvider = statement.lines.some((l) => l.keyType === 'fixedAmounts');
      expect(built.document.notes.includes(PROVIDER_ENCLOSED)).toBe(usesProvider);
    }
    expect(all.some((s) => s.lines.some((l) => l.keyType === 'fixedAmounts'))).toBe(true);
  });

  it('explains the rounding whenever a share is calculated (T-54.5)', () => {
    for (const statement of all) {
      const built = buildStatementDocument({
        statement,
        property: input.property,
        period: input.period,
        costItems: input.costItems,
        statementDate: isoDate('2026-02-15'),
      });
      if (!built.ok) throw new Error('not built');
      const calculated = statement.lines.some((l) => l.keyType !== 'fixedAmounts');
      expect(built.document.notes.includes(ROUNDING_NOTE)).toBe(calculated);
    }
  });

  it('adds an outcome-dependent payment sentence (T-54.9)', () => {
    const letter = { ...DEFAULT_LETTER };
    const owe = { outcome: 'nachzahlung' as const, balance: 12345 as Cents };
    expect(paymentParagraph(owe, letter)).toBe('Bitte überweisen Sie den Betrag von 123,45 €.');
    expect(
      paymentParagraph(owe, {
        ...letter,
        dueDate: isoDate('2026-03-31'),
        bankDetails: ' IBAN DE00 0000 0000 0000 0000 00 ',
      }),
    ).toBe(
      'Bitte überweisen Sie den Betrag von 123,45 € bis zum 31.03.2026 auf folgendes Konto: IBAN DE00 0000 0000 0000 0000 00.',
    );
    const credit = { outcome: 'guthaben' as const, balance: -500 as Cents };
    expect(paymentParagraph(credit, letter)).toBe(DEFAULT_CREDIT_TEXT);
    expect(paymentParagraph(credit, { ...letter, creditText: 'Wird verrechnet.' })).toBe(
      'Wird verrechnet.',
    );
    expect(
      paymentParagraph({ outcome: 'ausgeglichen', balance: 0 as Cents }, letter),
    ).toBeUndefined();
  });
});
