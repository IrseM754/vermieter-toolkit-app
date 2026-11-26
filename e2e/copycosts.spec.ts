import { expect, test } from '@playwright/test';

test('a new year takes over last year’s cost items without amounts (T-43d)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Beispieldaten laden' }).click();
  await expect(page).toHaveURL(/#\/abrechnung\/demo-abrechnung-\d{4}\/objekt$/);
  const year = Number(/demo-abrechnung-(\d{4})/.exec(page.url())?.[1]);
  const next = String(year + 1);

  await page.goto('/#/abrechnung/neu');
  await page.getByLabel('Objekt').selectOption({ label: 'Musterhaus (Demo)' });
  await page.getByLabel('Abrechnungszeitraum von').fill(`01.01.${next}`);
  await page.getByLabel('Abrechnungszeitraum bis').fill(`31.12.${next}`);
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();
  await expect(page).toHaveURL(/#\/abrechnung\/[^/]+\/objekt$/);
  await page.goto(page.url().replace(/\/objekt$/, '/kosten'));

  await expect(page.getByText('Noch keine Kostenposition erfasst.')).toBeVisible();
  await page.getByRole('button', { name: 'Kosten aus dem Vorjahr übernehmen' }).click();

  const table = page.getByRole('table', { name: 'Kostenpositionen' });
  await expect(table.getByRole('link', { name: 'Grundsteuer' })).toBeVisible();
  await expect(table.getByRole('link', { name: 'Reparatur Dachrinne' })).toBeVisible();
  // Amounts are not carried over.
  await expect(table.getByRole('row').filter({ hasText: 'Summe' })).toContainText('0,00 €');
  await expect(page.getByRole('button', { name: 'Kosten aus dem Vorjahr übernehmen' })).toHaveCount(
    0,
  );

  // The heating item comes along too, with zero provider amounts.
  await page.getByRole('link', { name: 'Weiter' }).click();
  await expect(
    page.getByRole('table', { name: 'Heiz- und Warmwasserkosten' }).getByRole('link', {
      name: /Heizung und Warmwasser/,
    }),
  ).toBeVisible();
});
