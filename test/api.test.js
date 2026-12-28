const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { sunucu } = require('./ortam');
let url, server;
before(async () => { ({ server, url } = await sunucu('laterland_test_api')); });
after(() => { server.close(); setImmediate(() => process.exit()); });
const today = new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Istanbul'});
const grave = {title:'Her gün yürümek',cat:'Spor',cause:'Yarın başlarım',died:today,lesson:'5 dakika ile başla.'};
async function api(path, body, status=200, visitor='demo-kisi-1', ip='198.51.100.1', extra={}) {
  const r = await fetch(url+'/api/'+path, {
    headers:{'Content-Type':'application/json','X-Visitor':visitor,'CF-Connecting-IP':ip,...extra},
    ...(body ? {method:'POST',body:JSON.stringify(body)} : {})
  });
  const data = await r.json();
  assert.equal(r.status,status,JSON.stringify(data));
  return data;
}
test('Tarihleri ve boş kayıtları doğrular',async()=>{
  await api('graves',{...grave,born:'2025-02-30'},400);
  await api('graves',{...grave,title:' '},400);
  await api('graves',{...grave,died:'2099-12-30'},400);
  await api('analytics?days=42',null,400);
});
test('Gömme, mum, çiçek, diriltme, gün kaydı ve topluluk analizi',async()=>{
  const g=await api('graves',grave,201);
  assert.equal(g.me.candles,1);
  assert.equal((await api('mine',null,200,'demo-kisi-2')).graves.length,0);
  assert.equal((await api('graves'))[0].owner,undefined);
  assert.equal((await api('graves/'+g.id+'/candle',{})).me.candles,0);
  await api('graves/'+g.id+'/candle',{},402);
  assert.equal((await api('graves/'+g.id+'/flower',{})).flowers,1);
  const path='graves/'+g.id+'/revive';
  const body={step:'Bugün beş dakika yürü',goal:3};
  const plan=await api(path,body,201);
  assert.equal(plan.me.candles,0);
  await api(path,body,409);
  const dayPath='revivals/'+plan.id+'/day';
  await api(dayPath,{day:today},404,'demo-kisi-2');
  await api(dayPath,{day:'2026-02-31'},400);
  for(let i=0;i<2;i++) assert.deepEqual((await api(dayPath,{day:today,mark:true})).days,[today]);
  const stats=await api('stats');
  assert.equal(stats.revived,1);
  assert.equal(stats.candles,1);
  assert.equal(stats.flowers,1);
  for(const period of [0,7,30]){
    const a=await api('analytics?days='+period);
    assert.equal(a.total,1);assert.equal(a.week.length,7);assert.equal(a.week[6].n,1);
    assert.equal(a.revive.rate,100);
  }
  assert.deepEqual((await api(dayPath,{day:today})).days,[]);
});
test('Ana sayfanın görseli, yazı tipleri ve betikleri hazır',async()=>{
  const html=await (await fetch(url)).text();
  assert.doesNotThrow(()=>new Function(html.split('<script>')[1].split('</script>')[0]));
  const css=await (await fetch(url+'/assets/night.css')).text();
  for(const [,name] of css.matchAll(/url\(([^)]+)\)/g)){
    const res=await fetch(url+'/assets/'+name);
    assert.equal(res.status,200,name);
    await res.arrayBuffer();
  }
});
test('Sahibi taşını düzenler ve siler, başkası yapamaz; 3 bildirim taşı gizler', async () => {
  const g = await api('graves', { ...grave, title: 'Silinecek taş' }, 201, 'sahip-kisi-1');
  await api('graves/' + g.id + '/duzenle', { title: 'Başkası', epitaph: 'x', lesson: '' }, 404, 'yabanci-kisi');
  assert.equal((await api('graves/' + g.id + '/duzenle', { title: 'Yeni ad', epitaph: '', lesson: 'Ders' }, 200, 'sahip-kisi-1')).title, 'Yeni ad');
  await api('graves/' + g.id + '/sil', {}, 404, 'yabanci-kisi');
  await api('graves/' + g.id + '/sil', {}, 200, 'sahip-kisi-1');
  assert.ok(!(await api('graves')).some(x => x.id === g.id));
  const h = await api('graves', { ...grave, title: 'Bildirilecek taş' }, 201, 'sahip-kisi-2');
  for (const n of [1, 2]) assert.equal((await api('graves/' + h.id + '/bildir', { reason: 'uygunsuz' }, 200, 'bildiren-' + n, '192.0.2.' + n)).hidden, false);
  await api('graves/' + h.id + '/bildir', {}, 200, 'bildiren-1', '192.0.2.1');
  assert.equal((await api('graves/' + h.id + '/bildir', {}, 200, 'bildiren-3', '192.0.2.3')).hidden, true);
  assert.ok(!(await api('graves')).some(x => x.id === h.id));
  assert.equal((await api('graves/' + h.id + '/metoo', {}, 200, 'bildiren-4')).metoo, 1);
});

