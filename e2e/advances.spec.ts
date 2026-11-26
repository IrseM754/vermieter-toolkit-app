import { expect, test } from '@playwright/test';

test('advances: scheduled amount per tenancy and the amount actually received', async ({
  page,
}) => {
  await page.goto('/#/objekte/neu');
  await page.getByLabel('Name des Objekts').fill('Musterhaus');
  await page.getByLabel('Straße und Hausnummer', { exact: true }).fill('Musterstraße 1');
  await page.getByLabel('PLZ', { exact: true }).fill('12345');
  await page.getByLabel('Ort', { exact: true }).fill('Musterstadt');
  await page.getByLabel('Bezeichnung Einheit 1').fill('EG');
  await page.getByLabel('Wohnfläche in m²').first().fill('60');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('link', { name: 'Mietverhältnisse (Musterhaus)' }).click();
  await page.getByRole('link', { name: 'Neues Mietverhältnis' }).click();
  await page.getByLabel('Mieter').fill('Erika Mustermann');
  await page.getByLabel('Mietbeginn').fill('16.06.2025');
  await page.getByLabel('Betrag in €', { exact: true }).fill('150');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('link', { name: 'Neues Mietverhältnis' })).toBeVisible();

  await page.getByRole('link', { name: 'Abrechnungen' }).click();
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();
  await page.getByLabel('Abrechnungszeitraum von').fill('01.01.2025');
  await page.getByLabel('Abrechnungszeitraum bis').fill('31.12.2025');
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();
  await expect(page).toHaveURL(/objekt$/);
  await page.getByRole('link', { name: 'Vorauszahlungen & Zahlungen' }).click();

  // June: 15 of 30 days → 75,00 €; July–December: 6 × 150,00 € → total 975,00 €.
  await expect(page.getByText('Vorauszahlungen laut Vertrag (Soll): 975,00 €')).toBeVisible();
  await page.getByText('Monate anzeigen').click();
  await expect(page.getByText('Juni 2025: 75,00 € (15 von 30 Tagen)')).toBeVisible();

  const received = page.getByLabel('Tatsächlich erhalten von Erika Mustermann in € (optional)');
  await received.fill('-1');
  await page.getByRole('button', { name: 'Zahlungen speichern' }).click();
  await expect(page.getByText('Bitte einen Betrag ab 0 angeben', { exact: false })).toBeVisible();
  await received.fill('150');
  await expect(
    page.getByText('Das ist der Betrag für einen Monat.', { exact: false }),
  ).toBeVisible();
  await received.fill('900');
  await expect(page.getByText('Das ist der Betrag für einen Monat.', { exact: false })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Zahlungen speichern' }).click();
  await expect(page.getByRole('status')).toHaveText('Gespeichert.');

  await page.reload();
  await expect(received).toHaveValue('900,00');
});
