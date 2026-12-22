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
const gun = n => new Date(Date.now() - n * 864e5).toISOString();
const plan = (id, title, kirildi) => ({ id, graveId: 'tas-' + id, title, cat: 'Hobi', step: 'Her akşam 10 dakika', planB: '', city: '', goal: 1, status: 'active', wokeAt: null, brokenAt: kirildi ? gun(0) : null, done: true, days: [gun(0).slice(0, 10)], bdays: [], createdAt: gun(20) });
async function planlarla(planlar) {
  const s = await tarayici.newPage({ viewport: { width: 390, height: 844 } });
  await s.route('**/api/revivals', r => r.fulfill({ json: planlar }));
  await s.goto(url + '/#planlar');
  return s;
}
test('Hiç diriltme yokken hayalet alanında "Daha diriltmedin" yazar ve alan yalnız Diriltme sekmesindedir', { skip }, async () => {
  const s = await planlarla([]);
  await s.locator('#ghosts .empty', { hasText: 'Daha diriltmedin.' }).waitFor();
  await s.click('[data-tab=analiz]');
  assert.equal(await s.locator('#hayaletler').isVisible(), false);
  await s.close();
});
test('Taşı kırılan işin gün kutuları kalkar, hayaleti buluşma yerine geçer; süren plan yerinde kalır', { skip }, async () => {
  const s = await planlarla([plan('a', 'Gitar çalmak', true), plan('b', 'Yüzme', false)]);
  await s.locator('[data-ghost=a]').waitFor();
  assert.equal(await s.locator('.gh:not(.guest)').count(), 1);
  assert.equal(await s.locator('#plans .days').count(), 1);
  assert.equal(await s.locator('#plans [data-day][data-plan=a]').count(), 0);
  assert.ok(await s.locator('#plans [data-day][data-plan=b]').count() > 0);
  await s.locator('[data-ghost=a]').click({ force: true });
  await s.locator('#mBody', { hasText: '3 görev gününü tamamladın' }).waitFor();
  assert.equal(await s.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await s.close();
});
test('Son gün işaretlenince kırılma sahnesi açılır, kapanınca buluşma yerine inilir', { skip }, async () => {
  const p = plan('c', 'Koşu', false); p.days = [];
  const s = await planlarla([p]);
  await s.route('**/api/revivals/c/day', r => { p.days = [gun(0).slice(0, 10)]; p.brokenAt = gun(0); return r.fulfill({ json: p }); });
  await s.locator('.day.today').click();
  await s.locator('.bs').waitFor();
  await s.locator('[data-ghost=c]').waitFor({ state: 'attached' });
  await s.keyboard.press('Escape');
  await s.waitForFunction(() => { const r = document.querySelector('#hayaletler').getBoundingClientRect(); return !document.querySelector('.bs') && r.top < innerHeight / 2; });
  await s.close();
});
test('Fare mezarlığın kenarına yaklaşınca geçiş oku çıkar, geçişten sonra sayfa serbestçe kayar', { skip }, async () => {
  const s = await planlarla([plan('a', 'Gitar çalmak', true)]);
  await s.setViewportSize({ width: 1366, height: 844 });
  await s.goto(url + '/#buyuk');
  const on = c => s.waitForFunction(k => document.querySelector(k).classList.contains('on'), c);
  const ust = id => s.waitForFunction(k => { const e = document.querySelector(k); return e.checkVisibility() && Math.abs(e.getBoundingClientRect().top) < 200; }, id);
  await ust('#buyuk');
  await s.mouse.move(683, 500);
  assert.equal(await s.locator('.pass.on').count(), 0);
  await s.mouse.move(1330, 500); await on('.pass.r');
  await s.click('.pass.r a');
  await s.locator('[data-ghost=a]').waitFor(); await ust('#hayaletler');
  await s.mouse.move(683, 400); await s.mouse.wheel(0, -400);
  await s.waitForFunction(() => document.querySelector('#hayaletler').getBoundingClientRect().top > 300);
  await s.waitForTimeout(400);
  assert.ok(await s.evaluate(() => document.querySelector('#hayaletler').getBoundingClientRect().top) > 300);
  await s.mouse.wheel(0, 400); await ust('#hayaletler');
  await s.mouse.move(30, 500); await on('.pass.l');
  await s.click('.pass.l a'); await ust('#buyuk');
  assert.equal(await s.locator('#hayaletler').isVisible(), false);
  assert.equal(await s.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await s.close();
});
