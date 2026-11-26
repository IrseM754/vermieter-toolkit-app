import { expect, test } from '@playwright/test';

test('focus moves to the error box and into confirm dialogs (T-49.17)', async ({ page }) => {
  await page.goto('/#/objekte/neu');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Bitte die markierten Felder prüfen.' }),
  ).toBeFocused();

  await page.goto('/');
  await page.getByRole('button', { name: 'Beispieldaten laden' }).click();
  await expect(page).toHaveURL(/objekt$/);
  await page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('link', { name: 'Start' })
    .click();
  await page.getByRole('button', { name: 'Beispieldaten entfernen …' }).click();
  await expect(page.getByRole('button', { name: 'Behalten' })).toBeFocused();
  // Cancelling returns the focus to the button that opened the dialog (T-49.21).
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Beispieldaten entfernen …' })).toBeFocused();
});
