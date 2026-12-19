// Serata tra amici: tipo di partita a tempo, regole salvate con un nome, obiettivi segreti,
// banchiere di turno, simboli dei quartieri, scambio giusto, campionato e momenti decisivi.
import { expect, test } from '@playwright/test';
import { apri, giocaUnPasso, nuovaPartita, stato } from './aiuti';

test('una serata tra amici dalla schermata iniziale ai momenti decisivi', async ({ page }, info) => {
  test.skip(info.project.name === 'telefono', 'basta il computer');
  const errori: string[] = [];
  page.on('pageerror', (e) => errori.push(e.message));
  await apri(page, { 'sdrogopoli-vista': '2d', 'sdrogopoli-velocita': 'istantanea', 'sdrogopoli-impostazioni': JSON.stringify({ symbols: 'on' }) });
  await expect(page.locator('#league-slot')).toContainText('Campionato tra amici');

  // serata: si sceglie quanto tempo c'è e si vedono i giri
  await page.check('input[name=preset][value=serata]');
  await expect(page.locator('[data-evening]')).toBeVisible();
  await page.selectOption('select[name=evening]', '30');
  await expect(page.locator('[data-duration]')).toContainText('giri');

  // regole della casa salvate con un nome
  await page.locator('.house-rules summary').click();
  await page.check('input[name=secretGoals]');
  await page.check('input[name=bankerRole]');
  await page.click('[data-myrules-open]');
  await page.fill('input[name=myrulesName]', 'Casa mia');
  await page.click('[data-myrules-save]');
  await expect(page.locator('input[name=preset][value="mine:0"]')).toBeChecked();
  await page.reload();
  await expect(page.locator('.preset.mine')).toContainText('Casa mia');
  await page.locator('.preset.mine strong').click();
  await expect(page.locator('input[name=preset][value="mine:0"]')).toBeChecked();
  await expect(page.locator('input[name=secretGoals]')).toBeChecked();
  await expect(page.locator('input[name=bankerRole]')).toBeChecked();

  // due persone, poi partita breve: le regole spuntate restano
  await page.selectOption('select[name=t1]', 'human');
  await page.check('input[name=preset][value=breve]');
  await nuovaPartita(page);
  const iniziale = await page.evaluate(() => JSON.parse(localStorage.getItem('sdrogopoli-partita') ?? 'null')?.state);
  expect(iniziale.secretGoals).toHaveLength(2);
  expect(iniziale.rules.bankerRole).toBe(true);

  // simboli dei quartieri sul tabellone e obiettivo segreto chiuso finché non lo si apre
  await expect(page.locator('.board .band .gsym').first()).toBeVisible();
  const segreto = page.locator('.secret-goal');
  await expect(segreto).toBeVisible();
  await segreto.locator('summary').click();
  await expect(segreto).toContainText('Vale');

  // scambio giusto: il banchiere prepara uno scambio o dice che adesso non ce ne sono
  await page.locator('.turn-more summary').click();
  await page.click('[data-action=openTrade]');
  await page.click('[data-action=fairTrade]');
  await expect(page.locator('.error, #trade-form .trade-verdict').first()).toBeVisible();
  await page.click('[data-action=closeTrade]').catch(() => {});

  await expect
    .poll(
      async () => {
        await giocaUnPasso(page);
        return (await stato(page)).phase === 'gameOver';
      },
      { timeout: 300_000, intervals: [100] },
    )
    .toBe(true);

  // campionato: la partita conta per la stagione
  await expect(page.locator('.league-result')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sdrogopoli-campionato') ?? '{}').played)).toBe(1);

  // momenti decisivi: si elencano e si rivedono
  await page.click('[data-action=keyMoments]');
  await expect(page.locator('.key-moments li').first()).toBeVisible();
  await page.locator('.key-moments [data-action=watchMoment]').first().click();
  const finestra = page.locator('.replay-dialog');
  await expect(finestra.locator('.board')).toBeVisible();
  await finestra.locator('[data-replay=close]').click();
  await expect(finestra).toHaveCount(0);
  expect(errori).toEqual([]);
});
