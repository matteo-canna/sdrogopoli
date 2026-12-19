// Sul telefono: il pulsante principale si vede tutto e i controlli sono alti almeno 44 px.
import { expect, test } from '@playwright/test';
import { apri, nuovaPartita } from './aiuti';
import { loadFixture } from './stati';

for (const vista of ['2d', '3d']) {
  test(`controlli comodi da toccare, vista ${vista}`, async ({ page }) => {
    await apri(page, { 'sdrogopoli-vista': vista, 'sdrogopoli-velocita': 'istantanea' });
    await nuovaPartita(page);
    const principale = page.locator('.actions button.primary').first();
    await expect(principale).toBeInViewport({ ratio: 1 });
    const piccoli = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, a, input, select, summary')]
        // le caselle del tabellone 2D si raggiungono anche dalle schede dei giocatori
        .filter((el) => el.offsetParent !== null && !el.classList.contains('space'))
        .map((el) => ({ el: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40), r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && (r.width < 44 || r.height < 44))
        .map(({ el, r }) => `${el} ${Math.round(r.width)}×${Math.round(r.height)}`),
    );
    expect(piccoli).toEqual([]);
  });
}

test('la scelta della pedina si apre sopra la pagina ed è comoda da toccare', async ({ page }) => {
  await apri(page, { 'sdrogopoli-vista': '2d' });
  // il pulsante per iniziare è sempre a portata, in fondo allo schermo
  await expect(page.locator('#setup-form button[type=submit]')).toBeInViewport({ ratio: 1 });
  await page.click('[data-look="0"]');
  const finestra = page.locator('.look-dialog');
  await expect(finestra).toBeVisible();
  await expect(finestra.locator('[data-look-done]')).toBeInViewport({ ratio: 1 });
  // una pedina in fondo all'elenco, scelta toccando la tessera
  await finestra.locator('[data-character=giardiniere]').click();
  await expect(finestra.locator('[data-character=giardiniere]')).toHaveAttribute('aria-checked', 'true');
  const piccoli = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.look-dialog button')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ el: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30), r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width < 44 || r.height < 44)
      .map(({ el, r }) => `${el} ${Math.round(r.width)}×${Math.round(r.height)}`),
  );
  expect(piccoli).toEqual([]);
  await finestra.locator('[data-look-done]').click();
  await expect(finestra).toBeHidden();
  // il posto mostra la pedina nuova e il focus torna lì
  await expect(page.locator('[data-look="0"] img')).toHaveAttribute('src', /pedine\/giardiniere\.webp$/);
  await expect(page.locator('[data-look="0"]')).toBeFocused();
});

// Nelle decisioni (asta, scambio, carta, debito) i pulsanti restano sullo schermo: scorre solo il riquadro
// dei dettagli, e il tabellone non si riduce a una striscia.
for (const nome of ['asta', 'scambio-aperto', 'carta', 'debito']) {
  test(`decisione "${nome}": pulsanti visibili senza scorrere`, async ({ page }) => {
    await loadFixture(page, nome, { prefs: { 'sdrogopoli-vista': '2d', 'sdrogopoli-tutorial': '{"on":false}' } });
    const pass = page.locator('.handoff [data-action=handoff]');
    if (await pass.isVisible().catch(() => false)) await pass.click();
    const pulsanti = page.locator('.action-bar .actions > button');
    await expect(pulsanti.first()).toBeVisible();
    for (const b of await pulsanti.all()) await expect(b).toBeInViewport({ ratio: 1 });
    const lato = await page.locator('.stage > .board').evaluate((el) => el.getBoundingClientRect().width);
    expect(lato).toBeGreaterThan(250);
  });
}

test('sul telefono il consiglio del banchiere è un pulsante in alto e si apre', async ({ page }) => {
  await apri(page, { 'sdrogopoli-vista': '2d', 'sdrogopoli-velocita': 'istantanea' });
  await nuovaPartita(page);
  const icona = page.locator('.bar-head [data-action=advice]');
  await expect(icona).toBeVisible();
  await icona.click();
  await expect(page.locator('.action-bar .advice')).toBeVisible();
});

// Cantiere: con un quartiere completo il pulsante "Costruisci" è nel pannello del turno e una casa
// su tutte le vie del quartiere costa un tocco. Il tasto Indietro chiude il cantiere, poi avvisa.
test('costruire dal pannello del turno e tasto Indietro', async ({ page }) => {
  const prefs = { 'sdrogopoli-vista': '2d', 'sdrogopoli-tutorial': '{"on":false}', 'sdrogopoli-velocita': 'istantanea' };
  await loadFixture(page, 'costruzione', { prefs });
  await page.locator('.turn-more summary').click();
  const apriCantiere = page.locator('.action-bar [data-action=openBuild]');
  await expect(apriCantiere).toBeInViewport({ ratio: 1 });
  await apriCantiere.click();
  const fatto = page.locator('.action-bar [data-action=closeBuild]');
  await expect(fatto).toBeInViewport({ ratio: 1 });
  const case_ = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('sdrogopoli-partita')!).state.ownership as Record<string, { houses: number }>).reduce((n, o) => n + o.houses, 0));
  const prima = await case_();
  await page.locator('.build-sheet [data-action=buildGroup]').first().click();
  await expect.poll(case_).toBeGreaterThan(prima + 1);
  // Indietro chiude il cantiere senza lasciare la partita
  await page.goBack();
  await expect(page.locator('.build-sheet')).toHaveCount(0);
  await expect(page.locator('.game')).toBeVisible();
  // a finestre chiuse il primo Indietro avvisa soltanto
  await page.goBack();
  await expect(page.locator('#back-toast')).toContainText('Indietro');
  await expect(page.locator('.game')).toBeVisible();
});

test('nello scambio il pulsante per proporre resta sullo schermo', async ({ page }) => {
  await loadFixture(page, 'costruzione', { prefs: { 'sdrogopoli-vista': '2d', 'sdrogopoli-tutorial': '{"on":false}' } });
  await page.locator('.turn-more summary').click();
  await page.locator('.action-bar [data-action=openTrade]').click();
  await expect(page.locator('#trade-form button[type=submit]')).toBeInViewport({ ratio: 1 });
});
