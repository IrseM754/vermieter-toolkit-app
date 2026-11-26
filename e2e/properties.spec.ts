import { expect, test, type Page } from '@playwright/test';

async function fillNewProperty(page: Page) {
  await page.goto('/#/objekte');
  await expect(page.getByText('Noch kein Objekt angelegt.')).toBeVisible();
  await page.getByRole('link', { name: 'Neues Objekt anlegen' }).click();
  await page.getByLabel('Name des Objekts').fill('Musterhaus');
  await page.getByLabel('Straße und Hausnummer', { exact: true }).fill('Musterstraße 1');
  await page.getByLabel('PLZ', { exact: true }).fill('12345');
  await page.getByLabel('Ort', { exact: true }).fill('Musterstadt');
  await page.getByLabel('Bezeichnung Einheit 1').fill('EG links');
  await page.getByLabel('Wohnfläche in m²').first().fill('60,5');
}

test('create a property with two units, with validation in German', async ({ page }) => {
  await fillNewProperty(page);
  await page.getByRole('button', { name: 'Einheit hinzufügen' }).click();
  await page.getByLabel('Bezeichnung Einheit 2').fill('OG');
  await page.getByLabel('Wohnfläche in m²').nth(1).fill('40.0'); // English decimal point

  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('alert')).toHaveText('Bitte die markierten Felder prüfen.');
  await expect(page.getByText('Bitte die Fläche in m² angeben, z. B. 60 oder 60,5.')).toBeVisible();

  await page.getByLabel('Wohnfläche in m²').nth(1).fill('40');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/#\/objekte$/);
  await expect(page.getByRole('link', { name: 'Musterhaus', exact: true })).toBeVisible();
  await expect(page.getByText('2 Einheiten, 100,50 m² Wohnfläche')).toBeVisible();

  // Stored locally: still there after a reload
  await page.reload();
  await expect(page.getByText('2 Einheiten, 100,50 m² Wohnfläche')).toBeVisible();
});

test('edit a property and delete it after confirmation', async ({ page }) => {
  await fillNewProperty(page);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('link', { name: 'Musterhaus', exact: true }).click();

  await expect(page.getByLabel('Wohnfläche in m²')).toHaveValue('60,50');
  await page.getByLabel('Bezeichnung Einheit 1').fill('Erdgeschoss');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('link', { name: 'Musterhaus', exact: true }).click();
  await expect(page.getByLabel('Bezeichnung Einheit 1')).toHaveValue('Erdgeschoss');

  await page.getByRole('button', { name: 'Objekt löschen …' }).click();
  await page.getByRole('button', { name: 'Nicht löschen' }).click();
  await page.getByRole('button', { name: 'Objekt löschen …' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page).toHaveURL(/#\/objekte$/);
  await expect(page.getByText('Noch kein Objekt angelegt.')).toBeVisible();
});

test('an unknown property id shows a German error', async ({ page }) => {
  await page.goto('/#/objekte/gibt-es-nicht');
  await expect(page.getByRole('alert')).toContainText('nicht gefunden');
});
