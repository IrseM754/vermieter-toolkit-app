import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { propertySchema } from '../../core/domain';
import {
  formToProperty,
  newPropertyForm,
  propertyToForm,
  type PropertyFormValues,
} from './propertyForm';

const filled = (): PropertyFormValues => ({
  ...newPropertyForm('u1'),
  name: 'Musterhaus',
  street: 'Musterstraße 1',
  zip: '12345',
  city: 'Musterstadt',
  units: [
    { id: 'u1', label: 'EG links', area: '60,5', mea: '' },
    { id: 'u2', label: 'OG', area: '1.040', mea: '' },
  ],
});

describe('formToProperty', () => {
  it('converts a complete form', () => {
    const result = formToProperty(filled(), 'p1');
    expect(result).toEqual({
      ok: true,
      property: {
        id: 'p1',
        name: 'Musterhaus',
        street: 'Musterstraße 1',
        zip: '12345',
        city: 'Musterstadt',
        units: [
          { id: 'u1', label: 'EG links', areaCentiM2: 6050 },
          { id: 'u2', label: 'OG', areaCentiM2: 104000 },
        ],
      },
    });
  });

  it('reports German errors per field, including unit rows', () => {
    const values = {
      ...filled(),
      name: ' ',
      meaTotal: '12,5',
      units: [
        { id: 'u1', label: '', area: '60.5', mea: 'x' },
        { id: 'u2', label: 'OG', area: '40', mea: '' },
        { id: 'u3', label: 'og', area: '40', mea: '' },
      ],
    };
    const result = formToProperty(values, 'p1');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual([
      'meaTotal',
      'name',
      'units.0.area',
      'units.0.label',
      'units.0.mea',
      'units.2.label',
    ]);
    expect(result.errors['units.2.label']).toBe('Diese Bezeichnung gibt es schon.');
  });

  it('landlord address is all or nothing', () => {
    const partial = formToProperty({ ...filled(), landlordName: 'Max Mustermann' }, 'p1');
    expect(partial.ok).toBe(false);
    const full = formToProperty(
      {
        ...filled(),
        landlordName: 'Max Mustermann',
        landlordStreet: 'Beispielweg 2',
        landlordZip: '54321',
        landlordCity: 'Beispielstadt',
      },
      'p1',
    );
    expect(full.ok && full.property.landlord?.city).toBe('Beispielstadt');
  });

  it('needs at least one unit', () => {
    const result = formToProperty({ ...filled(), units: [] }, 'p1');
    expect(!result.ok && result.errors.units).toBeTruthy();
  });
});

describe('propertyToForm ↔ formToProperty', () => {
  it('round-trips every valid property', () => {
    const arbProperty = fc
      .record({
        units: fc.uniqueArray(
          fc.record({
            label: fc.stringMatching(/^[A-Za-zÄÖÜäöü][A-Za-z0-9 ]{0,10}[A-Za-z0-9]$/),
            areaCentiM2: fc.integer({ min: 1, max: 10_000_000 }),
            mea: fc.option(fc.nat(100_000), { nil: undefined }),
          }),
          { minLength: 1, maxLength: 6, selector: (u) => u.label.toLowerCase() },
        ),
        meaTotal: fc.option(fc.integer({ min: 1, max: 100_000 }), { nil: undefined }),
      })
      .map(({ units, meaTotal }) =>
        propertySchema.parse({
          id: 'p1',
          name: 'Musterhaus',
          street: 'Musterstraße 1',
          zip: '12345',
          city: 'Musterstadt',
          ...(meaTotal === undefined ? {} : { meaTotal }),
          units: units.map((u, i) => ({
            id: `u${String(i)}`,
            label: u.label,
            areaCentiM2: u.areaCentiM2,
            ...(u.mea === undefined ? {} : { mea: u.mea }),
          })),
        }),
      );
    fc.assert(
      fc.property(arbProperty, (property) => {
        expect(formToProperty(propertyToForm(property), property.id)).toEqual({
          ok: true,
          property,
        });
      }),
    );
  });
});
