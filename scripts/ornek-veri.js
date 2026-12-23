// Yerel denemeler için örnek kayıtlar. Kullanım: node --env-file=.env scripts/ornek-veri.js
// Yalnız boş bir veritabanına yazar. İçinde taş varsa hiçbir şeye dokunmadan durur.
const crypto = require('crypto');
const { baglan, kur } = require('../sema');

const TASLAR = [
  ['Gitar öğrenmek', 'Hobi', 'Motivasyon kaybı', 'Üç akor bildi, dördüncüsünü bekledi.', 'Her gün on dakika, haftada bir saatten iyiymiş.', 'abandoned', 2, 1, 3],
  ['Sabah koşusu', 'Spor', 'Yarın başlarım', 'Alarmı hep o susturdu.', 'Önce sadece ayakkabıyı giymekle başlamalıydım.', 'abandoned', 1, 2, 4],
  ['İngilizce kelime defteri', 'Dil öğrenme', 'Hedef çok büyüktü', 'Günde elli kelimeye dayanamadı.', 'Günde beş kelime yeterdi.', 'abandoned', 0, 1, 1],
  ['Staj başvurusu', 'Diğer', 'Sonuç alamadım', 'Denedi, olmadı, ama denedi.', 'Başvurudan önce birine okutmak iyi olurdu.', 'failed', 3, 2, 2],
  ['Blog açmak', 'Yan proje', 'Mükemmeliyetçilik', 'Teması seçilirken aramızdan ayrıldı.', 'Önce yazı, sonra tasarım.', 'abandoned', 0, 0, 1],
];

async function ekle(pool) {
  await kur(pool);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('LOCK TABLE graves IN EXCLUSIVE MODE');
    if ((await c.query('SELECT 1 FROM graves LIMIT 1')).rows[0]) throw new Error('Veritabanında zaten taş var, örnek veri eklenmedi.');
    for (const [title, cat, cause, epitaph, lesson, kind, candles, flowers, metoo] of TASLAR) {
      await c.query(`INSERT INTO graves (id, title, cat, cause, epitaph, lesson, kind, candles, flowers, metoo, buried_by, died)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Örnek kayıt',current_date)`,
        [crypto.randomUUID(), title, cat, cause, epitaph, lesson, kind, candles, flowers, metoo]);
    }
    await c.query('COMMIT');
    return TASLAR.length;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}

async function calistir() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL tanımlı değil. Örnek veri yalnız PostgreSQL ile çalışır.');
  const pool = baglan(process.env.DATABASE_URL);
  try { console.log(`${await ekle(pool)} örnek taş eklendi.`); }
  finally { await pool.end(); }
}

if (require.main === module) calistir().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { ekle };
