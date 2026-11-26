import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cents } from './money';
import type { AdvanceSummary } from './advances';
import { advancesLabel, householdServicesTotal, outcomeText } from './resultTexts';

const advances = (source: AdvanceSummary['source']): AdvanceSummary => ({
  tenancyId: 't1',
  scheduled: cents(0),
  months: [],
  credited: cents(0),
  source,
});

describe('result wording (T-46)', () => {
  it('names the outcome with a positive amount', () => {
    expect(outcomeText({ outcome: 'nachzahlung', balance: cents(12345) })).toBe(
      'Nachzahlung 123,45 €',
    );
    expect(outcomeText({ outcome: 'guthaben', balance: cents(-1200) })).toBe('Guthaben 12,00 €');
    expect(outcomeText({ outcome: 'ausgeglichen', balance: cents(0) })).toBe(
      'Ausgeglichen (0,00 €)',
    );
  });

  it('never shows a minus sign for a credit (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100_000_000, max: -1 }), (balance) => {
        expect(outcomeText({ outcome: 'guthaben', balance: cents(balance) })).not.toContain('-');
      }),
    );
  });

  it('says which advances were deducted', () => {
    expect(advancesLabel({ advances: advances('scheduled') })).toBe(
      'Abzüglich Vorauszahlungen laut Vertrag',
    );
    expect(advancesLabel({ advances: advances('override') })).toBe(
      'Abzüglich erhaltene Vorauszahlungen',
    );
  });

  it('sums § 35a shares', () => {
    expect(householdServicesTotal({ householdServices: [] })).toBeUndefined();
    expect(
      householdServicesTotal({
        householdServices: [
          { costItemId: 'a', label: 'a', amount: cents(100), splitByAmount: false },
          { costItemId: 'b', label: 'b', amount: cents(250), splitByAmount: true },
        ],
      }),
    ).toBe(350);
  });
});
