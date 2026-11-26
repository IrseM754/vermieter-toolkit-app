import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  formToTenancy,
  newTenancyForm,
  tenancyFormWarnings,
  tenancyToForm,
  type TenancyFormValues,
} from './tenancyForm';
import { arbUnitTenancies, year } from '../../../tests/builders';

let counter = 0;
const rowKey = () => `r${String(counter++)}`;

const filled = (): TenancyFormValues => ({
  ...newTenancyForm('u1', rowKey),
  tenantNames: 'Erika Mustermann\n  Max Mustermann  \n',
  start: '01.03.2024',
  persons: [
    { key: 'a', from: '', value: '2' },
    { key: 'b', from: '01.10.2024', value: '3' },
  ],
  advances: [
    { key: 'c', from: '', value: '150' },
    { key: 'd', from: '15.01.2025', value: '175,50' },
  ],
});

describe('formToTenancy', () => {
  it('converts a complete form; first rows start with the tenancy', () => {
    expect(formToTenancy(filled(), 't1')).toEqual({
      ok: true,
      tenancy: {
        id: 't1',
        unitId: 'u1',
        tenantNames: ['Erika Mustermann', 'Max Mustermann'],
        start: '2024-03-01',
        end: null,
        personCounts: [
          { from: '2024-03-01', persons: 2 },
          { from: '2024-10-01', persons: 3 },
        ],
        advancePayments: [
          { from: '2024-03-01', monthly: 15000 },
          { from: '2025-01-15', monthly: 17550 },
        ],
      },
    });
  });

  it('sorts changes entered out of order', () => {
    const values = {
      ...filled(),
      persons: [
        { key: 'a', from: '', value: '1' },
        { key: 'b', from: '01.12.2024', value: '3' },
        { key: 'c', from: '01.06.2024', value: '2' },
      ],
    };
    const result = formToTenancy(values, 't1');
    expect(result.ok && result.tenancy.personCounts.map((p) => p.from)).toEqual([
      '2024-03-01',
      '2024-06-01',
      '2024-12-01',
    ]);
  });

  it('reports German errors per field', () => {
    const values: TenancyFormValues = {
      ...filled(),
      tenantNames: ' \n ',
      start: '2024-03-01', // ISO instead of German
      end: '31.02.2025', // impossible date
      persons: [
        { key: 'a', from: '', value: 'zwei' },
        { key: 'b', from: '01.10.2024', value: '3' },
        { key: 'c', from: '01.10.2024', value: '4' },
      ],
      advances: [{ key: 'd', from: '', value: '1,234.56' }],
    };
    const result = formToTenancy(values, 't1');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual([
      'advances.0.value',
      'end',
      'persons.0.value',
      'persons.2.from', // duplicate date 01.10.2024
      'start',
      'tenantNames',
    ]);
  });

  it('changes must lie inside the tenancy; duplicates are rejected', () => {
    const values: TenancyFormValues = {
      ...filled(),
      end: '31.12.2024',
      persons: [
        { key: 'a', from: '', value: '1' },
        { key: 'b', from: '01.03.2024', value: '2' }, // = start
        { key: 'c', from: '01.01.2025', value: '2' }, // after end
        { key: 'd', from: '01.06.2024', value: '2' },
        { key: 'e', from: '01.06.2024', value: '3' }, // duplicate
      ],
      advances: [{ key: 'f', from: '', value: '0' }],
    };
    const result = formToTenancy(values, 't1');
    expect(!result.ok && result.errors).toEqual({
      'persons.1.from': 'Eine Änderung muss nach dem Mietbeginn liegen.',
      'persons.2.from': 'Diese Änderung liegt nach dem Mietende.',
      'persons.4.from': 'Für dieses Datum gibt es schon einen Eintrag.',
    });
  });

  it('own use needs no advance payments', () => {
    const result = formToTenancy({ ...filled(), ownUse: true, advances: [] }, 't1');
    expect(result.ok && result.tenancy.ownUse).toBe(true);
    expect(result.ok && result.tenancy.advancePayments).toEqual([]);
  });
});

