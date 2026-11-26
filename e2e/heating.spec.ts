import { expect, test, type Page } from '@playwright/test';

async function createDraftWithTenants(page: Page) {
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
  for (const [unit, name] of [
    ['EG', 'Erika Mustermann'],
    ['OG', 'Max Mustermann'],
  ] as const) {
    await page.getByRole('link', { name: 'Neues Mietverhältnis' }).click();
    await page.getByLabel('Einheit').selectOption({ label: unit });
    await page.getByLabel('Mieter').fill(name);
    await page.getByLabel('Mietbeginn').fill('01.01.2024');
    await page.getByLabel('Betrag in €', { exact: true }).fill('150');
    await page.getByRole('button', { name: 'Speichern' }).click();
    await expect(page.getByRole('link', { name: 'Neues Mietverhältnis' })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Abrechnungen' }).click();
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();
  await page.getByLabel('Abrechnungszeitraum von').fill('01.01.2025');
  await page.getByLabel('Abrechnungszeitraum bis').fill('31.12.2025');
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();
  await expect(page).toHaveURL(/objekt$/);
  await page.getByRole('link', { name: 'Heizkosten', exact: true }).click();
}

test('heating costs from the provider result and as a manual split', async ({ page }) => {
  await createDraftWithTenants(page);
  await expect(page.getByText('Noch keine Heiz- oder Warmwasserkosten erfasst.')).toBeVisible();

  await page.getByRole('link', { name: 'Heizkosten erfassen' }).click();
  await page.getByLabel('Bezeichnung').fill('Heizung laut ista');
  await page.getByLabel('Gesamtkosten für das ganze Haus in €').fill('3.000');
  await page.getByLabel('Betrag EG: Erika Mustermann in €').fill('1.800');
  await page.getByLabel('Betrag OG: Max Mustermann in €').fill('1.100');
  await expect(page.getByText('Summe der Einzelbeträge: 2.900,00 €')).toBeVisible();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Differenz 100,00 €', { exact: false })).toBeVisible();

  await page.getByLabel('Betrag OG: Max Mustermann in €').fill('1.200');
  await page.getByLabel('Verbrauchsanteil laut Abrechnung in % (optional)').fill('40');
  await expect(
    page.getByText('Verbrauchsanteil 40 % liegt außerhalb', { exact: false }),
  ).toBeVisible();
  await page.getByLabel('Verbrauchsanteil laut Abrechnung in % (optional)').fill('70');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/heizkosten$/);
  await expect(
    page.getByRole('row', { name: /Heizung laut ista.*Einzelbetrag laut Abrechnung.*3\.000,00 €/ }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Heizkosten erfassen' }).click();
  await page.getByLabel('Kostenart').selectOption({ label: 'Nr. 5: Warmwasser' });
  await page.getByLabel('Bezeichnung').fill('Warmwasser selbst verteilt');
  await page.getByLabel('Gesamtkosten für das ganze Haus in €').fill('500');
  await page
    .getByLabel('Verfahren')
    .selectOption({ label: 'Selbst aufteilen (Verbrauch und Wohnfläche)' });
  await page.getByLabel('Anteil nach Verbrauch in %').fill('70');
  await page.getByLabel('Verbrauch EG').fill('30');
  await page.getByLabel('Verbrauch OG').fill('20');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByRole('row', { name: /Warmwasser selbst verteilt.*70 % Verbrauch.*500,00 €/ }),
  ).toBeVisible();

  // Heating items stay off the general cost list, and the cost form offers no heating category.
  await page.getByRole('link', { name: 'Kosten erfassen', exact: true }).click();
  await expect(page.getByText('Noch keine Kostenposition erfasst.')).toBeVisible();
  await page.getByRole('link', { name: 'Kostenposition hinzufügen' }).click();
  await expect(page.getByLabel('Kostenart').locator('option', { hasText: 'Heizung' })).toHaveCount(
    0,
  );

  await page.goBack();
  await page.getByRole('link', { name: 'Heizkosten', exact: true }).click();
  await page.getByRole('link', { name: 'Heizung laut ista' }).click();
  await expect(page.getByLabel('Betrag OG: Max Mustermann in €')).toHaveValue('1.200,00');
  await page.getByRole('button', { name: 'Position löschen …' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByRole('link', { name: 'Heizung laut ista' })).toHaveCount(0);
});

test('deleting a tenancy that a draft uses shows a warning (T-49.2)', async ({ page }) => {
  await createDraftWithTenants(page);
  await page.getByRole('link', { name: 'Heizkosten erfassen' }).click();
  await page.getByLabel('Bezeichnung').fill('Heizung laut ista');
  await page.getByLabel('Gesamtkosten für das ganze Haus in €').fill('1.000');
  await page.getByLabel('Betrag EG: Erika Mustermann in €').fill('600');
  await page.getByLabel('Betrag OG: Max Mustermann in €').fill('400');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/heizkosten$/);

  await page.getByRole('link', { name: 'Objekte' }).click();
  await page.getByRole('link', { name: 'Mietverhältnisse (Musterhaus)' }).click();
  await page.getByRole('link', { name: /Max Mustermann/ }).click();
  await page.getByRole('button', { name: 'Mietverhältnis löschen …' }).click();
  await expect(
    page.getByText('Dieses Mietverhältnis wird in „Abrechnung 2025“ verwendet', { exact: false }),
  ).toBeVisible();
});

test('Ergebnis lists the blocking problems (T-49.18)', async ({ page }) => {
  await createDraftWithTenants(page);
  await page.getByRole('link', { name: 'Heizkosten erfassen' }).click();
  await page.getByLabel('Bezeichnung').fill('Heizung laut ista');
  await page.getByLabel('Gesamtkosten für das ganze Haus in €').fill('3.000');
  await page.getByLabel('Betrag EG: Erika Mustermann in €').fill('1.800');
  await page.getByLabel('Betrag OG: Max Mustermann in €').fill('1.200');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/heizkosten$/);
  const wizard = page.url();

  // Delete a tenancy the provider result refers to → the result cannot be computed.
  await page.getByRole('link', { name: 'Objekte' }).click();
  await page.getByRole('link', { name: 'Mietverhältnisse (Musterhaus)' }).click();
  await page.getByRole('link', { name: 'Max Mustermann' }).click();
  await page.getByRole('button', { name: 'Mietverhältnis löschen …' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByRole('link', { name: 'Neues Mietverhältnis' })).toBeVisible();

  await page.goto(wizard.replace(/heizkosten$/, 'ergebnis'));
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Die Abrechnung kann noch nicht berechnet werden.');
  await expect(alert.getByRole('listitem')).not.toHaveCount(0);
  await expect(alert.getByRole('link', { name: 'Position bearbeiten' })).toBeVisible();
});

test('interim reading on tenant change: consumption per tenant + area (T-44b)', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Beispieldaten laden' }).click();
  await expect(page).toHaveURL(/objekt$/);
  await page.goto(page.url().replace(/objekt$/, 'heizkosten'));

  await page.getByRole('link', { name: 'Heizkosten erfassen' }).click();
  await page.getByLabel('Kostenart').selectOption({ label: 'Nr. 5: Warmwasser' });
  await page.getByLabel('Bezeichnung').fill('Warmwasser mit Zwischenablesung');
  await page.getByLabel('Gesamtkosten für das ganze Haus in €').fill('1.000');
  await page.getByLabel('Verfahren').selectOption({ value: 'interim' });
  await page.getByLabel('Anteil nach Verbrauch in %').fill('70');
  await page.getByLabel('Verbrauch Erdgeschoss').fill('300');
  await page.getByLabel('Verbrauch 1. Obergeschoss: Lieschen Müller').fill('120');
  await page.getByRole('button', { name: 'Speichern' }).click();
  // every tenancy needs a reading; the landlord's stays optional
  await expect(
    page.getByText('Bitte den Verbrauch für 1. Obergeschoss: Otto Normalverbraucher'),
  ).toBeVisible();
  await expect(page.getByText('Bitte den Verbrauch für Vermieter')).toHaveCount(0);

  await page.getByLabel('Verbrauch 1. Obergeschoss: Otto Normalverbraucher').fill('60');
  await page.getByLabel('Verbrauch Dachgeschoss').fill('120');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/heizkosten$/);
  await expect(
    page.getByRole('row', { name: /Warmwasser mit Zwischenablesung.*70 %.*1\.000,00 €/ }),
  ).toBeVisible();

  // The (collapsed) Rechenweg shows the readings part and the area part.
  await page.goto(page.url().replace(/heizkosten$/, 'ergebnis'));
  await expect(
    page.getByText('Verbrauchsanteil 700,00 € × 300 / 600', { exact: false }).first(),
  ).toBeAttached();

  // Re-opening the item shows the stored readings.
  await page.goto(page.url().replace(/ergebnis$/, 'heizkosten'));
  await page.getByRole('link', { name: 'Warmwasser mit Zwischenablesung' }).click();
  await expect(page.getByLabel('Verfahren')).toHaveValue('interim');
  await expect(page.getByLabel('Verbrauch Dachgeschoss')).toHaveValue('120');
});
