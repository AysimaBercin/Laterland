const { test, before, after } = require('node:test');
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
  assert.equal(plan.me.candles,3);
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
test('Aynı taşı bırakıp yeniden diriltmek ikinci kez mum kazandırmaz', async () => {
  const ip = '198.51.100.13', v = 'mum-ciftcisi', g = await api('graves', { ...grave, title: 'Mum tarlası' }, 201, v, ip);
  const mumlar = [];
  for (let i = 0; i < 3; i++) {
    const p = await api('graves/' + g.id + '/revive', { step: 'Beş dakika yürü', goal: 1 }, 201, v, ip);
    mumlar.push([p.me.candles, p.me.odul]);
    await api('revivals/' + p.id + '/abandon', {}, 200, v, ip);
  }
  assert.deepEqual(mumlar, [[4, 3], [4, 0], [4, 0]]);
});
test('Çiçek ve "ben de" bir kişiden bir kez sayılır, aynı anda gelen isteklerde bile', async () => {
  const ip = '198.51.100.14', g = await api('graves', { ...grave, title: 'Çiçekli taş' }, 201, 'cicekci-1', ip);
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
