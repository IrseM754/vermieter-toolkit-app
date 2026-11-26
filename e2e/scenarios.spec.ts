import { expect, test, type Page } from '@playwright/test';

/** More end-to-end scenarios from the Phase 3 review (T-49.20, L12). */

async function loadDemo(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Beispieldaten laden' }).click();
  await expect(page).toHaveURL(/#\/abrechnung\/demo-abrechnung-\d{4}\/objekt$/);
}

test('the whole demo wizard makes no request to another host', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost:5179').origin;
  const foreign: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (new URL(url).origin !== origin) foreign.push(url);
  });
  await loadDemo(page);
  for (let step = 0; step < 7; step++) {
    await page.getByRole('link', { name: 'Weiter' }).click();
  }
  await expect(page.getByRole('heading', { level: 2, name: /^Schritt / })).toContainText(
    'PDF erzeugen',
  );
  // Creating a PDF loads pdfmake and its fonts from the app itself.
  const downloadPromise = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /^PDF für .* herunterladen$/ })
    .first()
    .click();
  await downloadPromise;
  expect(foreign).toEqual([]);
});

test('an entered received amount replaces the contract advances in Ergebnis', async ({ page }) => {
  await loadDemo(page);
  await page.getByRole('link', { name: 'Vorauszahlungen & Zahlungen' }).click();
  const received = page.getByLabel(/^Tatsächlich erhalten von /).first();
  await received.fill('123,45');
  await page.getByRole('button', { name: 'Zahlungen speichern' }).click();
  await expect(page.getByText('Gespeichert.', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Ergebnis' }).click();
  const row = page.getByRole('row', { name: /Abzüglich erhaltene Vorauszahlungen/ });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('123,45');
});

test('a cost item can be added with the keyboard only', async ({ page }) => {
  await loadDemo(page);
  await page.getByRole('link', { name: 'Kosten erfassen', exact: true }).click();
  await page.getByRole('link', { name: 'Kostenposition hinzufügen' }).focus();
  await page.keyboard.press('Enter');

  await page.getByLabel('Kostenart').focus();
  await page.keyboard.type('Nr. 9');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Treppenhausreinigung');
  await page.keyboard.press('Tab');
  await page.keyboard.type('480');
  await page.getByLabel('Verteilerschlüssel').focus();
  await page.keyboard.type('Wohnfl');
  await page.getByLabel('Im Mietvertrag als umlegbar vereinbart').focus();
  await page.keyboard.press('Space');
  await page.getByLabel('Betrag für das ganze Haus in €').focus();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(/kosten$/);
  await expect(page.getByRole('link', { name: 'Treppenhausreinigung' })).toBeVisible();
});

test('removing a unit that a direct-key item uses is reported in Prüfung', async ({ page }) => {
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
  await page.getByRole('link', { name: 'Neues Mietverhältnis' }).click();
  await page.getByLabel('Mieter').fill('Erika Mustermann');
  await page.getByLabel('Mietbeginn').fill('01.01.2024');
  await page.getByLabel('Betrag in €', { exact: true }).fill('150');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('link', { name: 'Neues Mietverhältnis' })).toBeVisible();

  await page.getByRole('link', { name: 'Abrechnungen' }).click();
  await page.getByRole('link', { name: 'Neue Abrechnung beginnen' }).click();
  await page.getByLabel('Abrechnungszeitraum von').fill('01.01.2025');
  await page.getByLabel('Abrechnungszeitraum bis').fill('31.12.2025');
  await page.getByRole('button', { name: 'Abrechnung anlegen' }).click();
  await expect(page).toHaveURL(/objekt$/);
  const wizard = page.url();

  await page.getByRole('link', { name: 'Kosten erfassen', exact: true }).click();
  await page.getByRole('link', { name: 'Kostenposition hinzufügen' }).click();
  await page.getByLabel('Kostenart').selectOption({ label: 'Nr. 2: Wasserversorgung' });
  await page.getByLabel('Bezeichnung').fill('Wasser OG');
  await page.getByLabel('Betrag für das ganze Haus in €').fill('200');
  await page
    .getByLabel('Verteilerschlüssel')
    .selectOption({ label: 'Direkt einer Einheit zuordnen' });
  await page.getByLabel('Einheit', { exact: true }).selectOption({ label: 'OG' });
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page).toHaveURL(/kosten$/);

  await page.getByRole('link', { name: 'Objekte' }).click();
  await page.getByRole('link', { name: 'Musterhaus', exact: true }).click();
  await page.getByRole('button', { name: 'Einheit 2 entfernen' }).click();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('link', { name: 'Musterhaus', exact: true })).toBeVisible();

  await page.goto(wizard.replace(/objekt$/, 'pruefung'));
  await expect(page.getByRole('heading', { name: 'Fehler', exact: true })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Wasser OG' })).not.toHaveCount(0);
});

