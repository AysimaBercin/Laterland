// Laterland yedeği. Kullanım:
//   node scripts/yedek.js al yedek.json      veritabanını dosyaya kopyalar
//   node scripts/yedek.js yukle yedek.json   dosyayı DATABASE_URL'deki (yeni) veritabanına yükler
// Yükleme var olan hiçbir kaydı silmez ya da değiştirmez, yalnızca eksik olanları ekler.
const fs = require('fs');
const { baglan, kur } = require('../sema');

// Oturumlar (sessions) bilerek yedeklenmez: taşınınca herkes yeniden giriş yapar.
const TABLOLAR = ['settings', 'accounts', 'visitors', 'graves', 'revivals', 'rewards', 'reactions', 'reports'];

async function al(pool) {
  const c = await pool.connect();
  try {
    // Kopya sürerken yazılan kayıtlar yedeği tutarsız yapmasın.
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const tablolar = {};
    for (const t of TABLOLAR) {
      if (!(await c.query('SELECT to_regclass($1) AS var', [t])).rows[0].var) { tablolar[t] = []; continue; }
      tablolar[t] = (await c.query(`SELECT row_to_json(x) AS satir FROM ${t} x`)).rows.map(r => r.satir);
    }
    await c.query('COMMIT');
    return { surum: 1, tarih: new Date().toISOString(), tablolar };
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}

async function yukle(pool, yedek) {
  if (yedek.surum !== 1 || !yedek.tablolar) throw new Error('Bu dosya bir Laterland yedeği değil.');
  await kur(pool);
  const c = await pool.connect(), eklenen = {};
  try {
    await c.query('BEGIN');
    for (const t of TABLOLAR) {
      const satirlar = yedek.tablolar[t] || [];
      if (!satirlar.length) { eklenen[t] = 0; continue; }
      // Yedekte olmayan yeni sütunlar varsayılan değerini alsın diye yalnız yedekteki sütunlar yazılır.
      const { rows } = await c.query('SELECT attname AS ad FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped', [t]);
      const sutun = rows.map(r => r.ad).filter(ad => ad in satirlar[0]).map(ad => `"${ad}"`).join(',');
      eklenen[t] = (await c.query(`INSERT INTO ${t} (${sutun}) SELECT ${sutun} FROM json_populate_recordset(null::${t}, $1) ON CONFLICT DO NOTHING`, [JSON.stringify(satirlar)])).rowCount;
    }
    await c.query('COMMIT');
    return eklenen;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}

async function calistir([islem, dosya]) {
  if (!['al', 'yukle'].includes(islem) || !dosya) throw new Error('Kullanım: node scripts/yedek.js al|yukle dosya.json');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL tanımlı değil.');
  const pool = baglan(process.env.DATABASE_URL);
  try {
    if (islem === 'al') {
      const y = await al(pool);
      fs.writeFileSync(dosya, JSON.stringify(y), { mode: 0o600, flag: 'wx' }); // var olan yedeğin üstüne yazmaz
      console.log(`Yedek alındı: ${y.tablolar.graves.length} taş, ${y.tablolar.revivals.length} plan → ${dosya}`);
    } else {
      const n = await yukle(pool, JSON.parse(fs.readFileSync(dosya, 'utf8')));
      console.log(`Yüklendi: ${n.graves} taş, ${n.revivals} plan eklendi.`);
    }
  } finally { await pool.end(); }
}

if (require.main === module) calistir(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
module.exports = { al, yukle };