// ---------- Denetimde bulunan hatalar: her birinin geri dönmesini yakalayan bir test ----------
test('Taş silinince onu dirilten başka kişinin planı kaybolmaz', async () => {
  const ip = '198.51.100.11', g = await api('graves', { ...grave, title: 'Ortak taş' }, 201, 'silen-kisi', ip);
  const plan = await api('graves/' + g.id + '/revive', { step: 'Beş dakika yürü', goal: 3 }, 201, 'dirilten-kisi', ip);
  await api('graves/' + g.id + '/revive', { step: 'Kendi planım', goal: 3 }, 201, 'silen-kisi', ip);
  await api('revivals/' + plan.id + '/day', { day: today }, 200, 'dirilten-kisi', ip);
  const once = (await api('stats')).revived;
  await api('graves/' + g.id + '/sil', {}, 200, 'silen-kisi', ip);
  const [kalan] = await api('revivals', null, 200, 'dirilten-kisi', ip);
  assert.equal(kalan.id, plan.id);
  assert.equal(kalan.title, 'Ortak taş');
  assert.equal(kalan.cat, 'Spor');
  assert.deepEqual(kalan.days, [today]);
  assert.deepEqual((await api('revivals/' + plan.id + '/day', { day: today }, 200, 'dirilten-kisi', ip)).days, []);
  assert.equal((await fetch(url + '/api/revivals/' + plan.id + '/takvim.ics')).status, 200);
  assert.equal((await api('revivals', null, 200, 'silen-kisi', ip)).length, 0);
  assert.equal((await api('stats')).revived, once - 1);
});
test('Aynı bağlantıdan uydurma kimliklerle taş gizletilemez', async () => {
  const g = await api('graves', { ...grave, title: 'Hedefteki taş' }, 201, 'magdur-kisi', '198.51.100.12');
  for (let i = 0; i < 5; i++) assert.equal((await api('graves/' + g.id + '/bildir', {}, 200, 'uydurma-' + i, '203.0.113.5')).hidden, false);
  for (let i = 0; i < 5; i++) assert.equal((await api('graves/' + g.id + '/bildir', {}, 200, 'uydurma-6-' + i, '2001:db8:1:2::' + (i + 1))).hidden, false);
  assert.ok((await api('graves')).some(x => x.id === g.id));
});
// Planı haftada bir gün hedefiyle, saati haftalarca ileri alarak taş kırılana kadar yürütür.
async function kir(tas, v, ip, extra) {
  const p = await api('graves/' + tas + '/revive', { step: 'Beş dakika yürü', goal: 1 }, 201, v, ip, extra), oncesi = [], simdi = Date.now();
  let son;
  try {
    for (let i = 0; i < 3; i++) {
      mock.timers.enable({ apis: ['Date'], now: simdi + i * 7 * 864e5 });
      const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
      son = await api('revivals/' + p.id + '/day', { day, mark: true }, 200, v, ip, extra);
      if (i < 2) oncesi.push(son.me);
      mock.timers.reset();
    }
  } finally { mock.timers.reset(); }
  assert.ok(son.brokenAt);
  return { id: p.id, oncesi, son };
}
test('Diriltip bırakmak mum kazandırmaz, 3 mum taş kırılınca bir kez verilir', async () => {
  const ip = '198.51.100.13', v = 'mum-ciftcisi', g = await api('graves', { ...grave, title: 'Mum tarlası' }, 201, v, ip);
  for (let i = 0; i < 3; i++) {
    const p = await api('graves/' + g.id + '/revive', { step: 'Beş dakika yürü', goal: 1 }, 201, v, ip);
    assert.equal(p.me.candles, 1);
    await api('revivals/' + p.id + '/abandon', {}, 200, v, ip);
  }
  const ilk = await kir(g.id, v, ip);
  assert.deepEqual(ilk.oncesi, [undefined, undefined]);
  assert.deepEqual([ilk.son.me.candles, ilk.son.me.odul], [4, 3]);
  // Aynı günü yeniden göndermek ya da taşı baştan kırmak ödülü tekrarlamaz.
  assert.equal((await api('revivals/' + ilk.id + '/day', { day: ilk.son.days[0], mark: true }, 200, v, ip)).me.odul, 0);
  await api('revivals/' + ilk.id + '/abandon', {}, 200, v, ip);
  const ikinci = await kir(g.id, v, ip);
  assert.deepEqual([ikinci.son.me.candles, ikinci.son.me.odul], [4, 0]);
});
test('Çiçek ve "ben de" bir kişiden bir kez sayılır, aynı anda gelen isteklerde bile', async () => {
  const ip = '198.51.100.14', g = await api('graves', { ...grave, title: 'Çiçekli taş' }, 201, 'cicekli-sahip', ip);
  for (const k of ['flower', 'metoo']) {
    const gonder = v => fetch(url + '/api/graves/' + g.id + '/' + k, { method: 'POST', body: '{}', headers: { 'X-Visitor': v, 'CF-Connecting-IP': ip } }).then(r => r.status);
    const kodlar = await Promise.all(Array.from({ length: 5 }, () => gonder('cicekci-1')));
    assert.deepEqual(kodlar.sort(), [200, 409, 409, 409, 409]);
    assert.equal(await gonder('cicekci-2'), 200);
  }
  const son = (await api('graves')).find(x => x.id === g.id);
  assert.deepEqual([son.flowers, son.metoo], [2, 2]);
  await api('graves/yok/flower', {}, 404, 'cicekci-1', ip);
});
test('İstek sınırı uydurma X-Forwarded-For ile aşılamaz', async () => {
  const kodlar = [];
  for (let i = 0; i < 31; i++) kodlar.push((await fetch(url + '/api/graves/yok/flower', { method: 'POST', body: '{}', headers: { 'X-Visitor': 'hizli-kisi', 'CF-Connecting-IP': '203.0.113.99', 'X-Forwarded-For': '10.0.0.' + i } })).status);
  assert.deepEqual([kodlar[29], kodlar[30]], [404, 429]);
});
test('Gizlilik metni güncel, hiçbir sayfa Google Fonts yüklemiyor', async () => {
  const oku = async yol => (await fetch(url + yol)).text();
  for (const yol of ['/', '/gizlilik', '/olmayan-sayfa', '/assets/night.css']) {
    const metin = await oku(yol);
    assert.doesNotMatch(metin, /fonts\.(googleapis|gstatic)\.com/, yol);
    for (const [, dosya] of metin.matchAll(/url\((\/assets\/[^)]+)\)/g)) assert.equal((await fetch(url + dosya)).status, 200, dosya);
  }
  const g = await oku('/gizlilik');
  assert.match(g, /Gömdüklerim/);
  assert.match(g, /github\.com\/AysimaBercin\/Laterland\/issues/);
  assert.doesNotMatch(g, /Google Fonts/);
});

