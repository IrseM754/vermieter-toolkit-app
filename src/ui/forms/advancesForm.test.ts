import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cents } from '../../core/money';
import { advancesToForm, formToAdvancesReceived, receivedAmountHint } from './advancesForm';

describe('advances received form (T-44c)', () => {
  it('empty fields mean "use the scheduled amount"', () => {
    expect(formToAdvancesReceived({ t1: '', t2: ' ' }, ['t1', 't2'])).toEqual({
      ok: true,
      advancesReceived: undefined,
    });
  });

  it('parses German amounts, allows 0 and drops tenancies no longer listed', () => {
    expect(formToAdvancesReceived({ t1: '1.650,50', t2: '0', gone: '99' }, ['t1', 't2'])).toEqual({
      ok: true,
      advancesReceived: { t1: 165050, t2: 0 },
    });
  });

  it('rejects negative or malformed amounts in German', () => {
    expect(formToAdvancesReceived({ t1: '-5', t2: '12.34' }, ['t1', 't2'])).toEqual({
      ok: false,
      errors: {
        t1: 'Bitte einen Betrag ab 0 angeben, z. B. 1.800,00, oder das Feld leer lassen.',
        t2: 'Bitte einen Betrag ab 0 angeben, z. B. 1.800,00, oder das Feld leer lassen.',
      },
    });
  });

  it('round-trips stored amounts (property)', () => {
    fc.assert(
      fc.property(
        fc.dictionary(
          fc.constantFrom('t1', 't2', 't3'),
          fc.integer({ min: 0, max: 100_000_000 }).map(cents),
          { minKeys: 1 },
        ),
        (received) => {
          const ids = ['t1', 't2', 't3'];
          expect(formToAdvancesReceived(advancesToForm(received, ids), ids)).toEqual({
            ok: true,
            advancesReceived: received,
          });
        },
      ),
    );
  });
});

describe('received amount hint (T-49.5)', () => {
  const s = cents(180000);
  const monthly = [cents(15000)];
  it('flags a single monthly amount', () => {
    expect(receivedAmountHint(cents(15000), s, monthly)).toMatch(/Betrag für einen Monat/);
  });
  it('flags large deviations, accepts plausible ones', () => {
    expect(receivedAmountHint(cents(89999), s, monthly)).toMatch(/Weicht stark/);
    expect(receivedAmountHint(cents(270001), s, monthly)).toMatch(/Weicht stark/);
    expect(receivedAmountHint(cents(90000), s, monthly)).toBeUndefined();
    expect(receivedAmountHint(cents(165000), s, monthly)).toBeUndefined();
    expect(receivedAmountHint(cents(270000), s, monthly)).toBeUndefined();
    expect(receivedAmountHint(cents(0), cents(0), [])).toBeUndefined();
  });
  it('never flags the scheduled amount itself (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10_000_000 }), (n) => {
        expect(receivedAmountHint(cents(n), cents(n), [cents(n)])).toBeUndefined();
      }),
    );
  });
});
