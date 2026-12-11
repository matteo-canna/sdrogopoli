// Tabelloni illustrati (Lago, Passo Alpino, Isola dei Venti): si sceglie prima di iniziare,
// il 2D mostra il disegno al centro e la partita salvata riprende sullo stesso tabellone.
import { expect, test } from '@playwright/test';
import { apri, giocaUnPasso, stato } from './aiuti';

test('si gioca su un tabellone illustrato e la partita riprende su quello', async ({ page }, info) => {
  test.skip(info.project.name === 'telefono', 'basta il computer');
  const errori: string[] = [];
  page.on('pageerror', (e) => errori.push(e.message));
  await apri(page, { 'sdrogopoli-vista': '2d', 'sdrogopoli-velocita': 'istantanea' });
  const form = page.locator('#setup-form');
  await expect(form.locator('fieldset.boards')).toBeVisible();

  // si sceglie tra i tre tabelloni illustrati, il primo è quello proposto
  await expect(form.locator('input[name=board]')).toHaveCount(3);
  await expect(form.locator('input[name=board][value=lago]')).toBeChecked();
  await expect(form.locator('.board-card img')).toHaveCount(3);
  await form.locator('details.house-rules > summary').click();
  await expect(form.locator('[data-board-props]')).toHaveText('22');

  await form.locator('input[name=board][value=alpi]').check();
  await expect(form.locator('[data-board-props]')).toHaveText('22');

  await form.locator('input[name=p1]').fill('Bea');
  await form.locator('button[type=submit]').click();
  await page.locator('.game').waitFor();

  // 40 caselle, griglia di 11 per lato, e al centro il disegno del tabellone
  await expect(page.locator('.space')).toHaveCount(40);
  await expect(page.locator('.board')).toHaveAttribute('style', /--cells:11/);
  await expect(page.locator('.board .center.has-art')).toHaveCount(1);
  expect(await page.locator('.board .center').getAttribute('style')).toContain('board_alpi');
  await expect(page.locator('.board [data-space="al-partenza"]')).toContainText('Passo Alpino');

  // qualche mossa, poi si ricarica: la partita riprende sul Passo Alpino
  for (let i = 0; i < 12; i++) await giocaUnPasso(page);
  expect((await stato(page)).round).toBeGreaterThanOrEqual(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sdrogopoli-partita') ?? '{}').board)).toBe('alpi');

  await page.reload();
  await page.locator('[data-resume]').click();
  await expect(page.locator('.board [data-space="al-partenza"]')).toHaveCount(1);
  expect(errori).toEqual([]);
});

test('chi aveva scelto un tabellone di prima riparte da quello predefinito', async ({ page }, info) => {
  test.skip(info.project.name === 'telefono', 'basta il computer');
  await apri(page, { 'sdrogopoli-vista': '2d', 'sdrogopoli-velocita': 'istantanea', 'sdrogopoli-tabellone': 'valle' });
  const form = page.locator('#setup-form');
  await expect(form.locator('input[name=board][value=lago]')).toBeChecked();
  await form.locator('input[name=board][value=venti]').check();
  await form.locator('input[name=p1]').fill('Bea');
  await form.locator('button[type=submit]').click();
  await page.locator('.game').waitFor();
  await expect(page.locator('.space')).toHaveCount(40);
  await expect(page.locator('.board [data-space="ve-partenza"]')).toHaveCount(1);
});
