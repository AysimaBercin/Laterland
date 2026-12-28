// Laterland veritabanı bağlantısı ve şeması. Sunucu ile yedek aracı aynı tanımı kullanır.
const crypto = require('crypto');
const { Pool } = require('pg');

const baglan = url => new Pool({ connectionString: url, ssl: /render\.com|neon|supabase/.test(url) ? { rejectUnauthorized: false } : false });

async function kur(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS graves (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, cat TEXT NOT NULL, cause TEXT NOT NULL,
    epitaph TEXT NOT NULL, born DATE, died DATE, buried_by TEXT NOT NULL,
    candles INT NOT NULL DEFAULT 0, flowers INT NOT NULL DEFAULT 0, metoo INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await pool.query(`ALTER TABLE graves ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'abandoned'`);
  await pool.query(`ALTER TABLE graves ADD COLUMN IF NOT EXISTS lesson TEXT NOT NULL DEFAULT ''`);
  // Eski sebep adlarını daha anlaşılır adlarla değiştir (kayıt silinmez, yalnız etiket güncellenir).
  await pool.query(`UPDATE graves SET cause = 'Telefon ve diziler' WHERE cause = 'Dizi maratonu'`);
  await pool.query(`UPDATE graves SET cause = 'Başka işe geçtim' WHERE cause = 'Yeni bir fikir'`);
  await pool.query(`ALTER TABLE graves ADD COLUMN IF NOT EXISTS owner TEXT`);
  await pool.query(`CREATE TABLE IF NOT EXISTS revivals (id TEXT PRIMARY KEY, grave_id TEXT NOT NULL, visitor TEXT NOT NULL,
    step TEXT NOT NULL, done BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), done_at TIMESTAMPTZ)`);
  await pool.query(`ALTER TABLE revivals ADD COLUMN IF NOT EXISTS days TEXT NOT NULL DEFAULT '[]'`);
  await pool.query(`ALTER TABLE revivals ADD COLUMN IF NOT EXISTS bdays TEXT NOT NULL DEFAULT '[]'`);
  await pool.query(`ALTER TABLE revivals ADD COLUMN IF NOT EXISTS plan_b TEXT NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE revivals ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE revivals ADD COLUMN IF NOT EXISTS goal INT NOT NULL DEFAULT 7`);
  await pool.query(`ALTER TABLE revivals ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'`);
  await pool.query(`ALTER TABLE revivals ADD COLUMN IF NOT EXISTS woke_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE revivals ADD COLUMN IF NOT EXISTS broken_at TIMESTAMPTZ`);
  await pool.query(`CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, candles INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await pool.query('CREATE INDEX IF NOT EXISTS revivals_by_grave ON revivals(grave_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS revivals_by_visitor ON revivals(visitor, status, created_at DESC)');
  await pool.query('CREATE INDEX IF NOT EXISTS graves_by_owner ON graves(owner, created_at DESC)');
  await pool.query('ALTER TABLE graves ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ');
  await pool.query(`CREATE TABLE IF NOT EXISTS reports (grave_id TEXT NOT NULL, visitor TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (grave_id, visitor))`);
  await pool.query('ALTER TABLE reports ADD COLUMN IF NOT EXISTS ip_hash TEXT');
  // Taş silinse de başkasının planı yaşasın diye başlık ve kategori plana kopyalanır.
  await pool.query('ALTER TABLE revivals ADD COLUMN IF NOT EXISTS title TEXT');
  await pool.query('ALTER TABLE revivals ADD COLUMN IF NOT EXISTS cat TEXT');
  // Her ziyaretçi bir taşa her tepkiden bir kez bırakabilir.
  await pool.query(`CREATE TABLE IF NOT EXISTS reactions (grave_id TEXT NOT NULL, visitor TEXT NOT NULL, kind TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (grave_id, visitor, kind))`);
  // Mum ödülü taş kırılınca, taş başına bir kez verilir. Tablo ilk kurulurken var olan diriltmeler ödülünü almış sayılır;
  // bu her açılışta yapılmaz, yoksa süren planlar taş kırılınca ödül alamaz.
  const odulVar = (await pool.query(`SELECT to_regclass('rewards') IS NOT NULL AS var`)).rows[0].var;
  await pool.query('CREATE TABLE IF NOT EXISTS rewards (visitor TEXT NOT NULL, grave_id TEXT NOT NULL, PRIMARY KEY (visitor, grave_id))');
  if (!odulVar) await pool.query('INSERT INTO rewards (visitor, grave_id) SELECT DISTINCT visitor, grave_id FROM revivals ON CONFLICT DO NOTHING');
  // İsteğe bağlı üyelik. visitor: hesabın taşlarını, mumlarını ve planlarını bağlayan kimlik; tarayıcıya hiç gönderilmez.
  await pool.query(`CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY, pass_hash TEXT NOT NULL, visitor TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL)`);
  await pool.query('CREATE INDEX IF NOT EXISTS sessions_by_user ON sessions(username)');
  await pool.query('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
}

// Bildirimlerde IP yerine bu gizli tuzla üretilen özet saklanır.
async function tuz(pool) {
  await pool.query(`INSERT INTO settings (key, value) VALUES ('ip_salt', $1) ON CONFLICT DO NOTHING`, [crypto.randomBytes(32).toString('hex')]);
  return (await pool.query(`SELECT value FROM settings WHERE key = 'ip_salt'`)).rows[0].value;
}

module.exports = { baglan, kur, tuz };
