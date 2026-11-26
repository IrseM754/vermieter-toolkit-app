import { expect, test, type Page } from '@playwright/test';

async function createProperty(page: Page) {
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
}

async function addTenancy(page: Page, names: string, start: string, end = '') {
  await page.getByRole('link', { name: 'Neues Mietverhältnis' }).click();
  await page.getByLabel('Mieter').fill(names);
  await page.getByLabel('Mietbeginn').fill(start);
  if (end) await page.getByLabel('Mietende (leer = läuft noch)').fill(end);
  await page.getByLabel('Betrag in €', { exact: true }).fill('150');
}

test('add a tenancy with changes over time, then edit and delete it', async ({ page }) => {
  await createProperty(page);
  await expect(page.getByText('Kein Mietverhältnis erfasst (gilt als Leerstand).')).toHaveCount(2);

  await addTenancy(page, 'Erika Mustermann\nMax Mustermann', '01.03.2024');
  await page.getByLabel('Personen', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Änderung der Personenzahl hinzufügen' }).click();
  await page.getByLabel('Ab (Änderung 1)').first().fill('01.10.2024');
  await page.getByLabel('Personen (Änderung 1)').fill('3');
  await page.getByRole('button', { name: 'Änderung der Vorauszahlung hinzufügen' }).click();
  await page.getByLabel('Ab (Änderung 1)').nth(1).fill('15.01.2025');
  await page.getByLabel('Betrag in € (Änderung 1)').fill('175,50');
  await page.getByRole('button', { name: 'Speichern' }).click();

  const eg = page.getByRole('region', { name: 'EG' });
  await expect(eg.getByRole('link', { name: 'Erika Mustermann, Max Mustermann' })).toBeVisible();
  await expect(eg).toContainText('seit 01.03.2024');

  // Reopen: everything was stored, changes keep their dates
  await eg.getByRole('link', { name: 'Erika Mustermann, Max Mustermann' }).click();
  await expect(page.getByLabel('Personen (Änderung 1)')).toHaveValue('3');
  await expect(page.getByLabel('Betrag in € (Änderung 1)')).toHaveValue('175,50');
  await page.getByLabel('Mietende (leer = läuft noch)').fill('31.12.2025');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(eg).toContainText('01.03.2024 – 31.12.2025');

  await eg.getByRole('link', { name: 'Erika Mustermann, Max Mustermann' }).click();
  await page.getByRole('button', { name: 'Mietverhältnis löschen …' }).click();
  await page.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByText('Kein Mietverhältnis erfasst (gilt als Leerstand).')).toHaveCount(2);
});

test('German field errors and the overlap check', async ({ page }) => {
  await createProperty(page);
  await addTenancy(page, 'Erika Mustermann', '2024-03-01'); // ISO instead of German
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByText('Bitte ein Datum im Format TT.MM.JJJJ angeben, z. B. 01.03.2024.'),
  ).toBeVisible();
  await page.getByLabel('Mietbeginn').fill('01.01.2020');
  await page.getByLabel('Mietende (leer = läuft noch)').fill('30.06.2024');
  await page.getByRole('button', { name: 'Speichern' }).click();

  await addTenancy(page, 'Max Mustermann', '01.06.2024'); // same unit EG, overlaps June
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Überschneidung mit dem Mietverhältnis von Erika Mustermann (ab 01.01.2020, bis 30.06.2024)',
  );
  await page.getByLabel('Mietbeginn').fill('01.07.2024');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('region', { name: 'EG' }).getByRole('link')).toHaveCount(2);
});

test('own use hides the advance payments', async ({ page }) => {
  await createProperty(page);
  await page.getByRole('link', { name: 'Neues Mietverhältnis' }).click();
  await page.getByLabel(/Eigennutzung/).check();
  await expect(page.getByText('Monatliche Nebenkosten-Vorauszahlung')).toHaveCount(0);
  await page.getByLabel('Name (Eigennutzung)').fill('Max Mustermann');
  await page.getByLabel('Mietbeginn').fill('01.01.2023');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('region', { name: 'EG' })).toContainText('Eigennutzung');
});

test('lease categories and forwarding address are stored (T-42b)', async ({ page }) => {
  await createProperty(page);
  await addTenancy(page, 'Erika Mustermann', '01.01.2020', '31.12.2024');
  await page.getByLabel(/Ich habe im Mietvertrag nachgesehen/).check();
  const group = page.getByRole('group', { name: 'Kostenarten laut Mietvertrag' });
  await group.getByLabel('Nr. 1 Grundsteuer / laufende öffentliche Lasten').check();
  await group.getByLabel('Nr. 4 Heizung').check();
  await page.getByLabel('Ort (neue Anschrift)').fill('Neustadt');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByText('Bitte die neue Anschrift vollständig ausfüllen oder ganz leer lassen.'),
  ).toBeVisible();
  await page.getByLabel('Straße und Hausnummer (neue Anschrift)').fill('Neue Straße 3');
  await page.getByLabel('PLZ (neue Anschrift)').fill('11111');
  await page.getByRole('button', { name: 'Speichern' }).click();

  await page.getByRole('link', { name: 'Erika Mustermann' }).click();
  await expect(group.getByLabel('Nr. 4 Heizung')).toBeChecked();
  await expect(group.getByLabel('Nr. 2 Wasserversorgung')).not.toBeChecked();
  await expect(page.getByLabel('PLZ (neue Anschrift)')).toHaveValue('11111');
});

test('tenancy form warns about inputs that change the statement (T-49.19)', async ({ page }) => {
  await createProperty(page);
  await addTenancy(page, 'Erika Mustermann', '01.01.2024');

  await page.getByLabel('Personen', { exact: true }).fill('0');
  await expect(page.getByText('0 Personen:', { exact: false })).toBeVisible();

  await page
    .getByLabel('Ich habe im Mietvertrag nachgesehen, welche Kosten umgelegt werden dürfen')
    .check();
  await expect(
    page.getByText('Es ist keine Kostenart angekreuzt.', { exact: false }),
  ).toBeVisible();

  await page.getByLabel('Eigennutzung', { exact: false }).check();
  await expect(
    page.getByText('Bei Eigennutzung werden die eingetragenen Vorauszahlungen nicht gespeichert.'),
  ).toBeVisible();
});
