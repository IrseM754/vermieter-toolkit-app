/**
 * Property form (T-41): text fields as typed by the user ↔ the Property domain object.
 * Pure functions so they can be unit-tested; the React page only wires them to inputs.
 */
import { formatAreaM2, parseAreaM2 } from '../../core/area';
import { propertySchema, type Property } from '../../core/domain';

export interface UnitFormValues {
  id: string;
  label: string;
  area: string;
  mea: string;
}

export interface PropertyFormValues {
  name: string;
  street: string;
  zip: string;
  city: string;
  meaTotal: string;
  landlordName: string;
  landlordStreet: string;
  landlordZip: string;
  landlordCity: string;
  units: UnitFormValues[];
}

/** Field name → German error; unit fields are "units.<index>.<field>". */
export type FormErrors = Record<string, string>;

export type FormResult = { ok: true; property: Property } | { ok: false; errors: FormErrors };

export function emptyUnit(id: string): UnitFormValues {
  return { id, label: '', area: '', mea: '' };
}

export function propertyToForm(property: Property): PropertyFormValues {
  return {
    name: property.name,
    street: property.street,
    zip: property.zip,
    city: property.city,
    meaTotal: property.meaTotal === undefined ? '' : String(property.meaTotal),
    landlordName: property.landlord?.name ?? '',
    landlordStreet: property.landlord?.street ?? '',
    landlordZip: property.landlord?.zip ?? '',
    landlordCity: property.landlord?.city ?? '',
    units: property.units.map((u) => ({
      id: u.id,
      label: u.label,
      area: formatAreaM2(u.areaCentiM2, false),
      mea: u.mea === undefined ? '' : String(u.mea),
    })),
  };
}

export function newPropertyForm(firstUnitId: string): PropertyFormValues {
  return {
    name: '',
    street: '',
    zip: '',
    city: '',
    meaTotal: '',
    landlordName: '',
    landlordStreet: '',
    landlordZip: '',
    landlordCity: '',
    units: [emptyUnit(firstUnitId)],
  };
}

/** Optional whole number field: "" → undefined; otherwise digits only. */
function parseOptionalInt(text: string): number | undefined | 'invalid' {
  const t = text.trim();
  if (t === '') return undefined;
  return /^\d{1,9}$/.test(t) ? Number(t) : 'invalid';
}

export function formToProperty(values: PropertyFormValues, propertyId: string): FormResult {
  const errors: FormErrors = {};
  const required = (field: keyof PropertyFormValues, label: string) => {
    const v = values[field];
    if (typeof v === 'string' && v.trim() === '') errors[field] = `Bitte ${label} angeben.`;
  };
  required('name', 'einen Namen für das Objekt');
  required('street', 'Straße und Hausnummer');
  required('zip', 'die Postleitzahl');
  required('city', 'den Ort');

  const meaTotal = parseOptionalInt(values.meaTotal);
  if (meaTotal === 'invalid') errors.meaTotal = 'Bitte eine ganze Zahl angeben, z. B. 1000.';
  if (meaTotal === 0) errors.meaTotal = 'Die Gesamt-MEA müssen größer als 0 sein.';

  // Landlord address: all four fields or none (it is the sender on the statement).
  const landlordFields = [
    values.landlordName,
    values.landlordStreet,
    values.landlordZip,
    values.landlordCity,
  ];
  const landlordFilled = landlordFields.filter((f) => f.trim() !== '').length;
  if (landlordFilled > 0 && landlordFilled < 4) {
    errors.landlord = 'Bitte die Absenderadresse vollständig ausfüllen oder ganz leer lassen.';
  }

  if (values.units.length === 0) errors.units = 'Bitte mindestens eine Einheit anlegen.';
  const labels = new Set<string>();
  const units = values.units.map((u, i) => {
    const prefix = `units.${String(i)}`;
    const label = u.label.trim();
    if (label === '')
      errors[`${prefix}.label`] = 'Bitte eine Bezeichnung angeben, z. B. „EG links“.';
    else if (labels.has(label.toLowerCase()))
      errors[`${prefix}.label`] = 'Diese Bezeichnung gibt es schon.';
    labels.add(label.toLowerCase());
    const area = parseAreaM2(u.area);
    if (!area.ok) errors[`${prefix}.area`] = area.error;
    const mea = parseOptionalInt(u.mea);
    if (mea === 'invalid') errors[`${prefix}.mea`] = 'Bitte eine ganze Zahl angeben.';
    return {
      id: u.id,
      label,
      areaCentiM2: area.ok ? area.value : 0,
      ...(typeof mea === 'number' ? { mea } : {}),
    };
  });

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const candidate = {
    id: propertyId,
    name: values.name.trim(),
    street: values.street.trim(),
    zip: values.zip.trim(),
    city: values.city.trim(),
    ...(typeof meaTotal === 'number' ? { meaTotal } : {}),
    units,
    ...(landlordFilled === 4
      ? {
          landlord: {
            name: values.landlordName.trim(),
            street: values.landlordStreet.trim(),
            zip: values.landlordZip.trim(),
            city: values.landlordCity.trim(),
          },
        }
      : {}),
  };
  const parsed = propertySchema.safeParse(candidate);
  if (!parsed.success) {
    // Should not happen after the checks above; never save something the schema rejects.
    return { ok: false, errors: { form: 'Die Angaben sind unvollständig. Bitte prüfen.' } };
  }
  return { ok: true, property: parsed.data };
}
