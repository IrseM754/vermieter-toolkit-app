import { expect, test, type Page } from '@playwright/test';

async function setUp(page: Page) {
  await page.goto('/#/objekte/neu');
  await page.getByLabel('Name des Objekts').fill('Musterhaus');
  await page.getByLabel('Straße und Hausnummer', { exact: true }).fill('Musterstraße 1');
  await page.getByLabel('PLZ', { exact: true }).fill('12345');
  await page.getByLabel('Ort', { exact: true }).fill('Musterstadt');
  await page.getByLabel('Bezeichnung Einheit 1').fill('EG');
  await page.getByLabel('Wohnfläche in m²').first().fill('60');
  await page.getByLabel('Name (Absender)').fill('Erika Vermieterin');
  await page.getByLabel('Straße und Hausnummer (Absender)').fill('Musterstraße 2');
  await page.getByLabel('PLZ (Absender)').fill('12345');
  await page.getByLabel('Ort (Absender)').fill('Musterstadt');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('link', { name: 'Mietverhältnisse (Musterhaus)' }).click();
  await page.getByRole('link', { name: 'Neues Mietverhältnis' }).click();
  await page.getByLabel('Mieter').fill('Erika Mustermann');
  await page.getByLabel('Mietbeginn').fill('01.01.2020');
  await page.getByLabel('Betrag in €', { exact: true }).fill('150');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('link', { name: 'Neues Mietverhältnis' })).toBeVisible();
}

async function newStatement(page: Page, start: string, end: string) {
  await page.getByRole('link', { name: 'Abrechnungen' }).click();
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();
  await page.getByLabel('Abrechnungszeitraum von').fill(start);
  await page.getByLabel('Abrechnungszeitraum bis').fill(end);
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();
  await expect(page).toHaveURL(/objekt$/);
}

test('review: a missing sender blocks finalising (T-54.1)', async ({ page }) => {
  await page.goto('/#/objekte/neu');
  await page.getByLabel('Name des Objekts').fill('Musterhaus');
  await page.getByLabel('Straße und Hausnummer', { exact: true }).fill('Musterstraße 1');
  await page.getByLabel('PLZ', { exact: true }).fill('12345');
  await page.getByLabel('Ort', { exact: true }).fill('Musterstadt');
  await page.getByLabel('Bezeichnung Einheit 1').fill('EG');
  await page.getByLabel('Wohnfläche in m²').first().fill('60');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('link', { name: 'Mietverhältnisse (Musterhaus)' })).toBeVisible();
  await newStatement(page, '01.01.2024', '31.12.2024');
  await page.getByRole('link', { name: 'Prüfung' }).click();
  const issue = page.getByRole('listitem').filter({ hasText: 'fehlt der Absender' });
  await expect(issue).toBeVisible();
  await issue.getByRole('link', { name: 'Absender eintragen' }).click();
  await page.getByLabel('Name (Absender)').fill('Erika Vermieterin');
  await page.getByLabel('Straße und Hausnummer (Absender)').fill('Musterstraße 2');
  await page.getByLabel('PLZ (Absender)').fill('12345');
  await page.getByLabel('Ort (Absender)').fill('Musterstadt');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/pruefung$/);
  await expect(page.getByText('fehlt der Absender', { exact: false })).toHaveCount(0);
});

test('review: errors block finalising', async ({ page }) => {
  await setUp(page);
  // A period far in the future has not ended yet → error.
  await newStatement(page, '01.01.2099', '31.12.2099');
  await page.getByRole('link', { name: 'Prüfung' }).click();
  await expect(page.getByRole('heading', { name: 'Fehler', exact: true })).toBeVisible();
  await expect(page.getByText('Bitte zuerst die Fehler beheben.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrechnung abschließen …' })).toBeDisabled();
});

