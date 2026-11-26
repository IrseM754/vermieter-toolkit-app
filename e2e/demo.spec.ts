import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('demo mode: load the sample, walk the whole wizard, remove it again', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Beispieldaten laden' }).click();

  // 1 Objekt & Einheiten
  await expect(page).toHaveURL(/#\/abrechnung\/demo-abrechnung-\d{4}\/objekt$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('(Demo)');
  await expect(page.getByRole('cell', { name: 'Dachgeschoss' })).toBeVisible();

  // 2 Mietverhältnisse: tenant change in the OG with a vacancy month
  await page.getByRole('link', { name: 'Weiter' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^Schritt / })).toContainText(
    'Mietverhältnisse',
  );
  await expect(page.getByRole('row').filter({ hasText: '1. Obergeschoss' })).toHaveCount(2);

  // 3 Kosten: the heating item is not listed here
  await page.getByRole('link', { name: 'Weiter' }).click();
  await expect(page.getByRole('table', { name: 'Kostenpositionen' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Reparatur Dachrinne' })).toBeVisible();

  // 4 Heizkosten
  await page.getByRole('link', { name: 'Weiter' }).click();
  await expect(page.getByRole('table', { name: 'Heiz- und Warmwasserkosten' })).toBeVisible();

  // 5 Vorauszahlungen: one section per billed tenancy
  await page.getByRole('link', { name: 'Weiter' }).click();
  await expect(page.getByText('Vorauszahlungen laut Vertrag (Soll)', { exact: false })).toHaveCount(
    4,
  );

  // 6 Prüfung: no errors in the sample
  await page.getByRole('link', { name: 'Weiter' }).click();
  await expect(page.getByRole('heading', { name: 'Fehler', exact: true })).toHaveCount(0);

  // 7 Ergebnis: one result per billed tenancy, plus the landlord share
  await page.getByRole('link', { name: 'Weiter' }).click();
  await expect(page.getByRole('row', { name: /^Ergebnis/ })).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'Ihr Anteil als Vermieter' })).toBeVisible();

  // 8 PDF (not built yet)
  await page.getByRole('link', { name: 'Weiter' }).click();
  await expect(page.getByRole('heading', { level: 2, name: /^Schritt / })).toContainText(
    'PDF erzeugen',
  );
  // One download per billed tenancy; drafts carry the ENTWURF watermark (T-50b).
  await expect(page.getByText('Wasserzeichen „ENTWURF“', { exact: false })).toBeVisible();
  await page
    .getByLabel('Hinweis auf die Einwendungsfrist der Mieter in das Schreiben aufnehmen')
    .check();
  await expect(page.getByRole('note').filter({ hasText: 'LR-13' })).toHaveCount(1);
  const buttons = page.getByRole('button', { name: /^PDF für .* herunterladen$/ });
  await expect(buttons).toHaveCount(4);
  const downloadPromise = page.waitForEvent('download');
  await buttons.first().click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^Betriebskostenabrechnung-\d{4}-.+\.pdf$/);
  const path = await download.path();
  const header = (await readFile(path)).subarray(0, 5).toString('latin1');
  expect(header).toBe('%PDF-');
  await expect(page.getByRole('status')).toContainText('wurde erstellt');

  // Remove the sample again from the start page
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Start' })
    .click();
  await page.getByRole('button', { name: 'Beispieldaten entfernen …' }).click();
  await page.getByRole('button', { name: 'Beispieldaten entfernen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Beispieldaten laden' })).toBeVisible();
  await page.getByRole('link', { name: 'Objekte' }).click();
  await expect(page.getByText('Musterhaus (Demo)')).toHaveCount(0);
});
