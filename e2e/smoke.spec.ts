import { expect, test } from '@playwright/test';

const DISCLAIMER =
  'Erstellt mit Vermieter-Toolkit. Dieses Werkzeug ersetzt keine Rechtsberatung. Bitte prüfen Sie die Abrechnung vor dem Versand.';

test('start page, navigation and disclaimer', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Nebenkostenabrechnung leicht gemacht',
  );
  await expect(page.getByRole('contentinfo')).toContainText(DISCLAIMER);

  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Über' })
    .click();
  await expect(page).toHaveURL(/#\/ueber$/);
  await expect(page.getByRole('heading', { name: 'Datenschutz' })).toBeVisible();
  await expect(page.getByText('pdfmake, PDFKit (PDF-Erstellung) – Lizenz MIT')).toBeVisible();
  await expect(page.getByText('Schriftart Roboto', { exact: false })).toContainText('SIL OFL 1.1');
  const notices = page.getByRole('link', { name: 'THIRD_PARTY_NOTICES.txt' });
  const href = await notices.getAttribute('href');
  const response = await page.request.get(new URL(href ?? '', page.url()).href);
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain('SIL OPEN FONT LICENSE');
  await expect(
    page.getByText('Rechenregeln sind noch nicht rechtlich bestätigt', { exact: false }),
  ).toBeVisible();
});

test('new statement without a property asks for one first', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();
  await expect(page).toHaveURL(/#\/abrechnung\/neu$/);
  await expect(page.getByRole('link', { name: 'Objekt anlegen' })).toBeVisible();
});

test('unknown pages show a German not-found page', async ({ page }) => {
  await page.goto('/#/gibt-es-nicht');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seite nicht gefunden');
});

test('local-first: the app makes no requests to other hosts', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    const host = new URL(request.url()).hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') foreign.push(request.url());
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();
  await page.getByRole('link', { name: 'Über' }).first().click();
  await page.waitForLoadState('networkidle');
  expect(foreign).toEqual([]);
});

test('keyboard: skip link moves focus to the content', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Zum Inhalt springen' })).toBeFocused();
});
