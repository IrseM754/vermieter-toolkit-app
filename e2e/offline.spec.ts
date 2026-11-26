import { expect, test } from '@playwright/test';

/** The part of the browser's service worker API used here (not in the e2e tsconfig's lib). */
interface WithServiceWorker {
  serviceWorker: { ready: Promise<unknown>; controller: unknown };
}

test('the installed app works offline, including PDF creation (T-52b)', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Wait until the service worker has precached everything and controls the page.
  await page.evaluate(async () => {
    await (navigator as unknown as WithServiceWorker).serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(
        () => (navigator as unknown as WithServiceWorker).serviceWorker.controller !== null,
      ),
    )
    .toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Beispieldaten laden' }).click();
  await expect(page).toHaveURL(/objekt$/);
  await page.goto(page.url().replace(/objekt$/, 'pdf'));
  const downloadPromise = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /^PDF für .* herunterladen$/ })
    .first()
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
});