test('review: warnings need confirmation, then the statement is locked', async ({ page }) => {
  await setUp(page);
  await newStatement(page, '01.01.2024', '31.12.2024');
  await page.getByRole('link', { name: 'Kosten erfassen', exact: true }).click();
  await page.getByRole('link', { name: 'Kostenposition hinzufügen' }).click();
  await page.getByLabel('Kostenart').selectOption({ label: 'Nr. 7: Aufzug' });
  await page.getByLabel('Bezeichnung').fill('Aufzugwartung');
  await page.getByLabel('Betrag für das ganze Haus in €').fill('600');
  await page.getByLabel('Verteilerschlüssel').selectOption({ label: 'Wohnfläche' });
  await page.getByLabel('Im Mietvertrag als umlegbar vereinbart').uncheck();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/kosten$/);

  await page.getByRole('link', { name: 'Prüfung' }).click();
  const warning = page.getByRole('listitem').filter({ hasText: '„Aufzugwartung“ (600,00 €)' });
  await expect(warning).toBeVisible();
  await expect(warning.getByText('Regel noch nicht geprüft (LR-01)')).toBeVisible();
  await expect(warning.getByRole('link', { name: 'Position bearbeiten' })).toHaveAttribute(
    'href',
    /kosten\//,
  );

  const finalize = page.getByRole('button', { name: 'Abrechnung abschließen …' });
  await expect(finalize).toBeDisabled();
  await page.getByLabel('Ich habe alle Hinweise gelesen und geprüft.').check();
  await finalize.click();
  await page.getByRole('button', { name: 'Ja, abschließen' }).click();
  await expect(page.getByRole('status')).toContainText('Abgeschlossen am');

  await page.getByRole('link', { name: 'Kosten erfassen', exact: true }).click();
  await expect(
    page.getByText('Diese Abrechnung ist abgeschlossen und kann nicht mehr geändert werden.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kostenposition hinzufügen' })).toHaveCount(0);
  // Read-only item page and payments step (T-49.4).
  await page.getByRole('link', { name: 'Aufzugwartung' }).click();
  await expect(page.getByLabel('Betrag für das ganze Haus in €')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Speichern' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Kostenposition löschen …' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Zurück' }).click();
  await page.getByRole('link', { name: 'Vorauszahlungen & Zahlungen' }).click();
  await expect(
    page.getByLabel('Tatsächlich erhalten von Erika Mustermann in € (optional)'),
  ).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Zahlungen speichern' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Abrechnungen', exact: true }).first().click();
  await expect(page.getByText('abgeschlossen · 1 Kostenposition')).toBeVisible();

  // The finalised statement is frozen: deleting the tenancy later does not change it (T-49.1).
  await page.getByRole('link', { name: 'Objekte' }).click();
  await page.getByRole('link', { name: 'Mietverhältnisse (Musterhaus)' }).click();
  await page.getByRole('link', { name: /Erika Mustermann/ }).click();
  await page.getByRole('button', { name: 'Mietverhältnis löschen …' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByText('Kein Mietverhältnis erfasst (gilt als Leerstand).')).toBeVisible();
  await page.getByRole('link', { name: 'Abrechnungen', exact: true }).first().click();
  await page.getByRole('link', { name: 'Abrechnung 2024' }).click();
  await page.getByRole('link', { name: 'Ergebnis' }).click();
  await expect(page.getByRole('region', { name: 'EG: Erika Mustermann' })).toBeVisible();
});

test('a final statement can be corrected as a new draft (T-45b)', async ({ page }) => {
  await setUp(page);
  await newStatement(page, '01.01.2024', '31.12.2024');
  await page.getByRole('link', { name: 'Kosten erfassen', exact: true }).click();
  await page.getByRole('link', { name: 'Kostenposition hinzufügen' }).click();
  await page
    .getByLabel('Kostenart')
    .selectOption({ label: 'Nr. 1: Grundsteuer / laufende öffentliche Lasten' });
  await page.getByLabel('Bezeichnung').fill('Grundsteuer 2024');
  await page.getByLabel('Betrag für das ganze Haus in €').fill('300');
  await page.getByLabel('Verteilerschlüssel').selectOption({ label: 'Wohnfläche' });
  await page.getByLabel('Im Mietvertrag als umlegbar vereinbart').check();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await page.getByRole('link', { name: 'Prüfung' }).click();
  // The statement date in the past triggers no error; tick the warnings checkbox if shown.
  await expect(page.getByRole('heading', { level: 2, name: /^Schritt / })).toContainText('Prüfung');
  const confirm = page.getByLabel('Ich habe alle Hinweise gelesen und geprüft.');
  if ((await confirm.count()) > 0) await confirm.check();
  await page.getByRole('button', { name: 'Abrechnung abschließen …' }).click();
  await page.getByRole('button', { name: 'Ja, abschließen' }).click();
  await expect(page.getByRole('status')).toContainText('Abgeschlossen am');

  await page.getByRole('button', { name: 'Als Kopie neu bearbeiten' }).click();
  await expect(page).toHaveURL(/objekt$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Abrechnung 2024 (Korrektur)');
  await page.getByRole('link', { name: 'Kosten erfassen', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Grundsteuer 2024' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kostenposition hinzufügen' })).toBeVisible();

  await page.getByRole('link', { name: 'Abrechnungen', exact: true }).first().click();
  await expect(page.getByRole('link', { name: 'Abrechnung 2024', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abrechnung 2024 (Korrektur)' })).toBeVisible();
});
