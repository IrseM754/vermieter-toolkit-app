import { expect, test } from '@playwright/test';

test('editing the property or a tenancy from the wizard returns to the wizard (T-49.13)', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Beispieldaten laden' }).click();
  await expect(page).toHaveURL(/#\/abrechnung\/demo-abrechnung-\d{4}\/objekt$/);

  // Step 1 → property form → save → back on step 1
  await page.getByRole('link', { name: 'Objekt bearbeiten' }).click();
  await expect(page).toHaveURL(/zurueck=/);
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/#\/abrechnung\/demo-abrechnung-\d{4}\/objekt$/);

  // Step 2 → tenancy list → a tenancy → cancel → back on step 2
  await page.getByRole('link', { name: 'Weiter' }).click();
  await page.getByRole('link', { name: 'Mietverhältnisse bearbeiten' }).click();
  await expect(page.getByRole('link', { name: 'Zurück zur Abrechnung' })).toBeVisible();
  await page.locator('ul.plain-list a').first().click();
  await page.getByRole('link', { name: 'Abbrechen' }).click();
  await expect(page).toHaveURL(/#\/abrechnung\/demo-abrechnung-\d{4}\/mietverhaeltnisse$/);
});
