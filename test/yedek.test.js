const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sema, postgres } = require('./ortam');

test('Yedek yeni bir veritabanına eksiksiz yüklenir ve var olan kaydı ezmez', { skip: !postgres && 'TEST_DATABASE_URL tanımlı değil' }, async () => {
  const { baglan, kur } = require('../sema');
  const { al, yukle } = require('../scripts/yedek');
  const eski = baglan(await sema('laterland_test_eski')), yeni = baglan(await sema('laterland_test_yeni'));
  try {
    await kur(eski);
    await eski.query(`INSERT INTO graves (id, title, cat, cause, epitaph, born, died, buried_by, candles, owner) VALUES ('t1', 'Gitar "çalmak" ğüşİı', 'Hobi', 'Yarın başlarım', 'Üç akor', '2025-01-31', '2026-03-29', '', 4, 'sahip-kisi')`);
    await eski.query(`INSERT INTO visitors (id, candles) VALUES ('sahip-kisi', 7)`);
    await eski.query(`INSERT INTO revivals (id, grave_id, visitor, step, days, broken_at) VALUES ('p1', 't1', 'sahip-kisi', 'Beş dakika', '["2026-12-21"]', now())`);
    await eski.query(`INSERT INTO reactions (grave_id, visitor, kind) VALUES ('t1', 'baska-kisi', 'flower')`);
    const yedek = JSON.parse(JSON.stringify(await al(eski)));
    assert.equal((await yukle(yeni, yedek)).graves, 1);
    assert.deepEqual((await al(yeni)).tablolar, yedek.tablolar);
    await yeni.query(`UPDATE graves SET title = 'Yeni ad' WHERE id = 't1'`);
    assert.equal((await yukle(yeni, yedek)).graves, 0);
    assert.equal((await yeni.query('SELECT title FROM graves')).rows[0].title, 'Yeni ad');
    await assert.rejects(yukle(yeni, { baska: 1 }), /yedeği değil/);
  } finally { await eski.end(); await yeni.end(); }
});

test('Eski sürümden kalan veritabanı (yeni tablolar yokken) yedeklenip yüklenir', { skip: !postgres && 'TEST_DATABASE_URL tanımlı değil' }, async () => {
  const { baglan, kur } = require('../sema');
  const { al, yukle } = require('../scripts/yedek');
  const eski = baglan(await sema('laterland_test_eski2')), yeni = baglan(await sema('laterland_test_yeni2'));
  try {
    await kur(eski);
    await eski.query('DROP TABLE reactions, rewards, settings, reports; ALTER TABLE revivals DROP COLUMN title, DROP COLUMN cat; ALTER TABLE graves DROP COLUMN hidden_at');
    await eski.query(`INSERT INTO graves (id, title, cat, cause, epitaph, buried_by) VALUES ('t1', 'Hentbol', 'Spor', 'Diğer', 'x', '')`);
    await eski.query(`INSERT INTO revivals (id, grave_id, visitor, step) VALUES ('p1', 't1', 'eski-kisi', 'Beş dakika')`);
    const n = await yukle(yeni, JSON.parse(JSON.stringify(await al(eski))));
    assert.deepEqual([n.graves, n.revivals], [1, 1]);
    // Canlı veritabanı da aynı yoldan yükseltilir: eski diriltme ödülünü almış sayılır.
    await kur(eski);
    assert.equal((await eski.query('SELECT count(*)::int AS n FROM rewards')).rows[0].n, 1);
    // Sonradan başlayan plan ödülünü taş kırılınca alır, sunucunun yeniden açılması onu almış saymaz.
    await eski.query(`INSERT INTO revivals (id, grave_id, visitor, step) VALUES ('p2', 't1', 'yeni-kisi', 'Beş dakika')`);
    await kur(eski);
    assert.equal((await eski.query('SELECT count(*)::int AS n FROM rewards')).rows[0].n, 1);
  } finally { await eski.end(); await yeni.end(); }
});
