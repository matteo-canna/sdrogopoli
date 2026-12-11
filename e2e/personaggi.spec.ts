// Le pedine illustrate: si scelgono dalla finestra della pedina, si vedono nei posti, sul tabellone 2D
// e in 3D; le scelte vecchie (cavalieri, statuette…) diventano la pedina illustrata del posto.
import { expect, test } from '@playwright/test';
import { apri, nuovaPartita } from './aiuti';

test('le 20 pedine illustrate si scelgono e compaiono sul tabellone 2D', async ({ page }, info) => {
  test.skip(info.project.name === 'telefono', 'basta il computer');
  const errori: string[] = [];
  page.on('pageerror', (e) => errori.push(e.message));
  await apri(page, { 'sdrogopoli-vista': '2d', 'sdrogopoli-velocita': 'istantanea' });

  await page.click('[data-look="0"]');
  const editor = page.locator('.look-editor');
  await editor.waitFor();
  await expect(editor.locator('.look-tile')).toHaveCount(20);
  // ogni tessera ha la sua figurina caricata davvero (sul server lento di GitHub ci vuole qualche secondo)
  await expect
    .poll(
      () => editor.locator('.look-tile img').evaluateAll((imgs) => (imgs as HTMLImageElement[]).filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src)),
      { timeout: 20000 },
    )
    .toEqual([]);
  await editor.locator('[data-character=mago]').click();
  await expect(editor.locator('[data-character=mago]')).toHaveAttribute('aria-checked', 'true');
  await expect(editor.locator('#look-preview img')).toHaveAttribute('src', /pedine\/mago\.webp$/);
  await editor.locator('[data-look-done]').click();
  const scelte = await page.evaluate(() => JSON.parse(localStorage.getItem('sdrogopoli-aspetto') ?? '[]'));
  expect(scelte[0]).toMatchObject({ character: 'mago' });

  await nuovaPartita(page);
  await expect(page.locator('.pawn.art img[src$="pedine/mago.webp"]')).toBeVisible();
  expect(errori).toEqual([]);
});

test('una pedina vecchia salvata diventa quella illustrata del posto e la vista 3D parte', async ({ page }, info) => {
  test.skip(info.project.name === 'telefono', 'basta il computer');
  const errori: string[] = [];
  page.on('pageerror', (e) => errori.push(e.message));
  const vecchie = JSON.stringify([
    { character: 'char_knight', color: '#2e86de', hat: true, cape: true, item: '', finish: 'gold' },
    { character: 'robot', color: '#e4572e', hat: true, cape: true, item: '' },
  ]);
  await apri(page, { 'sdrogopoli-vista': '3d', 'sdrogopoli-velocita': 'istantanea', 'sdrogopoli-aspetto': vecchie });
  // il colore scelto resta, la pedina è quella illustrata del posto
  await expect(page.locator('[data-look="0"] img')).toHaveAttribute('src', /pedine\/banchiere\.webp$/);
  await expect(page.locator('[data-look="1"] img')).toHaveAttribute('src', /pedine\/poliziotto\.webp$/);
  await expect(page.locator('[data-look="0"]')).toHaveAttribute('style', /#2e86de/);
  await nuovaPartita(page);
  await expect(page.locator('.board3d canvas')).toBeVisible({ timeout: 30_000 });
  expect(errori).toEqual([]);
});
