// İsteğe bağlı üyelik: şifre özeti, oturum anahtarı ve deneme sınırı.
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const OTURUM_GUN = 30, CEREZ = 'laterland_oturum', ONEK = 'hesap-';

// Şifre saklanmaz. Her hesaba ayrı bir tuzla, bilerek yavaş çalışan scrypt özeti saklanır.
async function ozetle(sifre) {
  const tuz = crypto.randomBytes(16);
  return tuz.toString('hex') + ':' + (await scrypt(sifre, tuz, 64)).toString('hex');
}
// Hesap yoksa da aynı hesabı yaparız; böylece yanıt süresi kullanıcı adının var olup olmadığını ele vermez.
const BOS = '00'.repeat(16) + ':' + '00'.repeat(64);
async function dogrula(sifre, ozet) {
  const [tuz, beklenen] = (ozet || BOS).split(':').map(x => Buffer.from(x, 'hex'));
  return crypto.timingSafeEqual(await scrypt(sifre, tuz, 64), beklenen) && !!ozet;
}

const yeniAnahtar = () => crypto.randomBytes(32).toString('hex');
const yeniKimlik = () => ONEK + crypto.randomUUID();
// Veritabanı sızsa bile oturumlar çalınamasın diye anahtarın kendisi değil özeti saklanır.
const anahtarOzeti = a => crypto.createHash('sha256').update(a).digest('hex');

const cerezOku = basliklar => (String(basliklar.cookie || '').match(/(?:^|;\s*)laterland_oturum=([0-9a-f]{64})(?:;|$)/) || [])[1] || null;
// HttpOnly: sayfadaki kod çerezi okuyamaz. SameSite=Lax: başka siteden gelen yazma isteğine çerez eklenmez.
const cerez = (anahtar, guvenli) => `${CEREZ}=${anahtar || ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${anahtar ? OTURUM_GUN * 86400 : 0}${guvenli ? '; Secure' : ''}`;

const adDuzelt = v => String(v || '').trim().toLowerCase();
function kuralHatasi(ad, sifre) {
  if (!/^[a-z0-9_]{3,20}$/.test(ad)) return 'Kullanıcı adı 3-20 karakter olmalı. Türkçe karakter kullanma; harf, rakam ve alt çizgi olur.';
  return sifreHatasi(sifre, ad);
}
function sifreHatasi(sifre, ad) {
  if (typeof sifre !== 'string' || sifre.length < 8) return 'Şifre en az 8 karakter olmalı.';
  if (sifre.length > 100) return 'Şifre en fazla 100 karakter olabilir.';
  if (sifre.toLowerCase() === ad || /^(.)\1+$/.test(sifre) || ['12345678', '123456789', '1234567890', 'password', 'qwertyui', 'sifre123', 'sifre1234'].includes(sifre.toLowerCase())) return 'Bu şifre çok kolay tahmin edilir.';
  return null;
}

// Şifre denemeleri: aynı ağdan aynı hesaba 15 dakikada 8, bir hesaba toplam 50 yanlış deneme.
const denemeler = new Map(), SURE = 15 * 60000;
function denemeHakki(ad, ip) {
  const simdi = Date.now();
  if (denemeler.size > 5000) for (const [k, d] of denemeler) if (simdi - d.t > SURE) denemeler.delete(k);
  const kayitlar = [[ad + '|' + ip, 8], [ad, 50]].map(([k, sinir]) => {
    let d = denemeler.get(k);
    if (!d || simdi - d.t > SURE) denemeler.set(k, d = { t: simdi, n: 0 });
    return { d, sinir };
  });
  if (kayitlar.some(x => x.d.n >= x.sinir)) return null;
  kayitlar.forEach(x => x.d.n++);
  return () => kayitlar.forEach(x => x.d.n--); // doğru şifre hak harcamaz
}

module.exports = { OTURUM_GUN, ONEK, ozetle, dogrula, yeniAnahtar, yeniKimlik, anahtarOzeti, cerezOku, cerez, adDuzelt, kuralHatasi, sifreHatasi, denemeHakki };
