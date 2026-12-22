// Gerçek tarayıcı testleri. Playwright kurulu değilse atlanır: npm i --no-save playwright && npx playwright install chromium
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { sunucu } = require('./ortam');
let chromium; try { ({ chromium } = require('playwright')); } catch {}
const skip = !chromium && 'Playwright kurulu değil';
let url, server, tarayici, sayfa;
before(async () => {
  if (skip) return;
  ({ server, url } = await sunucu('laterland_test_arayuz'));
  tarayici = await chromium.launch();
  sayfa = await tarayici.newPage({ viewport: { width: 390, height: 844 } });
  await sayfa.goto(url);
  await sayfa.click('.heroActions [data-bury]');
  await sayfa.fill('#fTitle', 'Gitar çalmak');
  await sayfa.click('#fBtn');
  await sayfa.locator('.tileFoot [data-k=metoo]').waitFor();
});
after(async () => { if (tarayici) await tarayici.close(); if (server) { server.close(); setImmediate(() => process.exit()); } });

test('Ana sayfadaki taşta mum, çiçek ve "Ben de" simgeleri aynı boyda görünür', { skip }, async () => {
  for (const width of [390, 1366]) {
    await sayfa.setViewportSize({ width, height: 844 });
    const boy = await sayfa.evaluate(() => ['candle', 'flower', 'metoo'].map(k => document.querySelector(`.tileFoot [data-k=${k}] svg`).getBoundingClientRect().width));
    assert.ok(boy[2] >= 14, 'Ben de simgesi: ' + boy[2]);
    assert.equal(new Set(boy).size, 1, boy.join());
  }
});
test('Taş düzenleme formu telefonda alt alta dizilir ve kaydeder', { skip }, async () => {
  await sayfa.setViewportSize({ width: 390, height: 844 });
  await sayfa.goto(url + '/#planlar');
  await sayfa.locator('[data-gedit]').click();
  const alan = await sayfa.evaluate(() => ['title', 'epitaph', 'lesson'].map(n => { const r = document.querySelector(`#mine form [name=${n}]`).getBoundingClientRect(); return { sol: r.left, ust: r.top, alt: r.bottom, en: r.width }; }));
  for (const a of alan) { assert.ok(a.en > 240, 'genişlik ' + a.en); assert.equal(a.sol, alan[0].sol); }
  assert.ok(alan[0].alt <= alan[1].ust && alan[1].alt <= alan[2].ust);
  await sayfa.fill('#mine form [name=title]', 'Gitarla üç şarkı');
  await sayfa.click('#mine form [type=submit]');
  await sayfa.locator('#mine b', { hasText: 'Gitarla üç şarkı' }).waitFor();
});
