import { expect, test } from '@playwright/test';

test('backup: save a file, restore it, reject a wrong file', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Beispieldaten laden' }).click();
  await expect(page).toHaveURL(/objekt$/);

  await page.getByRole('link', { name: 'Datensicherung' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sicherungsdatei speichern' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(
    /^vermieter-toolkit-backup-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const file = testInfo.outputPath('backup.json');
  await download.saveAs(file);
  await expect(page.getByRole('status').filter({ hasText: 'Gespeichert als' })).toContainText(
    '1 Objekt',
  );

  // Remove everything, then restore from the file.
  await page.getByRole('link', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Beispieldaten entfernen …' }).click();
  await page.getByRole('button', { name: 'Beispieldaten entfernen', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Beispieldaten laden' })).toBeVisible();

  await page.getByRole('link', { name: 'Datensicherung' }).click();
  await page.getByLabel('Sicherungsdatei auswählen').setInputFiles(file);
  await expect(page.getByRole('alertdialog')).toContainText('1 Objekt');
  await page.getByRole('button', { name: 'Daten ersetzen' }).click();
  await expect(page.getByText('Die Sicherung wurde wiederhergestellt.')).toBeVisible();
  await page.getByRole('link', { name: 'Objekte' }).click();
  await expect(page.getByRole('link', { name: 'Musterhaus (Demo)', exact: true })).toBeVisible();

  // A file that is not a backup is rejected with a German message, nothing is replaced.
  await page.getByRole('link', { name: 'Datensicherung' }).click();
  await page.getByLabel('Sicherungsdatei auswählen').setInputFiles({
    name: 'falsch.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hallo": 1}'),
  });
  await expect(page.getByRole('alert')).toContainText(
    'Die Datei ist keine Sicherung des Vermieter-Toolkits.',
  );
  await expect(page.getByRole('button', { name: 'Daten ersetzen' })).toHaveCount(0);
});
