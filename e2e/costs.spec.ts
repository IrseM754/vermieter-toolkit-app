import { expect, test, type Page } from '@playwright/test';

async function createDraft(page: Page) {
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
  await expect(page.getByRole('link', { name: 'Mietverhältnisse (Musterhaus)' })).toBeVisible();
  await page.getByRole('link', { name: 'Abrechnungen' }).click();
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();
  await page.getByLabel('Abrechnungszeitraum von').fill('01.01.2025');
  await page.getByLabel('Abrechnungszeitraum bis').fill('31.12.2025');
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();
  await expect(page).toHaveURL(/objekt$/);
  await page.getByRole('link', { name: 'Kosten erfassen', exact: true }).click();
}

test('add, edit and delete cost items with help texts and hints', async ({ page }) => {
  await createDraft(page);
  await expect(page.getByText('Noch keine Kostenposition erfasst.')).toBeVisible();

  await page.getByRole('link', { name: 'Kostenposition hinzufügen' }).click();
  // Each form section names its unverified rules (T-49.16)
  await expect(page.getByText('Regel noch nicht geprüft (LR-01, LR-05, LR-16)')).toBeVisible();
  await expect(page.getByText('Regel noch nicht geprüft (LR-09)')).toBeVisible();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Bitte eine Kostenart auswählen.')).toBeVisible();

  await page
    .getByLabel('Kostenart')
    .selectOption({ label: 'Nr. 1: Grundsteuer / laufende öffentliche Lasten' });
  await expect(page.getByText('vor allem die Grundsteuer', { exact: false })).toBeVisible();
  await page.getByLabel('Bezeichnung').fill('Grundsteuer 2025');
  await page.getByLabel('Betrag für das ganze Haus in €').fill('480,00');
  await page.getByLabel('Verteilerschlüssel').selectOption({ label: 'Wohnfläche' });
  await page.getByRole('button', { name: 'Speichern' }).click();

  await expect(page).toHaveURL(/kosten$/);
  await expect(page.getByRole('link', { name: 'Grundsteuer 2025' })).toBeVisible();

  await page.getByRole('link', { name: 'Kostenposition hinzufügen' }).click();
  await page.getByLabel('Kostenart').selectOption({ label: 'Nr. 2: Wasserversorgung' });
  await page.getByLabel('Bezeichnung').fill('Wasser Stadtwerke');
  await page.getByLabel('Betrag für das ganze Haus in €').fill('1.000');
  await page.getByLabel('Verteilerschlüssel').selectOption({ label: 'Verbrauch je Einheit' });
  await page.getByLabel('Verbrauch EG').fill('30.000');
  await page.getByLabel('Verbrauch OG').fill('20000');
  await page.getByLabel('Im Mietvertrag als umlegbar vereinbart').uncheck();
  await expect(page.getByRole('heading', { name: 'Hinweise zu dieser Position' })).toBeVisible();
  await expect(page.getByText('nicht im Mietvertrag vereinbart', { exact: false })).toBeVisible();
  await page.getByLabel('Im Mietvertrag als umlegbar vereinbart').check();
  await page.getByRole('button', { name: 'Speichern' }).click();

  await expect(
    page.getByRole('row', { name: /Wasser Stadtwerke.*Verbrauch.*1\.000,00 €/ }),
  ).toBeVisible();
  await expect(page.getByRole('row', { name: /Summe.*1\.480,00 €/ })).toBeVisible();

  await page.getByRole('link', { name: 'Grundsteuer 2025' }).click();
  await expect(page.getByLabel('Betrag für das ganze Haus in €')).toHaveValue('480,00');
  await page.getByLabel('Betrag für das ganze Haus in €').fill('500');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('row', { name: /Summe.*1\.500,00 €/ })).toBeVisible();

  await page.getByRole('link', { name: 'Wasser Stadtwerke' }).click();
  await page.getByRole('button', { name: 'Kostenposition löschen …' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page).toHaveURL(/kosten$/);
  await expect(page.getByRole('link', { name: 'Wasser Stadtwerke' })).toHaveCount(0);
  await expect(page.getByRole('row', { name: /Summe.*500,00 €/ })).toBeVisible();
});
