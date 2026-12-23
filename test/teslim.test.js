const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { postgres, sema } = require('./ortam');
const oku = ad => fs.readFileSync(path.join(__dirname, '..', ad), 'utf8');

test('Sitede proje tanıtımı ve ekip bilgisi var', () => {
  const alt = oku('public/index.html').match(/<footer>([\s\S]*?)<\/footer>/)[1];
  assert.match(alt, /web uygulaması/);
  assert.match(alt, /Aysima Berçin, Büyük Veri Analistliği/);
});

test('Kodun okuduğu her ortam değişkeni README dosyasında, elle doldurulanlar .env.example içinde', () => {
  const kod = ['server.js', 'scripts/yedek.js', 'scripts/ornek-veri.js', 'test/ortam.js'].map(oku).join('\n');
  const adlar = new Set([...kod.matchAll(/process\.env\.([A-Z_]+)/g)].map(m => m[1]));
  const ornek = oku('.env.example'), readme = oku('README.md');
  for (const ad of adlar) {
    assert.ok(readme.includes('`' + ad + '`'), ad + ' README içinde yok');
    if (ad !== 'RENDER') assert.match(ornek, new RegExp('^' + ad + '=', 'm'));
  }
});

test('Örnek veri boş veritabanına eklenir, dolu veritabanına dokunmaz', { skip: !postgres && 'TEST_DATABASE_URL tanımlı değil' }, async () => {
  const { baglan } = require('../sema'), { ekle } = require('../scripts/ornek-veri');
  const pool = baglan(await sema('laterland_test_ornek'));
  try {
    const n = await ekle(pool);
    await assert.rejects(ekle(pool), /zaten taş var/);
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM graves')).rows[0].n, n);
  } finally { await pool.end(); }
});
