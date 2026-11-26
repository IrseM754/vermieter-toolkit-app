import type { FormErrors } from '../forms/propertyForm';
import type { ChangeRow } from '../forms/tenancyForm';
import { TextField } from './TextField';

interface ChangeRowsEditorProps {
  /** Error key prefix, e.g. "persons". */
  name: string;
  legend: string;
  valueLabel: string;
  valueHint?: string;
  inputMode: 'numeric' | 'decimal';
  rows: ChangeRow[];
  errors: FormErrors;
  onChange: (rows: ChangeRow[]) => void;
  newKey: () => string;
  addLabel: string;
  /** Non-blocking hint shown below the rows. */
  warning?: string | undefined;
}

/**
 * A value that changes over time: the first row applies from the start of the tenancy, every
 * further row from its own date.
 */
export function ChangeRowsEditor({
  name,
  legend,
  valueLabel,
  valueHint,
  inputMode,
  rows,
  errors,
  onChange,
  newKey,
  addLabel,
  warning,
}: ChangeRowsEditorProps) {
  const update = (index: number, patch: Partial<ChangeRow>) => {
    onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };
  return (
    <fieldset className="card">
      <legend>{legend}</legend>
      {rows.map((row, index) => (
        <div className="unit-row" key={row.key}>
          {index === 0 ? (
            <p className="field change-from">ab Mietbeginn</p>
          ) : (
            <TextField
              label={`Ab (Änderung ${String(index)})`}
              hint="TT.MM.JJJJ"
              value={row.from}
              onChange={(from) => {
                update(index, { from });
              }}
              error={errors[`${name}.${String(index)}.from`]}
            />
          )}
          <TextField
            label={index === 0 ? valueLabel : `${valueLabel} (Änderung ${String(index)})`}
            {...(valueHint ? { hint: valueHint } : {})}
            inputMode={inputMode}
            value={row.value}
            onChange={(value) => {
              update(index, { value });
            }}
            error={errors[`${name}.${String(index)}.value`]}
          />
          {index > 0 && (
            <button
              type="button"
              className="button secondary"
              aria-label={`Änderung ${String(index)} entfernen`}
              onClick={() => {
                onChange(rows.filter((_, i) => i !== index));
              }}
            >
              Entfernen
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        className="button secondary"
        onClick={() => {
          onChange([...rows, { key: newKey(), from: '', value: '' }]);
        }}
      >
        {addLabel}
      </button>
      {warning && (
        <p className="field-warning" role="status">
          {warning}
        </p>
      )}
    </fieldset>
  );
}