describe('lease categories and forwarding address (T-42b)', () => {
  it('not recorded → no list; recorded → exactly the ticked categories', () => {
    const notRecorded = formToTenancy(filled(), 't1');
    expect(notRecorded.ok && notRecorded.tenancy.agreedCategories).toBeUndefined();
    const recorded = formToTenancy(
      { ...filled(), leaseCategoriesRecorded: true, leaseCategories: ['grundsteuer', 'heizung'] },
      't1',
    );
    expect(recorded.ok && recorded.tenancy.agreedCategories).toEqual(['grundsteuer', 'heizung']);
    // Recorded but nothing ticked is a valid (if unusual) lease: nothing is passed on
    const empty = formToTenancy({ ...filled(), leaseCategoriesRecorded: true }, 't1');
    expect(empty.ok && empty.tenancy.agreedCategories).toEqual([]);
  });

  it('forwarding address is all or nothing', () => {
    const partial = formToTenancy({ ...filled(), mailingCity: 'Neustadt' }, 't1');
    expect(!partial.ok && partial.errors.mailing).toBeTruthy();
    const full = formToTenancy(
      { ...filled(), mailingStreet: 'Neue Straße 3', mailingZip: '11111', mailingCity: 'Neustadt' },
      't1',
    );
    expect(full.ok && full.tenancy.mailingAddress).toEqual({
      street: 'Neue Straße 3',
      zip: '11111',
      city: 'Neustadt',
    });
  });

  it('round-trips both fields', () => {
    const first = formToTenancy(
      {
        ...filled(),
        leaseCategoriesRecorded: true,
        leaseCategories: ['wasserversorgung'],
        mailingStreet: 'Neue Straße 3',
        mailingZip: '11111',
        mailingCity: 'Neustadt',
      },
      't1',
    );
    if (!first.ok) throw new Error('unexpected errors');
    expect(formToTenancy(tenancyToForm(first.tenancy, rowKey), 't1')).toEqual(first);
  });
});

describe('tenancyToForm ↔ formToTenancy', () => {
  it('round-trips random tenancies', () => {
    fc.assert(
      fc.property(arbUnitTenancies('u1', year(2024)), (tenancies) => {
        for (const t of tenancies) {
          const advances = t.advancePayments.length > 0;
          const result = formToTenancy(tenancyToForm(t, rowKey), t.id);
          expect(result).toEqual({ ok: true, tenancy: t });
          expect(advances).toBe(true); // generator always gives advances; keeps the case explicit
        }
      }),
    );
  });
});

describe('tenancyFormWarnings (T-49.19)', () => {
  it('has no warnings for a normal form', () => {
    expect(tenancyFormWarnings(filled())).toEqual({});
  });

  it('warns on an empty lease category list', () => {
    const values = { ...filled(), leaseCategoriesRecorded: true, leaseCategories: [] };
    expect(tenancyFormWarnings(values).leaseCategories).toContain('keine Kostenart');
    expect(
      tenancyFormWarnings({ ...values, leaseCategories: ['grundsteuer'] }).leaseCategories,
    ).toBeUndefined();
  });

  it('warns that own use discards entered advances', () => {
    expect(tenancyFormWarnings({ ...filled(), ownUse: true }).ownUseAdvances).toContain(
      'nicht gespeichert',
    );
    const empty = { ...filled(), ownUse: true, advances: [{ key: 'x', from: '', value: ' ' }] };
    expect(tenancyFormWarnings(empty).ownUseAdvances).toBeUndefined();
  });

  it('warns on 0 persons in any row', () => {
    const values = {
      ...filled(),
      persons: [
        { key: 'a', from: '', value: '2' },
        { key: 'b', from: '01.10.2024', value: '0' },
      ],
    };
    expect(tenancyFormWarnings(values).persons).toContain('0 Personen');
  });

  it('own-use and lease warnings never appear together (property)', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (ownUse, recorded) => {
        const w = tenancyFormWarnings({
          ...filled(),
          ownUse,
          leaseCategoriesRecorded: recorded,
          leaseCategories: [],
        });
        expect(w.leaseCategories !== undefined && w.ownUseAdvances !== undefined).toBe(false);
        expect(w.leaseCategories !== undefined).toBe(!ownUse && recorded);
      }),
    );
  });
});
