import { describe, expect, it } from 'vitest';
import { recipientAddressLines, senderAddressLines } from './addresses';
import { propertySchema, tenancySchema } from './domain';
import { makeProperty, makeTenancy } from '../../tests/builders';

describe('address lines (T-22.12)', () => {
  const property = propertySchema.parse({
    ...makeProperty([{ id: 'u1' }]),
    street: 'Musterstraße 1',
    zip: '12345',
    city: 'Musterstadt',
    landlord: {
      name: 'Max Mustermann',
      street: 'Beispielweg 2',
      zip: '54321',
      city: 'Beispielstadt',
    },
  });

  it('recipient defaults to the rented unit', () => {
    const t = makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01' });
    expect(recipientAddressLines(t, property)).toEqual([
      'Mieter A',
      'Einheit u1',
      'Musterstraße 1',
      '12345 Musterstadt',
    ]);
  });

  it('a recorded mailing address wins (tenant moved out)', () => {
    const t = tenancySchema.parse({
      ...makeTenancy({ id: 'A', unitId: 'u1', start: '2020-01-01', end: '2024-12-31' }),
      mailingAddress: { street: 'Neue Straße 3', zip: '11111', city: 'Neustadt' },
    });
    expect(recipientAddressLines(t, property)).toEqual([
      'Mieter A',
      'Neue Straße 3',
      '11111 Neustadt',
    ]);
  });

  it('sender comes from the property, undefined until entered', () => {
    expect(senderAddressLines(property)).toEqual([
      'Max Mustermann',
      'Beispielweg 2',
      '54321 Beispielstadt',
    ]);
    expect(senderAddressLines(makeProperty([{ id: 'u1' }]))).toBeUndefined();
  });

  it('incomplete addresses are rejected', () => {
    expect(() =>
      propertySchema.parse({
        ...makeProperty([{ id: 'u1' }]),
        landlord: { name: 'Max Mustermann', street: '', zip: '1', city: 'X' },
      }),
    ).toThrow();
  });
});
