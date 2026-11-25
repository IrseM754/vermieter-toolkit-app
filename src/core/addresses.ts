/**
 * Address lines for the statement letter (T-22.12). The recipient is the tenancy's mailing address
 * if one is recorded (tenant moved out), otherwise the rented unit in the property.
 */
import type { Property, Tenancy } from './domain';

export function recipientAddressLines(tenancy: Tenancy, property: Property): string[] {
  const names = tenancy.tenantNames.join(', ');
  if (tenancy.mailingAddress) {
    const a = tenancy.mailingAddress;
    return [names, a.street, `${a.zip} ${a.city}`];
  }
  const unit = property.units.find((u) => u.id === tenancy.unitId);
  return [
    names,
    ...(unit ? [unit.label] : []),
    property.street,
    `${property.zip} ${property.city}`,
  ];
}

/** Sender lines, or undefined when the landlord address has not been entered yet. */
export function senderAddressLines(property: Property): string[] | undefined {
  const l = property.landlord;
  return l ? [l.name, l.street, `${l.zip} ${l.city}`] : undefined;
}
