import { expect, test } from '@playwright/test';

/*
 * Hand calculation (independent of the app):
 * EG 60 m² let all year (365 days) → 21.900 m²-days; OG 40 m² empty 01.01.–30.06. (181 days,
 * 7.240 → landlord) and let from 01.07. (184 days, 7.360). Total 100 m² × 365 = 36.500.
 * Grundsteuer 1.000,00 €: Erika 600,00 €; Max 201,6438… → 201,64 €; landlord 198,3561… → 198,36 €
 * (the remaining cent goes to the largest remainder).
 * Advances: Erika 12 × 100,00 = 1.200,00 → Guthaben 600,00 €; Max 6 × 50,00 = 300,00 → Guthaben 98,36 €.
 */
test('result per tenant with Rechenweg and the landlord share', async ({ page }) => {
  await page.goto('/#/objekte/neu');
  await page.getByLabel('Name des Objekts').fill('Musterhaus');
  await page.getByLabel('Straße und Hausnummer', { exact: true }).fill('Musterstraße 1');
  await page.getByLabel('PLZ', { exact: true }).fill('12345');
  await page.getByLabel('Ort', { exact: true }).fill('Musterstadt');
  await page.getByLabel('Bezeichnung Einheit 1').fill('EG');
  await page.getByLabel('Wohnfläche in m²').first().fill('60');
  await page.getByRole('button', { name: 'Einheit hinzufügen' }).click();
  await page.getByLabel('Bezeichnung Einheit 2').fill('OG');
  await page.getByLabel('Wohnfläche in m²').nth(1).fill('40');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('link', { name: 'Mietverhältnisse (Musterhaus)' }).click();
  for (const [unit, name, start, advance] of [
    ['EG', 'Erika Mustermann', '01.01.2024', '100'],
    ['OG', 'Max Mustermann', '01.07.2025', '50'],
  ] as const) {
    await page.getByRole('link', { name: 'Neues Mietverhältnis' }).click();
    await page.getByLabel('Einheit').selectOption({ label: unit });
    await page.getByLabel('Mieter').fill(name);
    await page.getByLabel('Mietbeginn').fill(start);
    await page.getByLabel('Betrag in €', { exact: true }).fill(advance);
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('link', { name: 'Neues Mietverhältnis' })).toBeVisible();
  }

  await page.getByRole('link', { name: 'Abrechnungen' }).click();
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();
  await page.getByLabel('Abrechnungszeitraum von').fill('01.01.2025');
  await page.getByLabel('Abrechnungszeitraum bis').fill('31.12.2025');
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();
  await page.getByRole('link', { name: 'Kosten erfassen', exact: true }).click();
  await page.getByRole('link', { name: 'Kostenposition hinzufügen' }).click();
  await page
    .getByLabel('Kostenart')
    .selectOption({ label: 'Nr. 1: Grundsteuer / laufende öffentliche Lasten' });
  await page.getByLabel('Bezeichnung').fill('Grundsteuer 2025');
  await page.getByLabel('Betrag für das ganze Haus in €').fill('1.000');
  await page.getByLabel('Verteilerschlüssel').selectOption({ label: 'Wohnfläche' });
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/kosten$/);

  await page.getByRole('link', { name: 'Ergebnis' }).click();
  await expect(page.getByText('Regel noch nicht geprüft', { exact: false }).first()).toBeVisible();

  await expect(
    page.getByText(
      'Einwendungen gegen die Abrechnung können die Mieter bis zum Ablauf des 12. Monats',
      {
        exact: false,
      },
    ),
  ).toBeVisible();
  const erika = page.getByRole('region', { name: 'EG: Erika Mustermann' });
  await expect(erika.getByText('01.01.2025 – 31.12.2025 (365 Tage)')).toBeVisible();
  await expect(erika.getByRole('row', { name: /Summe Kosten Mieter.*600,00 €/ })).toBeVisible();
  await expect(
    erika.getByRole('row', { name: /Abzüglich Vorauszahlungen laut Vertrag.*1\.200,00 €/ }),
  ).toBeVisible();
  await expect(erika.getByRole('row', { name: /Ergebnis.*Guthaben 600,00 €/ })).toBeVisible();
  await erika.getByText('Rechenweg anzeigen').click();
  await expect(erika.getByText('Wohnfläche', { exact: true })).toBeVisible();
  await expect(erika.getByText(/1\.000,00 € × .* = 600,00 €/)).toBeVisible();

  const max = page.getByRole('region', { name: 'OG: Max Mustermann' });
  await expect(max.getByText('01.07.2025 – 31.12.2025 (184 Tage)')).toBeVisible();
  await expect(max.getByRole('row', { name: /Summe Kosten Mieter.*201,64 €/ })).toBeVisible();
  await expect(max.getByRole('row', { name: /Ergebnis.*Guthaben 98,36 €/ })).toBeVisible();

  await expect(
    page.getByRole('region', { name: 'Ihr Anteil als Vermieter' }).getByText('198,36 €'),
  ).toBeVisible();
});
