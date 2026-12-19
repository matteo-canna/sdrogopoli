import { test, expect } from '@playwright/test';
import { apri, nuovaPartita, giocaUnPasso, stato } from './aiuti';

for (const [id,width] of [['lago',390],['alpi',820],['venti',1440]] as const) {
  test('Progetti e catene, partita breve su '+id,async ({page},info)=>{
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({reducedMotion:'reduce'});
    // Riproduce anche la distribuzione iniziale e le personalità dei computer.
    await page.addInitScript(seed => {
      Math.random = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 2 ** 32;
      };
    }, { lago: 7101, alpi: 7102, venti: 7103 }[id]);
    await apri(page,{'sdrogopoli-vista':'2d','sdrogopoli-tabellone':id,'sdrogopoli-velocita':'istantanea'});
    await page.check('[name=preset][value=breve]');
    await page.click('.house-rules > summary');
    await page.check('[name=projects]');
    await page.check('[name=chains]');
    await nuovaPartita(page);
    const game=page.locator('.game');
    await expect(game).toBeVisible();
    await info.attach('Albero delle azioni',{body:await game.ariaSnapshot(),contentType:'text/plain'});
    await expect(game.getByRole('button',{name:/lancia i dadi/i}).first()).toBeVisible();
    await expect.poll(async()=>{
      if ((await stato(page)).phase !== 'gameOver') await giocaUnPasso(page);
      return (await stato(page)).phase;
    },{timeout:180000,intervals:[80]}).toBe('gameOver');
  });
}

test('Tavolo classico a otto senza opzioni aggiuntive', async ({page})=>{
  await apri(page,{'sdrogopoli-vista':'2d','sdrogopoli-velocita':'istantanea'});
  for(let i=2;i<8;i++){
    const name=page.locator('input[name=p'+i+']');
    if(!await name.isVisible()) await page.click('[data-add-seat]');
    await name.fill('Ospite '+i);
  }
  await page.check('[name=preset][value=classica]');
  await page.click('.house-rules > summary');
  for(const field of await page.locator('.house-rules input[type=checkbox]:visible:enabled').all()){
    if(await field.isChecked()) await field.uncheck();
  }
  await nuovaPartita(page);
  expect((await stato(page)).players).toHaveLength(8);
  const start=(await stato(page)).round;
  await expect.poll(async()=>{
    await giocaUnPasso(page);
    return (await stato(page)).round;
  },{timeout:90000,intervals:[120]}).toBeGreaterThan(start);
});
