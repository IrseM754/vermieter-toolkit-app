import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** T-53: automated accessibility scan (axe-core, WCAG 2.x A/AA rules) of every page. */

async function scan(page: Page, where: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const problems = results.violations.map(
    (v) =>
      `${where}: ${v.id} (${v.impact ?? '?'}) ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  );
  expect(problems).toEqual([]);
}

test('all pages pass the axe accessibility rules', async ({ page }) => {
  test.setTimeout(90_000); // ~20 scans
  await page.goto('/');
  await scan(page, 'Start (leer)');
  await page.getByRole('button', { name: 'Beispieldaten laden' }).click();
  await expect(page).toHaveURL(/objekt$/);
  const wizard = page.url().replace(/objekt$/, '');

  for (const step of [
    'objekt',
    'mietverhaeltnisse',
    'kosten',
    'heizkosten',
    'vorauszahlungen',
    'pruefung',
    'ergebnis',
    'pdf',
  ]) {
    await page.goto(wizard + step);
    await expect(page.getByRole('heading', { level: 2, name: /^Schritt / })).toBeVisible();
    await scan(page, `Wizard ${step}`);
  }

  await page.goto(`${wizard}kosten/neu`);
  await expect(page.getByLabel('Kostenart')).toBeVisible();
  await scan(page, 'Kostenposition neu');
  await page.goto(`${wizard}heizkosten/neu`);
  await expect(page.getByLabel('Bezeichnung')).toBeVisible();
  await scan(page, 'Heizkosten neu');

  for (const [path, heading] of [
    ['/#/', ''],
    ['/#/objekte', 'Objekte'],
    ['/#/objekte/neu', 'Objekt'],
    ['/#/abrechnungen', 'Abrechnungen'],
    ['/#/abrechnung/neu', 'Abrechnung'],
    ['/#/sicherung', 'Datensicherung'],
    ['/#/ueber', 'Über'],
    ['/#/gibt-es-nicht', ''],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(heading);
    await scan(page, path);
  }

  await page.goto('/#/objekte');
  await page
    .getByRole('link', { name: /Mietverhältnisse/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Mietverhältnisse');
  await scan(page, 'Mietverhältnisse');
  await page.getByRole('link', { name: 'Neues Mietverhältnis' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Neues Mietverhältnis');
  await scan(page, 'Mietverhältnis neu');
});
