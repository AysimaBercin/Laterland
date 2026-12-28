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
// Site Türkiye gününü kullanır; UTC günü gece 00.00-03.00 arasında bir gün geride kalır.
const bugun = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
const plan = (id, title, kirildi) => ({ id, graveId: 'tas-' + id, title, cat: 'Hobi', step: 'Her akşam 10 dakika', planB: '', city: '', goal: 1, status: 'active', wokeAt: null, brokenAt: kirildi ? gun(0) : null, done: true, days: [bugun()], bdays: [], createdAt: gun(20) });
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
  await s.route('**/api/revivals/c/day', r => { p.days = [bugun()]; p.brokenAt = gun(0); return r.fulfill({ json: { ...p, me: { candles: 4, odul: 3 } } }); });
  await s.locator('.day.today').click();
  await s.locator('.bs').waitFor();
  assert.match(await s.textContent('.bs-t'), /3 mum hakkı kazandın/);
  assert.equal(await s.textContent('#bal'), '4');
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
test('Misafir hesap açar, taşı hesaba geçer; çıkınca görünmez, başka cihazdan girince geri gelir', { skip }, async () => {
  const cihaz = async width => {
    const c = await tarayici.newContext({ viewport: { width, height: 844 } }), s = await c.newPage();
    s.hatalar = []; s.on('pageerror', e => s.hatalar.push(e.message));
    await s.goto(url); return s;
  };
  const gir = async (s, yeni) => {
    await s.click('#hesapBtn'); if (yeni) await s.click('#hGecis');
    await s.fill('#hAd', 'arayuz_kisi'); await s.fill('#hSifre', 'arayüz şifresi');
  };
  const pc = await cihaz(1366);
  await pc.click('.heroActions [data-bury]'); await pc.fill('#fTitle', 'Hesaplı taş'); await pc.click('#fBtn');
  await pc.locator('#grid', { hasText: 'Hesaplı taş' }).waitFor();
  await gir(pc, true);
  await pc.locator('#hAktarYazi', { hasText: '1 taşı' }).waitFor();
  assert.equal(await pc.isChecked('#hAktar'), true);
  await pc.click('#hGonder');
  await pc.locator('#hesapAd', { hasText: 'arayuz_kisi' }).waitFor();
  await pc.reload();
  await pc.locator('#hesapAd', { hasText: 'arayuz_kisi' }).waitFor();
  await pc.click('#hesapBtn'); await pc.click('#hCikis');
  await pc.locator('#hesapAd', { hasText: 'Giriş' }).waitFor();
  await pc.click('.sections [data-tab=planlar]');
  await pc.locator('#mineSum', { hasText: 'Henüz' }).waitFor();
  const tel = await cihaz(390);
  await gir(tel, false); await tel.fill('#hSifre', 'yanlış şifre'); await tel.click('#hGonder');
  await tel.locator('#hHata', { hasText: 'yanlış' }).waitFor();
  await tel.fill('#hSifre', 'arayüz şifresi'); await tel.click('#hGonder');
  await tel.locator('#hesapBox').waitFor({ state: 'hidden' });
  await tel.click('.sections [data-tab=planlar]');
  await tel.locator('#mine', { hasText: 'Hesaplı taş' }).waitFor();
  for (const w of [320, 360, 390]) {
    await tel.setViewportSize({ width: w, height: 844 });
    assert.equal(await tel.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, w + ' px taşma');
  }
  assert.deepEqual([...pc.hatalar, ...tel.hatalar], []);
  await pc.context().close(); await tel.context().close();
});
test('Kategori ve ölüm sebebinde "Diğer" seçilince yazma alanı açılır', { skip }, async () => {
  const s = await tarayici.newPage({ viewport: { width: 390, height: 844 } });
  await s.goto(url);
  await s.click('.heroActions [data-bury]');
  await s.fill('#fTitle', 'Bahçe işleri');
  for (const k of ['#fCat', '#fCause']) {
    assert.equal(await s.isVisible(k + 'Other'), false);
    await s.selectOption(k, 'Diğer');
    assert.equal(await s.isVisible(k + 'Other'), true);
  }
  await s.fill('#fCatOther', 'Bahçe');
  await s.click('#fBtn');
  assert.equal(await s.textContent('#fErr'), 'Sebebini yaz ya da listeden seç.');
  await s.fill('#fCauseOther', 'Toprak donmuştu, kürek de kırılmıştı');
  await s.click('#fBtn');
  await s.locator('.stoneCause', { hasText: 'Toprak donmuştu, kürek de kırılmıştı' }).waitFor();
  assert.equal(await s.isVisible('#fCauseOther'), false);
  await s.close();
});
test('Hedefi küçültmek taşı kırarsa sahne açılır ve mumlar güncellenir', { skip }, async () => {
  const p = plan('h', 'Resim', false); p.goal = 5;
  const s = await planlarla([p]);
  await s.route('**/api/revivals/h/goal', r => { p.goal = 1; p.brokenAt = gun(0); return r.fulfill({ json: { ...p, me: { candles: 4, odul: 3 } } }); });
  await s.click('[data-op=goal-open]');
  await s.click('[data-op=goal][data-goal="1"]');
  await s.locator('.bs').waitFor();
  assert.equal(await s.textContent('#bal'), '4');
  await s.close();
});
test('Kendi taşında "Ben de" kapalı görünür, basınca sayı artmaz', { skip }, async () => {
  const s = await tarayici.newPage({ viewport: { width: 390, height: 844 } });
  await s.goto(url);
  await s.click('.heroActions [data-bury]');
  await s.fill('#fTitle', 'Kendi taşım');
  await s.click('#fBtn');
  const b = s.locator('.gardenStone', { hasText: 'Kendi taşım' }).locator('[data-k=metoo][aria-disabled=true]');
  await b.waitFor();
  await b.click({ force: true });
  await s.locator('#toast', { hasText: 'Bu senin taşın' }).waitFor();
  assert.equal((await b.textContent()).trim(), '0');
  await s.close();
});