// ---------- İsteğe bağlı üyelik ----------
async function hesapIstegi(yol, govde, { durum = 200, kisi = 'misafir-kisi', ip = '198.51.100.40', cerez = '' } = {}) {
  const r = await fetch(url + '/api/' + yol, { method: govde ? 'POST' : 'GET', body: govde && JSON.stringify(govde),
    headers: { 'Content-Type': 'application/json', 'X-Visitor': kisi, 'CF-Connecting-IP': ip, Cookie: cerez } });
  const veri = await r.json(), satir = r.headers.get('set-cookie') || '';
  assert.equal(r.status, durum, JSON.stringify(veri));
  return { veri, satir, cerez: satir.split(';')[0] };
}
test('Hesap açınca misafirin taşları, planları ve mumları hesaba geçer; başka cihazdan girince görünür', async () => {
  const g = await api('graves', grave, 201, 'uye-telefon', '198.51.100.41');
  await kir(g.id, 'uye-telefon', '198.51.100.41');
  const h = await hesapIstegi('hesap/ac', { ad: 'Ayse_1', sifre: 'uzun bir şifre', aktar: true }, { durum: 201, kisi: 'uye-telefon' });
  assert.deepEqual([h.veri.hesap, h.veri.candles], ['ayse_1', 4]);
  assert.match(h.satir, /HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/);
  assert.ok(!JSON.stringify(h.veri).includes('hesap-'));
  const bilgisayar = await hesapIstegi('hesap/gir', { ad: 'AYSE_1', sifre: 'uzun bir şifre' }, { kisi: 'uye-bilgisayar' });
  const benim = (await hesapIstegi('mine', null, { kisi: 'uye-bilgisayar', cerez: bilgisayar.cerez })).veri;
  assert.deepEqual([benim.graves.length, benim.revivals.length], [1, 1]);
  // Misafir kimliği artık boş: taşı düzenleyemez, mumu yok.
  assert.equal((await api('mine', null, 200, 'uye-telefon')).graves.length, 0);
  assert.equal((await api('me', null, 200, 'uye-telefon')).candles, 0);
  await api('graves/' + g.id + '/sil', {}, 404, 'uye-telefon', '198.51.100.41');
  await hesapIstegi('graves/' + g.id + '/sil', {}, { cerez: bilgisayar.cerez });
});
test('Girişte misafir kayıtları yalnız istenirse taşınır ve ödül iki kez sayılmaz', async () => {
  const g = await api('graves', grave, 201, 'aktar-baska', '198.51.100.42');
  const uye = await hesapIstegi('hesap/ac', { ad: 'aktaran', sifre: 'dokuz sekiz yedi' }, { durum: 201, kisi: 'aktar-misafir' });
  assert.equal(uye.veri.candles, 1);
  await kir(g.id, 'uye-tarayicisi', '198.51.100.42', { Cookie: uye.cerez });
  await kir(g.id, 'aktar-misafir', '198.51.100.42');
  const bilgi = { ad: 'aktaran', sifre: 'dokuz sekiz yedi' };
  assert.equal((await hesapIstegi('hesap/gir', bilgi, { kisi: 'aktar-misafir' })).veri.candles, 4);
  assert.equal((await api('mine', null, 200, 'aktar-misafir')).revivals.length, 1);
  const son = await hesapIstegi('hesap/gir', { ...bilgi, aktar: true }, { kisi: 'aktar-misafir' });
  assert.equal(son.veri.candles, 4);
  assert.equal((await hesapIstegi('mine', null, { cerez: son.cerez })).veri.revivals.length, 2);
});
test('Zayıf şifre, geçersiz ya da alınmış kullanıcı adı ve yanlış şifre reddedilir', async () => {
  const s = 'gizli kelimem';
  for (const [ad, sifre] of [['ab', s], ['ayşe', s], ['a b c', s], ['deneme1', 'kısa'], ['deneme1', '12345678'], ['deneme1', 'aaaaaaaaaa'], ['deneme12', 'Deneme12'], ['deneme1', 12345678], ['deneme1', 'x'.repeat(101)]])
    await hesapIstegi('hesap/ac', { ad, sifre }, { durum: 400 });
  await hesapIstegi('hesap/ac', { ad: 'deneme1', sifre: s }, { durum: 201 });
  await hesapIstegi('hesap/ac', { ad: 'Deneme1', sifre: s }, { durum: 409 });
  const yanlis = await hesapIstegi('hesap/gir', { ad: 'deneme1', sifre: 'başka şifre' }, { durum: 401 });
  const yok = await hesapIstegi('hesap/gir', { ad: 'olmayan_kisi', sifre: 'başka şifre' }, { durum: 401 });
  assert.equal(yanlis.veri.error, yok.veri.error); // hesabın var olup olmadığını söylemez
});
test('Şifre denemesi sınırlıdır; sınır başka ağdaki asıl sahibini kilitlemez', async () => {
  const b = { ad: 'kilitli', sifre: 'doğru şifre bu' };
  await hesapIstegi('hesap/ac', b, { durum: 201 });
  for (let i = 0; i < 8; i++) await hesapIstegi('hesap/gir', { ...b, sifre: 'yanlış ' + i }, { durum: 401, ip: '198.51.100.50' });
  await hesapIstegi('hesap/gir', b, { durum: 429, ip: '198.51.100.50' });
  await hesapIstegi('hesap/gir', b, { ip: '198.51.100.51' });
});
test('Çıkış oturumu sunucuda kapatır; uydurma çerez ve hesap kimliği işe yaramaz', async () => {
  const u = await hesapIstegi('hesap/ac', { ad: 'cikan', sifre: 'çıkacağım birazdan' }, { durum: 201, ip: '198.51.100.52' });
  assert.equal((await hesapIstegi('me', null, { cerez: u.cerez })).veri.hesap, 'cikan');
  await hesapIstegi('hesap/cik', {}, { cerez: u.cerez, ip: '198.51.100.52' });
  assert.equal((await hesapIstegi('me', null, { cerez: u.cerez })).veri.hesap, null);
  assert.equal((await hesapIstegi('me', null, { cerez: 'laterland_oturum=' + 'a'.repeat(64) })).veri.hesap, null);
  await hesapIstegi('me', null, { durum: 400, kisi: 'hesap-00000000-0000-0000-0000-000000000000' });
});
test('Şifre değişince diğer cihazlar çıkar; hesap silinince taş kalır, planlar ve oturum gider', async () => {
  const ip = '198.51.100.53', b = { ad: 'degisen', sifre: 'eski şifrem 1' };
  const a = await hesapIstegi('hesap/ac', b, { durum: 201, ip }), c = await hesapIstegi('hesap/gir', b, { ip });
  await hesapIstegi('hesap/sifre', { sifre: 'yanlış olan', yeni: 'yeni şifrem 2' }, { durum: 401, ip, cerez: a.cerez });
  await hesapIstegi('hesap/sifre', { sifre: b.sifre, yeni: 'yeni şifrem 2' }, { ip, cerez: a.cerez });
  assert.equal((await hesapIstegi('me', null, { cerez: a.cerez })).veri.hesap, 'degisen');
  assert.equal((await hesapIstegi('me', null, { cerez: c.cerez })).veri.hesap, null);
  await hesapIstegi('hesap/gir', b, { durum: 401, ip });
  const g = (await hesapIstegi('graves', grave, { durum: 201, ip, cerez: a.cerez })).veri;
  await hesapIstegi('graves/' + g.id + '/revive', { step: 'Beş dakika', goal: 3 }, { durum: 201, ip, cerez: a.cerez });
  await hesapIstegi('hesap/sil', { sifre: b.sifre }, { durum: 401, ip, cerez: a.cerez });
  await hesapIstegi('hesap/sil', { sifre: 'yeni şifrem 2' }, { ip, cerez: a.cerez });
  assert.equal((await hesapIstegi('me', null, { cerez: a.cerez })).veri.hesap, null);
  const kalan = (await api('graves')).find(x => x.id === g.id);
  assert.equal(kalan.revived, 0);
  await hesapIstegi('hesap/sifre', { sifre: 'x', yeni: 'başka bir şifre' }, { durum: 401, ip });
});
test('Ölüm sebebinde "Diğer" seçilince yazılan sebep kaydedilir, denetlenir ve analize girer',async()=>{
  const kisi='demo-kisi-sebep', ip='198.51.100.77', diger={...grave,cause:'Diğer'};
  const g=await api('graves',{...diger,causeOther:'  Havalar çok soğuktu '},201,kisi,ip);
  assert.equal(g.cause,'Havalar çok soğuktu');
  assert.ok((await api('analytics?days=0')).causes.some(x=>x.name==='Havalar çok soğuktu'));
  assert.equal((await api('graves',{...diger},201,kisi,ip)).cause,'Diğer');
  assert.equal((await api('graves',{...grave,causeOther:'Yok sayılır'},201,kisi,ip)).cause,grave.cause);
  await api('graves',{...diger,causeOther:'www.reklam.com'},400,kisi,ip);
  await api('graves',{...grave,cause:'Listede olmayan'},400,kisi,ip);
});
test('Bırakılan plan sayılara ve hayaletlere girmez, gizlenen taş analizde görünmez', async () => {
  const v = 'sayim-kisi', ip = '198.51.100.80', once = [(await api('stats')).revived, (await api('analytics?days=0')).revive.total];
  const g = await api('graves', { ...grave, title: 'Bırakılan iş' }, 201, v, ip), bul = async () => (await api('graves')).find(x => x.id === g.id);
  const k = await kir(g.id, v, ip);
  assert.deepEqual([(await bul()).revived, (await bul()).revived_broken], [1, 1]);
  await api('revivals/' + k.id + '/abandon', {}, 200, v, ip);
  assert.deepEqual([(await bul()).revived, (await bul()).revived_broken], [0, 0]);
  assert.deepEqual([(await api('stats')).revived, (await api('analytics?days=0')).revive.total], once);
  const gizli = await api('graves', { ...grave, cause: 'Diğer', causeOther: 'gizlenecek sebep' }, 201, v, ip), toplam = (await api('stats')).graves;
  const sebepler = async () => (await api('analytics?days=0')).causes.map(x => x.name);
  assert.ok((await sebepler()).includes('Gizlenecek sebep'));
  for (const n of [1, 2, 3]) await api('graves/' + gizli.id + '/bildir', {}, 200, 'gizleyen-' + n, '192.0.2.8' + n);
  assert.ok(!(await sebepler()).includes('Gizlenecek sebep'));
  assert.equal((await api('stats')).graves, toplam - 1);
});
test('Hedef küçültülünce işaretli günler yetiyorsa taş kırılır ve ödül gelir', async () => {
  const v = 'hedef-kisi', ip = '198.51.100.81', g = await api('graves', { ...grave, title: 'Büyük hedef' }, 201, v, ip);
  const p = await api('graves/' + g.id + '/revive', { step: 'Beş dakika yürü', goal: 5 }, 201, v, ip), simdi = Date.now();
  try {
    for (let i = 0; i < 3; i++) {
      mock.timers.enable({ apis: ['Date'], now: simdi + i * 7 * 864e5 });
      assert.equal((await api('revivals/' + p.id + '/day', { day: new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' }), mark: true }, 200, v, ip)).brokenAt, null);
      if (i < 2) mock.timers.reset();
    }
    const x = await api('revivals/' + p.id + '/goal', { goal: 1 }, 200, v, ip);
    assert.ok(x.brokenAt);
    assert.deepEqual([x.me.candles, x.me.odul], [4, 3]);
  } finally { mock.timers.reset(); }
});
test('Elle yazılan sebep listedekiyle aynıysa ayrı satır olmaz; 20\'den fazla taş da listelenir', async () => {
  const v = 'cok-tas-kisi';
  assert.equal((await api('graves', { ...grave, cause: 'Diğer', causeOther: 'motivasyon KAYBI' }, 201, v, '198.51.100.82')).cause, 'Motivasyon kaybı');
  assert.equal((await api('graves', { ...grave, cat: 'Diğer', catOther: 'iş' }, 201, v, '198.51.100.82')).cat, 'İş');
  for (let i = 0; i < 21; i++) await api('graves', { ...grave, title: 'Taş ' + i }, 201, v, '198.51.100.82');
  assert.equal((await api('mine', null, 200, v)).graves.length, 23);
});
test('Kişi kendi taşına "Ben de" diyemez, başkası diyebilir', async () => {
  const g = await api('graves', { ...grave, title: 'Kendi taşım' }, 201, 'bende-sahip', '198.51.100.83');
  await api('graves/' + g.id + '/metoo', {}, 403, 'bende-sahip', '198.51.100.83');
  assert.equal((await api('graves/' + g.id + '/flower', {}, 200, 'bende-sahip', '198.51.100.83')).metoo, 0);
  assert.equal((await api('graves/' + g.id + '/metoo', {}, 200, 'bende-baska', '198.51.100.84')).metoo, 1);
});