test('the letter texts can be edited and are kept with the statement (T-51)', async ({ page }) => {
  await loadDemo(page);
  await page.goto(page.url().replace(/objekt$/, 'pdf'));
  const intro = page.getByLabel('Einleitung des Schreibens');
  await expect(intro).toHaveValue(/hiermit erhalten Sie/);
  await intro.fill('Anbei die Abrechnung für das vergangene Jahr.');
  await page.getByLabel('Grußformel').fill('Viele Grüße');
  await page.getByLabel('Zahlungsziel bei Nachzahlung (optional)').fill('31.03.2030');
  await page.getByLabel('Ihre Bankverbindung für Nachzahlungen (optional)').fill('IBAN DE00 0000');
  const downloadPromise = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /^PDF für .* herunterladen$/ })
    .first()
    .click();
  await downloadPromise;

  await page.reload();
  await expect(page.getByLabel('Einleitung des Schreibens')).toHaveValue(
    'Anbei die Abrechnung für das vergangene Jahr.',
  );
  await expect(page.getByLabel('Grußformel')).toHaveValue('Viele Grüße');
  await expect(page.getByLabel('Zahlungsziel bei Nachzahlung (optional)')).toHaveValue(
    '31.03.2030',
  );
  await expect(page.getByLabel('Ihre Bankverbindung für Nachzahlungen (optional)')).toHaveValue(
    'IBAN DE00 0000',
  );
});

test('letter date and texts stay editable after finalising (T-54.3)', async ({ page }) => {
  await loadDemo(page);
  const wizard = page.url().replace(/objekt$/, '');
  await page.goto(`${wizard}pruefung`);
  await expect(page.getByRole('heading', { level: 2, name: /^Schritt / })).toContainText('Prüfung');
  const confirm = page.getByLabel('Ich habe alle Hinweise gelesen und geprüft.');
  if ((await confirm.count()) > 0) await confirm.check();
  await page.getByRole('button', { name: 'Abrechnung abschließen …' }).click();
  await page.getByRole('button', { name: 'Ja, abschließen' }).click();
  await expect(page.getByRole('status')).toContainText('Abgeschlossen am');

  await page.goto(`${wizard}pdf`);
  await expect(page.getByText('Wasserzeichen „ENTWURF“', { exact: false })).toHaveCount(0);
  await page.getByLabel('Datum des Schreibens').fill('01.01.2000');
  await expect(
    page.getByText('nicht nach dem Ende des Abrechnungszeitraums', { exact: false }),
  ).toBeVisible();
  await page.getByLabel('Datum des Schreibens').fill('10.02.2030');
  await page
    .getByLabel('Hinweis auf die Einwendungsfrist der Mieter in das Schreiben aufnehmen')
    .check();
  // Final PDFs need an acknowledgement while rules are unconfirmed (T-54.29).
  const first = page.getByRole('button', { name: /^PDF für .* herunterladen$/ }).first();
  await expect(first).toBeDisabled();
  await page.getByLabel(/Mir ist bewusst, dass die Rechenregeln/).check();
  await expect(first).toBeEnabled();
  const downloadPromise = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /^PDF für .* herunterladen$/ })
    .first()
    .click();
  await downloadPromise;
  await page.reload();
  await expect(page.getByLabel('Datum des Schreibens')).toHaveValue('10.02.2030');
  await expect(
    page.getByLabel('Hinweis auf die Einwendungsfrist der Mieter in das Schreiben aufnehmen'),
  ).toBeChecked();
});

test('all PDFs at once, each marked as created (T-54.21)', async ({ page }) => {
  await loadDemo(page);
  await page.goto(page.url().replace(/objekt$/, 'pdf'));
  let downloads = 0;
  page.on('download', () => {
    downloads++;
  });
  await page.getByRole('button', { name: 'Alle 4 PDFs herunterladen' }).click();
  await expect(page.getByText('4 PDFs wurden erstellt.')).toBeVisible();
  await expect(page.getByText('✓ erstellt')).toHaveCount(4);
  await expect.poll(() => downloads).toBe(4);
});
