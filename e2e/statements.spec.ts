import { expect, test } from '@playwright/test';

test('create a statement draft and walk the wizard', async ({ page }) => {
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
  await page.getByLabel('Mietbeginn').fill('01.03.2025');
  await page.getByLabel('Betrag in €', { exact: true }).fill('150');
  await page.getByRole('button', { name: 'Speichern' }).click();

  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Abrechnungen' })
    .click();
  await expect(page.getByText('Noch keine Abrechnung angelegt.')).toBeVisible();
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();

  await page.getByLabel('Abrechnungszeitraum von').fill('01.01.2025');
  await page.getByLabel('Abrechnungszeitraum bis').fill('31.12.2024');
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();
  await expect(page.getByText('Das Ende des Zeitraums liegt vor dem Beginn.')).toBeVisible();
  await page.getByLabel('Abrechnungszeitraum bis').fill('31.12.2025');
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();

  await expect(page).toHaveURL(/#\/abrechnung\/[^/]+\/objekt$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Abrechnung 2025');
  await expect(
    page.getByText('Die Abrechnung muss den Mietern spätestens am 31.12.2026 zugegangen sein.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Schritte der Abrechnung' }).getByRole('link'),
  ).toHaveCount(8);
  await expect(page.getByRole('heading', { level: 2, name: /^Schritt / })).toHaveText(
    'Schritt 1 von 8: Objekt & Einheiten',
  );
  await expect(page.getByRole('cell', { name: '60,00 m²' })).toBeVisible();

  await page.getByRole('link', { name: 'Weiter' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^Schritt / })).toHaveText(
    'Schritt 2 von 8: Mietverhältnisse im Zeitraum',
  );
  await expect(page.getByRole('cell', { name: '01.03.2025 – 31.12.2025' })).toBeVisible();
  await page.getByRole('link', { name: 'Zurück' }).click();
  await expect(page).toHaveURL(/objekt$/);

  await page.getByRole('link', { name: 'Abrechnungen', exact: true }).first().click();
  await expect(page.getByRole('link', { name: 'Abrechnung 2025' })).toBeVisible();
  await expect(page.getByText('Entwurf, Frist 31.12.2026 · 0 Kostenpositionen')).toBeVisible();

  // A second statement for the same period: warning, then delete the extra draft (T-49.15).
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();
  await page.getByLabel('Abrechnungszeitraum von').fill('01.01.2025');
  await page.getByLabel('Abrechnungszeitraum bis').fill('31.12.2025');
  await expect(
    page.getByText('Für diesen Zeitraum gibt es schon „Abrechnung 2025“', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();
  await expect(page).toHaveURL(/objekt$/);
  await page.getByRole('button', { name: 'Entwurf löschen …' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page).toHaveURL(/#\/abrechnungen$/);
  await expect(page.getByRole('link', { name: 'Abrechnung 2025' })).toHaveCount(1);
});
