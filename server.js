// Laterland — Node.js (bağımlılık: pg) + PostgreSQL
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const hesap = require('./hesap');

const PORT = process.env.PORT || 3000;
const CATS = ['Spor', 'Dil öğrenme', 'Yan proje', 'Diyet', 'Kitap', 'Ders', 'Hobi', 'Diğer'];
const CAUSES = ['Yarın başlarım', 'Hedef çok büyüktü', 'Plansız başladım', 'Sonuç alamadım', 'Motivasyon kaybı', 'Telefon ve diziler', 'Sınav haftası', 'Mükemmeliyetçilik', 'Başka işe geçtim', 'Diğer'];
const KINDS = ['abandoned', 'failed'];
const BREAK_REWARD = 3;
const REPORT_HIDE = 3; // 3 farklı ziyaretçi bildirince taş listeden gizlenir (silinmez)
const DEFAULT_EPITAPH = 'Bir gün başlanacaktı.';
const REACTIONS = { candle: 'candles', flower: 'flowers', metoo: 'metoo' };
const CITIES = { 'İstanbul': [41.01, 28.98], 'Ankara': [39.93, 32.86], 'İzmir': [38.42, 27.14], 'Bursa': [40.19, 29.06], 'Antalya': [36.90, 30.70], 'Eskişehir': [39.78, 30.52], 'Konya': [37.87, 32.48], 'Adana': [37.00, 35.32], 'Gaziantep': [37.07, 37.38], 'Kayseri': [38.73, 35.48], 'Samsun': [41.29, 36.33], 'Trabzon': [41.00, 39.72], 'Diyarbakır': [37.91, 40.24], 'Erzurum': [39.90, 41.27], 'Denizli': [37.78, 29.09] };

// ---------- Depolama: DATABASE_URL varsa PostgreSQL, yoksa bellek (yerel geliştirme) ----------
// Hoş geldin mumu ve aynı taşın ödülü iki kez sayılmaz.
const tasinanMum = (mum, tekrar, yeniHesap) => yeniHesap ? mum - 1 : Math.max(0, mum - 1 - BREAK_REWARD * tekrar);
let store, salt = crypto.randomBytes(32).toString('hex');
if (process.env.DATABASE_URL) {
  const { baglan, kur, tuz } = require('./sema');
  async function islem(pool, f) {
    const c = await pool.connect();
    try { await c.query('BEGIN'); const v = await f(c); await c.query('COMMIT'); return v; }
    catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
    finally { c.release(); }
  }
  // Misafirin taşlarını, planlarını ve mumlarını hesaba geçirir. Hepsi tek işlemde olur, yarım kalmaz.
  async function tasi(c, eski, vid, yeniHesap) {
    const mum = (await c.query('SELECT candles FROM visitors WHERE id = $1 FOR UPDATE', [eski])).rows[0];
    const tekrar = (await c.query('SELECT count(*)::int AS n FROM rewards a JOIN rewards b USING (grave_id) WHERE a.visitor = $1 AND b.visitor = $2', [eski, vid])).rows[0].n;
    await c.query('UPDATE graves SET owner = $2 WHERE owner = $1', [eski, vid]);
    await c.query('UPDATE revivals SET visitor = $2 WHERE visitor = $1', [eski, vid]);
    for (const [t, s] of [['reactions', 'grave_id, kind, created_at'], ['rewards', 'grave_id'], ['reports', 'grave_id, reason, created_at, ip_hash']]) {
      await c.query(`INSERT INTO ${t} (visitor, ${s}) SELECT $2, ${s} FROM ${t} WHERE visitor = $1 ON CONFLICT DO NOTHING`, [eski, vid]);
      await c.query(`DELETE FROM ${t} WHERE visitor = $1`, [eski]);
    }
    if (!mum) return;
    await c.query('UPDATE visitors SET candles = 0 WHERE id = $1', [eski]);
    await c.query('UPDATE visitors SET candles = candles + $2 WHERE id = $1', [vid, tasinanMum(mum.candles, tekrar, yeniHesap)]);
  }
  const pool = baglan(process.env.DATABASE_URL);
  store = {
    async init() { await kur(pool); salt = await tuz(pool); },
    async list(sort, cat) {
      const order = sort === 'mourned' ? '(candles + flowers + metoo) DESC, created_at DESC' : 'created_at DESC';
      const args = [];
      let where = '';
      if (cat === 'Diğer') { where = 'WHERE NOT (cat = ANY($1))'; args.push(CATS.filter(c => c !== 'Diğer')); }
      else if (cat) { where = 'WHERE cat = $1'; args.push(cat); }
      const { rows } = await pool.query(`SELECT g.*, (SELECT count(*) FROM revivals r WHERE r.grave_id = g.id AND r.status = 'active')::int AS revived,
        (SELECT count(*) FROM revivals r WHERE r.grave_id = g.id AND r.status = 'active' AND r.done)::int AS revived_done
        FROM graves g ${where ? where.replace('cat', 'g.cat') + ' AND' : 'WHERE'} g.hidden_at IS NULL ORDER BY ${order} LIMIT 500`, args);
      const rv = await pool.query('SELECT grave_id, days, goal, created_at, broken_at FROM revivals WHERE status = \'active\'');
      const br = {}; rv.rows.forEach(r => { if (r.broken_at || isBroken(parseDays(r.days), r.goal, r.created_at)) br[r.grave_id] = (br[r.grave_id] || 0) + 1; });
      return rows.map(r => ({ ...fromRow(r), revived_broken: br[r.id] || 0 }));
    },
    async add(g) {
      const { rows } = await pool.query(
        `INSERT INTO graves (id,title,cat,cause,epitaph,born,died,buried_by,candles,flowers,metoo,kind,lesson,owner)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [g.id || crypto.randomUUID(), g.title, g.cat, g.cause, g.epitaph, g.born || null, g.died || null, g.by,
         g.candles || 0, g.flowers || 0, g.metoo || 0, g.kind || 'abandoned', g.lesson || '', g.owner || null]);
      return fromRow(rows[0]);
    },
    async mine(vid) {
      const { rows } = await pool.query(`SELECT * FROM graves WHERE owner = $1 ORDER BY created_at DESC LIMIT 200`, [vid]);
      return rows.map(fromRow);
    },
    async sahibiMi(id, vid) { return !!(await pool.query('SELECT 1 FROM graves WHERE id = $1 AND owner = $2', [id, vid])).rows[0]; },
    async removeOwn(id, vid) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const { rows } = await c.query('SELECT title, cat FROM graves WHERE id = $1 AND owner = $2 FOR UPDATE', [id, vid]);
        if (!rows[0]) { await c.query('ROLLBACK'); return false; }
        // Taşı dirilten başka kişilerin planı kalır; yalnızca sahibinin kendi planı silinir.
        await c.query('UPDATE revivals SET title = $3, cat = $4 WHERE grave_id = $1 AND visitor <> $2', [id, vid, rows[0].title, rows[0].cat]);
        await c.query('DELETE FROM revivals WHERE grave_id = $1 AND visitor = $2', [id, vid]);
        await c.query('DELETE FROM reports WHERE grave_id = $1', [id]);
        await c.query('DELETE FROM reactions WHERE grave_id = $1', [id]);
        await c.query('DELETE FROM graves WHERE id = $1', [id]);
        await c.query('COMMIT');
        return true;
      } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
      finally { c.release(); }
    },
    async editOwn(id, vid, f) {
      const { rows } = await pool.query('UPDATE graves SET title = $3, epitaph = $4, lesson = $5 WHERE id = $1 AND owner = $2 RETURNING *', [id, vid, f.title, f.epitaph, f.lesson]);
      return rows[0] ? fromRow(rows[0]) : null;
    },
    async report(id, vid, reason, ipHash) {
      const g = await pool.query('SELECT id FROM graves WHERE id = $1', [id]); if (!g.rows[0]) return null;
      await pool.query('INSERT INTO reports (grave_id, visitor, reason, ip_hash) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [id, vid, reason, ipHash]);
      const { rows } = await pool.query('SELECT count(DISTINCT coalesce(ip_hash, visitor))::int AS n FROM reports WHERE grave_id = $1', [id]);
      if (rows[0].n >= REPORT_HIDE) await pool.query('UPDATE graves SET hidden_at = coalesce(hidden_at, now()) WHERE id = $1', [id]);
      return { n: rows[0].n, hidden: rows[0].n >= REPORT_HIDE };
    },
    async react(id, col) {
      const { rows } = await pool.query(`UPDATE graves SET ${col} = ${col} + 1 WHERE id = $1 RETURNING *`, [id]);
      return rows[0] ? fromRow(rows[0]) : null;
    },
    // Çiçek ve "ben de": kişi başına bir kez. Kayıt ile sayaç tek sorguda birlikte değişir.
    async reactOnce(id, vid, kind) {
      const col = REACTIONS[kind];
      const { rows } = await pool.query(`WITH yeni AS (INSERT INTO reactions (grave_id, visitor, kind) SELECT id, $2, $3 FROM graves WHERE id = $1 ON CONFLICT DO NOTHING RETURNING grave_id)
        UPDATE graves SET ${col} = ${col} + 1 WHERE id IN (SELECT grave_id FROM yeni) RETURNING *`, [id, vid, kind]);
      if (rows[0]) return fromRow(rows[0]);
      return (await pool.query('SELECT 1 FROM graves WHERE id = $1', [id])).rows[0] ? 'dup' : null;
    },
    async reward(vid, graveId, n) {
      const { rows } = await pool.query('INSERT INTO rewards (visitor, grave_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1', [vid, graveId]);
      return rows[0] ? { ...await this.earn(vid, n), odul: n } : { ...await this.me(vid), odul: 0 };
    },
    // ----- Üyelik -----
    async oturum(ozet) {
      const { rows } = await pool.query('SELECT a.username AS ad, a.visitor AS vid, a.pass_hash AS ozet FROM sessions s JOIN accounts a USING (username) WHERE s.token_hash = $1 AND s.expires_at > now()', [ozet]);
      return rows[0] || null;
    },
    async hesapBul(ad) { return (await pool.query('SELECT username AS ad, visitor AS vid, pass_hash AS ozet FROM accounts WHERE username = $1', [ad])).rows[0] || null; },
    async hesapAc(ad, ozet, misafir) {
      return islem(pool, async c => {
        const vid = hesap.yeniKimlik();
        const { rows } = await c.query('INSERT INTO accounts (username, pass_hash, visitor) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1', [ad, ozet, vid]);
        if (!rows[0]) return null;
        await c.query('INSERT INTO visitors (id) VALUES ($1)', [vid]);
        if (misafir) await tasi(c, misafir, vid, true);
        return { ad, vid };
      });
    },
    async misafirTasi(misafir, vid) { return islem(pool, c => tasi(c, misafir, vid, false)); },
    async oturumAc(ozet, ad) {
      await pool.query('DELETE FROM sessions WHERE expires_at < now()');
      await pool.query('INSERT INTO sessions (token_hash, username, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))', [ozet, ad, hesap.OTURUM_GUN]);
    },
    async oturumKapat(ozet) { await pool.query('DELETE FROM sessions WHERE token_hash = $1', [ozet]); },
    async sifreDegis(ad, ozet, kalan) {
      await islem(pool, async c => {
        await c.query('UPDATE accounts SET pass_hash = $2 WHERE username = $1', [ad, ozet]);
        await c.query('DELETE FROM sessions WHERE username = $1 AND token_hash <> $2', [ad, kalan]);
      });
    },
    // Taşlar mezarlıkta sahipsiz kalır; planlar, tepkiler ve hesap silinir.
    async hesapSil(ad, vid) {
      await islem(pool, async c => {
        await c.query('UPDATE graves SET owner = NULL WHERE owner = $1', [vid]);
        for (const t of ['revivals', 'reactions', 'rewards', 'reports']) await c.query(`DELETE FROM ${t} WHERE visitor = $1`, [vid]);
        await c.query('DELETE FROM visitors WHERE id = $1', [vid]);
        await c.query('DELETE FROM accounts WHERE username = $1', [ad]);
      });
    },
    async me(id) {
      await pool.query(`INSERT INTO visitors (id) VALUES ($1) ON CONFLICT DO NOTHING`, [id]);
      const { rows } = await pool.query(`SELECT candles FROM visitors WHERE id = $1`, [id]);
      return { candles: rows[0].candles };
    },
    async earn(id, n) {
      const { rows } = await pool.query(`INSERT INTO visitors (id, candles) VALUES ($1, 1 + $2)
        ON CONFLICT (id) DO UPDATE SET candles = visitors.candles + $2 RETURNING candles`, [id, n]);
      return { candles: rows[0].candles };
    },
    async spend(id) {
      await this.me(id);
      const { rows } = await pool.query(`UPDATE visitors SET candles = candles - 1 WHERE id = $1 AND candles > 0 RETURNING candles`, [id]);
      return rows[0] ? { candles: rows[0].candles } : null;
    },
    async revive(graveId, vid, step, planB, city, goal) {
      const g = await pool.query('SELECT id FROM graves WHERE id = $1', [graveId]);
      if (!g.rows[0]) return null;
      const dup = await pool.query(`SELECT 1 FROM revivals WHERE grave_id = $1 AND visitor = $2 AND status = 'active' LIMIT 1`, [graveId, vid]);
      if (dup.rows[0]) return 'dup';
      const { rows } = await pool.query(`INSERT INTO revivals (id, grave_id, visitor, step, plan_b, city, goal) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [crypto.randomUUID(), graveId, vid, step, planB, city, goal]);
      return revRow(rows[0]);
    },
    async getRevival(id) {
      const { rows } = await pool.query(`SELECT r.*, coalesce(g.title, r.title) AS title, coalesce(g.cat, r.cat) AS cat FROM revivals r LEFT JOIN graves g ON g.id = r.grave_id WHERE r.id = $1 AND r.status = 'active'`, [id]);
      return rows[0] ? revRow(rows[0]) : null;
    },
    async myRevivals(vid) {
      const { rows } = await pool.query(`SELECT r.*, coalesce(g.title, r.title) AS title, coalesce(g.cat, r.cat) AS cat FROM revivals r LEFT JOIN graves g ON g.id = r.grave_id WHERE r.visitor = $1 AND r.status = 'active' ORDER BY r.created_at DESC LIMIT 200`, [vid]);
      return rows.map(revRow);
    },
    async doneRevival(id, vid) {
      const { rows } = await pool.query(`UPDATE revivals SET done = true, done_at = now() WHERE id = $1 AND visitor = $2 RETURNING *`, [id, vid]);
      return rows[0] ? revRow(rows[0]) : null;
    },
    async toggleDay(id, vid, day, b, mark) {
      const cur = await pool.query(`SELECT * FROM revivals WHERE id = $1 AND visitor = $2 AND status = 'active'`, [id, vid]);
      const c = cur.rows[0]; if (!c) return null;
      if (day < trDate(c.created_at)) return 'early';
      if (mark && parseDays(c.days).includes(day)) return revRow(c);
      const t = flip(parseDays(c.days), parseDays(c.bdays), day, b), broke = !c.broken_at && isBroken(t.days, c.goal, c.created_at);
      const { rows } = await pool.query(`UPDATE revivals SET days = $3, bdays = $4, done = $5, done_at = CASE WHEN $5 THEN coalesce(done_at, now()) ELSE NULL END,
        broken_at = CASE WHEN $6 THEN now() ELSE broken_at END WHERE id = $1 AND visitor = $2 RETURNING *`, [id, vid, JSON.stringify(t.days), JSON.stringify(t.bdays), t.days.length > 0, broke]);
      return revRow(rows[0]);
    },
    async setRevival(id, vid, op, goal) {
      const sql = { goal: 'goal = $3', wake: 'woke_at = now()', abandon: `status = 'abandoned'` }[op];
      const { rows } = await pool.query(`UPDATE revivals SET ${sql} WHERE id = $1 AND visitor = $2 AND status = 'active' RETURNING *`, op === 'goal' ? [id, vid, goal] : [id, vid]);
      if (op !== 'goal' || !rows[0] || rows[0].broken_at || !isBroken(parseDays(rows[0].days), goal, rows[0].created_at)) return rows[0] ? revRow(rows[0]) : null;
      // Küçültülen hedefe işaretli günler zaten yetiyorsa taş o anda kırılır.
      return revRow((await pool.query('UPDATE revivals SET broken_at = now() WHERE id = $1 RETURNING *', [id])).rows[0]);
    },
    async allForAnalytics() {
      const g = await pool.query('SELECT * FROM graves WHERE hidden_at IS NULL');
      const r = await pool.query(`SELECT grave_id, done FROM revivals WHERE status = 'active'`);
      return { graves: g.rows.map(fromRow), revs: r.rows.map(x => ({ graveId: x.grave_id, done: x.done })) };
    },
    async stats() {
      const { rows } = await pool.query(`SELECT count(*)::int AS graves, (SELECT count(DISTINCT r.grave_id)::int FROM revivals r JOIN graves k ON k.id = r.grave_id WHERE r.status = 'active' AND k.hidden_at IS NULL) AS revived, coalesce(sum(candles),0)::int AS candles,
        coalesce(sum(flowers),0)::int AS flowers, coalesce(sum(metoo),0)::int AS metoo FROM graves WHERE hidden_at IS NULL`);
      const c = await pool.query(`SELECT cause, count(*)::int AS n FROM graves WHERE hidden_at IS NULL GROUP BY cause ORDER BY n DESC LIMIT 1`);
      const k = await pool.query(`SELECT cat, count(*)::int AS n FROM graves WHERE hidden_at IS NULL GROUP BY cat ORDER BY n DESC LIMIT 1`);
      const f = await pool.query(`SELECT count(*) FILTER (WHERE kind='failed')::int AS failed, count(*) FILTER (WHERE lesson <> '')::int AS lessons FROM graves WHERE hidden_at IS NULL`);
      return { ...rows[0], ...f.rows[0], topCause: c.rows[0] || null, topCat: k.rows[0] || null };
    },
  };
} else {
  const mem = []; const vis = new Map(); const revs = []; const reacted = new Set(); const rewarded = new Set();
  const aktif = () => revs.filter(r => r.status === 'active'), gorunen = () => mem.filter(g => !g.hidden);
  const hesaplar = new Map(), oturumlar = new Map();
  function tasi(eski, vid, yeniHesap) {
    let tekrar = 0;
    mem.forEach(g => { if (g.owner === eski) g.owner = vid; });
    revs.forEach(r => { if (r.visitor === eski) r.visitor = vid; });
    for (const k of [...reacted]) { const [g, v, t] = k.split(','); if (v === eski) { reacted.delete(k); reacted.add([g, vid, t].join()); } }
    for (const k of [...rewarded]) { const [v, g] = k.split(','); if (v === eski) { rewarded.delete(k); if (rewarded.has(vid + ',' + g)) tekrar++; rewarded.add(vid + ',' + g); } }
    if (!vis.has(eski)) return;
    vis.set(vid, vis.get(vid) + tasinanMum(vis.get(eski), tekrar, yeniHesap)); vis.set(eski, 0);
  }
  store = {
    async init() {},
    async list(sort, cat) {
      let r = mem.filter(g => !g.hidden && (!cat || g.cat === cat || (cat === 'Diğer' && !CATS.includes(g.cat))));
      r.sort(sort === 'mourned' ? (a, b) => (b.candles + b.flowers + b.metoo) - (a.candles + a.flowers + a.metoo) || b.createdAt.localeCompare(a.createdAt)
                                : (a, b) => b.createdAt.localeCompare(a.createdAt));
      return r.slice(0, 500).map(({ owner, ...g }) => ({ ...g, revived: aktif().filter(x => x.graveId === g.id).length, revived_done: aktif().filter(x => x.graveId === g.id && x.done).length, revived_broken: aktif().filter(x => x.graveId === g.id && (x.brokenAt || isBroken(x.days || [], x.goal, x.createdAt))).length }));
    },
    async add(g) {
      const x = { id: crypto.randomUUID(), title: g.title, cat: g.cat, cause: g.cause, epitaph: g.epitaph, born: g.born || null,
        died: g.died || null, by: g.by, kind: g.kind || 'abandoned', lesson: g.lesson || '', candles: g.candles || 0, flowers: g.flowers || 0, metoo: g.metoo || 0, owner: g.owner || null, createdAt: new Date().toISOString() };
      mem.push(x); const { owner, ...out } = x; return out;
    },
    async mine(vid) { return mem.filter(g => g.owner === vid).reverse().slice(0, 200).map(({ owner, ...g }) => g); },
    async oturum(ozet) { const o = oturumlar.get(ozet); return o && o.bitis > Date.now() ? { ...hesaplar.get(o.ad) } : null; },
    async hesapBul(ad) { return hesaplar.get(ad) || null; },
    async hesapAc(ad, ozet, misafir) { if (hesaplar.has(ad)) return null; const h = { ad, ozet, vid: hesap.yeniKimlik() }; hesaplar.set(ad, h); vis.set(h.vid, 1); if (misafir) tasi(misafir, h.vid, true); return h; },
    async misafirTasi(misafir, vid) { await this.me(vid); tasi(misafir, vid, false); },
    async oturumAc(ozet, ad) { oturumlar.set(ozet, { ad, bitis: Date.now() + hesap.OTURUM_GUN * 864e5 }); },
    async oturumKapat(ozet) { oturumlar.delete(ozet); },
    async sifreDegis(ad, ozet, kalan) { hesaplar.get(ad).ozet = ozet; for (const [k, o] of oturumlar) if (o.ad === ad && k !== kalan) oturumlar.delete(k); },
    async hesapSil(ad, vid) {
      mem.forEach(g => { if (g.owner === vid) g.owner = null; });
      for (let j = revs.length - 1; j >= 0; j--) if (revs[j].visitor === vid) revs.splice(j, 1);
      for (const k of [...reacted]) if (k.split(',')[1] === vid) reacted.delete(k);
      for (const k of [...rewarded]) if (k.split(',')[0] === vid) rewarded.delete(k);
      for (const [k, o] of oturumlar) if (o.ad === ad) oturumlar.delete(k);
      vis.delete(vid); hesaplar.delete(ad);
    },
    async me(id) { if (!vis.has(id)) vis.set(id, 1); return { candles: vis.get(id) }; },
    async earn(id, n) { await this.me(id); vis.set(id, vis.get(id) + n); return { candles: vis.get(id) }; },
    async spend(id) { await this.me(id); if (vis.get(id) < 1) return null; vis.set(id, vis.get(id) - 1); return { candles: vis.get(id) }; },
    async revive(graveId, vid, step, planB, city, goal) { if (!mem.find(x => x.id === graveId)) return null; if (revs.some(y => y.graveId === graveId && y.visitor === vid && y.status === 'active')) return 'dup'; const x = { id: crypto.randomUUID(), graveId, visitor: vid, step, planB, city, goal, status: 'active', done: false, createdAt: new Date().toISOString() }; revs.push(x); return revOut(x); },
    async getRevival(id) { const x = revs.find(y => y.id === id && y.status === 'active'); if (!x) return null; const g = mem.find(y => y.id === x.graveId) || x; return { ...revOut(x), title: g.title, cat: g.cat }; },
    async myRevivals(vid) { return revs.filter(x => x.visitor === vid && x.status === 'active').reverse().map(x => { const g = mem.find(y => y.id === x.graveId) || x; return { ...revOut(x), title: g.title, cat: g.cat }; }); },
    async doneRevival(id, vid) { const x = revs.find(y => y.id === id && y.visitor === vid); if (!x) return null; x.done = true; return revOut(x); },
    async toggleDay(id, vid, day, b, mark) { const x = revs.find(y => y.id === id && y.visitor === vid && y.status === 'active'); if (!x) return null; if (day < trDate(x.createdAt)) return 'early'; if (mark && (x.days || []).includes(day)) return revOut(x); Object.assign(x, flip(x.days || [], x.bdays || [], day, b)); x.done = x.days.length > 0; if (!x.brokenAt && isBroken(x.days, x.goal, x.createdAt)) x.brokenAt = new Date().toISOString(); return revOut(x); },
    async setRevival(id, vid, op, goal) { const x = revs.find(y => y.id === id && y.visitor === vid && y.status === 'active'); if (!x) return null; if (op === 'goal') { x.goal = goal; if (!x.brokenAt && isBroken(x.days || [], goal, x.createdAt)) x.brokenAt = new Date().toISOString(); } if (op === 'wake') x.wokeAt = new Date().toISOString(); if (op === 'abandon') x.status = 'abandoned'; return revOut(x); },
    async allForAnalytics() { return { graves: gorunen(), revs: aktif().map(x => ({ graveId: x.graveId, done: x.done })) }; },
    async sahibiMi(id, vid) { return mem.some(g => g.id === id && g.owner === vid); },
    async removeOwn(id, vid) { const i = mem.findIndex(g => g.id === id && g.owner === vid); if (i < 0) return false; const [g] = mem.splice(i, 1); for (let j = revs.length - 1; j >= 0; j--) if (revs[j].graveId === id) { if (revs[j].visitor === vid) revs.splice(j, 1); else Object.assign(revs[j], { title: g.title, cat: g.cat }); } return true; },
    async editOwn(id, vid, f) { const g = mem.find(x => x.id === id && x.owner === vid); if (!g) return null; Object.assign(g, f); const { owner, ...out } = g; return out; },
    async report(id, vid, reason, ipHash) { const g = mem.find(x => x.id === id); if (!g) return null; g.reports = g.reports || new Map(); if (!g.reports.has(vid)) g.reports.set(vid, ipHash); const n = new Set(g.reports.values()).size; if (n >= REPORT_HIDE) g.hidden = true; return { n, hidden: !!g.hidden }; },
    async reactOnce(id, vid, kind) { if (!mem.some(x => x.id === id)) return null; const k = [id, vid, kind].join(); if (reacted.has(k)) return 'dup'; reacted.add(k); return this.react(id, REACTIONS[kind]); },
    async reward(vid, graveId, n) { const k = vid + ',' + graveId; if (rewarded.has(k)) return { ...await this.me(vid), odul: 0 }; rewarded.add(k); return { ...await this.earn(vid, n), odul: n }; },
    async react(id, col) { const g = mem.find(x => x.id === id); if (!g) return null; g[col]++; const { owner, ...out } = g; return out; },
    async stats() {
      const mem = gorunen(), sum = k => mem.reduce((s, g) => s + g[k], 0);
      const top = k => { const m = Object.create(null); mem.forEach(g => m[g[k]] = (m[g[k]] || 0) + 1); const e = Object.entries(m).sort((a, b) => b[1] - a[1])[0]; return e ? { [k]: e[0], n: e[1] } : null; };
      return { revived: new Set(aktif().map(r => r.graveId).filter(id => mem.some(g => g.id === id))).size, graves: mem.length, failed: mem.filter(g => g.kind === 'failed').length, lessons: mem.filter(g => g.lesson).length, candles: sum('candles'), flowers: sum('flowers'), metoo: sum('metoo'), topCause: top('cause'), topCat: top('cat') };
    },
  };
}

const revOut = x => ({ id: x.id, graveId: x.graveId, step: x.step, planB: x.planB || '', city: x.city || '', goal: x.goal || 7, status: x.status || 'active', wokeAt: x.wokeAt || null, brokenAt: x.brokenAt || null, done: x.done, days: x.days || [], bdays: x.bdays || [], createdAt: x.createdAt });
const parseDays = v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
const revRow = r => ({ id: r.id, graveId: r.grave_id, step: r.step, planB: r.plan_b || '', city: r.city || '', goal: r.goal || 7, status: r.status || 'active', wokeAt: iso(r.woke_at), brokenAt: iso(r.broken_at), done: r.done, days: parseDays(r.days), bdays: parseDays(r.bdays), title: r.title, cat: r.cat, createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at });
const iso = v => (v instanceof Date ? v.toISOString() : v || null);
const trDate = d => new Date(d || Date.now()).toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
function isBroken(days, goal, createdAt) {
  goal = goal || 7; const start = trDate(createdAt), set = new Set(days.filter(d => d >= start)), today = new Date(trDate() + 'T12:00:00Z');
  const m = new Date(start + 'T12:00:00Z'); m.setUTCDate(m.getUTCDate() - (m.getUTCDay() + 6) % 7);
  let counted = 0;
  for (; m <= today; m.setUTCDate(m.getUTCDate() + 7)) {
    let avail = 0, n = 0;
    for (let i = 0; i < 7; i++) { const d = new Date(m); d.setUTCDate(d.getUTCDate() + i); const k = d.toISOString().slice(0, 10); if (k >= start) avail++; if (set.has(k)) n++; }
    counted += Math.min(n, Math.max(1, Math.min(goal, avail)));
  }
  return counted >= goal * 3;
}
function flip(days, bdays, day, b) {
  if (days.includes(day) && (!b || bdays.includes(day))) return { days: days.filter(d => d !== day), bdays: bdays.filter(d => d !== day) };
  return { days: [...new Set([...days, day])].sort(), bdays: b ? [...new Set([...bdays, day])].sort() : bdays.filter(d => d !== day) };
}

const cache = new Map();
async function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ms) return hit.v;
  const v = await fn();
  cache.set(key, { t: Date.now(), v });
  return v;
}
async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
const trDay = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
function sky(code) {
  if (code === 0) return 'açık';
  if (code <= 3) return 'parçalı bulutlu';
  if (code <= 48) return 'sisli';
  if (code <= 57) return 'çiseliyor';
  if (code <= 67) return 'yağmurlu';
  if (code <= 77) return 'karlı';
  if (code <= 82) return 'sağanak yağışlı';
  if (code <= 86) return 'kar sağanaklı';
  return 'fırtınalı';
}
async function weather(city) {
  const [lat, lon] = CITIES[city];
  return cached('w:' + city, 30 * 60000, async () => {
    const j = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m&timezone=Europe%2FIstanbul`);
    const c = j.current, temp = Math.round(c.temperature_2m), code = c.weather_code, wind = Math.round(c.wind_speed_10m);
    const reason = code >= 51 ? sky(code) : wind >= 40 ? 'rüzgârlı' : temp <= 2 ? 'çok soğuk' : temp >= 34 ? 'çok sıcak' : '';
    return { temp, code, wind, text: sky(code), bad: !!reason, reason };
  });
}
async function nextHoliday() {
  const y = Number(trDay().slice(0, 4));
  const list = await cached('h:' + y, 12 * 3600000, async () => (await Promise.all([y, y + 1].map(v => getJson(`https://date.nager.at/api/v3/PublicHolidays/${v}/TR`)))).flat());
  const today = trDay(), h = list.find(x => x.date >= today);
  if (!h) return null;
  return { name: h.localName.replace(/\s*\(.*?\)\s*/g, '').trim(), date: h.date, days: Math.round((new Date(h.date) - new Date(today)) / 864e5), tentative: /tentative/i.test(h.localName) };
}

// ---------- Analiz ----------
function analytics({ graves, revs }, period=0) {
  const now=Date.parse(trDate()+'T12:00:00Z');
  const dateAgo=n=>new Date(now-n*86400000).toISOString().slice(0,10);
  const week=Array.from({length:7},(_,i)=>({date:dateAgo(6-i),n:0}));
  const days=new Map(week.map(x=>[x.date,x]));
  const cutoff=period?dateAgo(period-1):'';
  graves=graves.filter(g=>{
    const d=trDate(g.createdAt);
    if(days.has(d)) days.get(d).n++;
    return d>=cutoff;
  });
  const ids=new Set(graves.map(g=>g.id));
  revs=revs.filter(r=>ids.has(r.graveId));
  const count = k => { const m = Object.create(null); graves.forEach(g => m[g[k]] = (m[g[k]] || 0) + 1); return Object.entries(m).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n); };
  const life = Object.create(null); const shortest = [];
  graves.forEach(g => {
    if (!g.born || !g.died) return;
    const d = Math.max(0, Math.round((new Date(g.died) - new Date(g.born)) / 864e5));
    (life[g.cat] = life[g.cat] || []).push(d); shortest.push({ title: g.title, days: d });
  });
  const avgLife = Object.entries(life).map(([name, a]) => ({ name, days: Math.round(a.reduce((s, x) => s + x, 0) / a.length), n: a.length })).sort((a, b) => a.days - b.days);
  const done = revs.filter(x => x.done).length;
  return { week, total: graves.length, causes: count('cause'), cats: count('cat'),
    kinds: { abandoned: graves.filter(g => g.kind !== 'failed').length, failed: graves.filter(g => g.kind === 'failed').length },
    withLesson: graves.filter(g => g.lesson).length, avgLife, shortest: shortest.sort((a, b) => a.days - b.days).slice(0, 3),
    revive: { total: revs.length, done, rate: revs.length ? Math.round(done / revs.length * 100) : 0 } };
}

// ---------- İçerik filtresi ----------
const BAD = ['amk', 'aq', 'sik', 'sikt', 'orospu', 'piç', 'pic', 'yarrak', 'göt', 'got', 'ananı', 'anani', 'siktir', 'amına', 'amina', 'pezevenk', 'kahpe', 'oç', 'fuck', 'shit'];
function badText(t) {
  const low = String(t || '').toLocaleLowerCase('tr');
  if (/(https?:\/\/|www\.|\.(com|net|org|xyz|ru)\b)/i.test(low)) return 'Bağlantı paylaşamazsın.';
  if (/(.)\1{7,}/.test(low)) return 'Aynı harfi bu kadar tekrar etme.';
  const words = low.split(/[^a-zçğıöşü0-9]+/);
  if (words.some(w => BAD.includes(w) || /^(amk|sik|orospu|yarra|siktir|amına|pezeven)/.test(w))) return 'Mezarlıkta kaba söz yok. Lütfen nazik ol.';
  return null;
}

function fromRow(r) {
  const d = v => (v instanceof Date ? v.toLocaleDateString('en-CA') : v);
  return { id: r.id, title: r.title, cat: r.cat, cause: r.cause, epitaph: r.epitaph, born: d(r.born), died: d(r.died),
    by: r.buried_by, revived: r.revived || 0, revived_done: r.revived_done || 0, kind: r.kind || 'abandoned', lesson: r.lesson || '', candles: r.candles, flowers: r.flowers, metoo: r.metoo,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at };
}

// ---------- Yardımcılar ----------
const hits = new Map(); // basit istek sınırı: IP başına dakikada 30 yazma
function limited(ip) {
  const now = Date.now(); const h = (hits.get(ip) || []).filter(t => now - t < 60000);
  h.push(now); hits.set(ip, h); return h.length > 30;
}
// Render'ın önündeki Cloudflare, CF-Connecting-IP'yi kendisi yazar. X-Forwarded-For'un başını ise istemci uydurabilir.
function clientIp(req) {
  const h = req.headers;
  const ip = process.env.RENDER ? h['cf-connecting-ip'] || (h['x-forwarded-for'] || '').split(',')[0] : '';
  return (ip || req.socket.remoteAddress || '').trim();
}
// IP saklanmaz: aynı bağlantıyı tanımaya yarayan tuzlu özet üretilir. IPv6'da ev ağı (/64) tek sayılır.
function ipHash(ip) {
  const v4 = ip.match(/(\d+\.){3}\d+$/);
  let net = v4 ? v4[0] : ip;
  if (!v4 && ip.includes(':')) {
    const [a, b] = ip.split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
    if (b !== undefined) while (head.length + tail.length < 8) head.push('0');
    net = [...head, ...tail].slice(0, 4).map(x => parseInt(x, 16).toString(16)).join(':');
  }
  return crypto.createHmac('sha256', salt).update(net).digest('hex');
}
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((ok, fail) => {
    let s = '', bytes = 0;
    req.setEncoding('utf8');
    req.on('data', c => {
      bytes += Buffer.byteLength(c);
      if (bytes <= 10000) s += c;
    });
    req.on('error', fail);
    req.on('end', () => {
      if (bytes > 10000) return fail(Object.assign(new Error('İstek çok büyük.'), { status:413 }));
      try {
        const v = JSON.parse(s || '{}');
        if (v && typeof v === 'object' && !Array.isArray(v)) return ok(v);
      } catch {}
      fail(Object.assign(new Error('Geçersiz JSON verisi.'), { status:400 }));
    });
  });
}
const clean = (v, max) => String(v || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
// "para" ile "Para" Analiz'de ayrı satır olmasın: ilk harf büyür, listede olan ad listedeki gibi yazılır.
const kendiMetni = (v, max, liste) => { const s = clean(v, max), k = s.toLocaleLowerCase('tr'); return liste.find(x => x.toLocaleLowerCase('tr') === k) || s.charAt(0).toLocaleUpperCase('tr') + s.slice(1); };
const isDate = v => v==null || (typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v && v>='0001-01-01');

// ---------- Takvim hatırlatması (üyeliksiz: Google Takvim bağlantısı ve .ics dosyası) ----------
// Üç haftalık hatırlatmaların gün sayısı haftalık hedefle aynı olmalı.
const REMIND_DAYS = { 7: [0, 1, 2, 3, 4, 5, 6], 5: [1, 2, 3, 4, 5], 3: [1, 3, 5], 1: [3] };
const RRULE_DAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const TR_OFFSET = 3 * 3600000; // Türkiye 2016'dan beri yıl boyu UTC+3
const pad2 = n => String(n).padStart(2, '0');
const stamp = d => d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate()) + 'T' + pad2(d.getUTCHours()) + pad2(d.getUTCMinutes()) + '00';
function reminderPlan(p, time, now = Date.now()) {
  const [hh, mm] = time.split(':').map(Number), days = REMIND_DAYS[p.goal] || REMIND_DAYS[7];
  // "Yerel" tarih: UTC alanları İstanbul saatini gösteren bir Date
  const local = new Date(now + TR_OFFSET);
  let first = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hh, mm));
  while (first.getTime() <= local.getTime() || !days.includes(first.getUTCDay())) first = new Date(first.getTime() + 864e5);
  const lastDay = new Date(first.getTime() + 20 * 864e5); // ilk hatırlatmadan itibaren 3 hafta
  const until = new Date(Date.UTC(lastDay.getUTCFullYear(), lastDay.getUTCMonth(), lastDay.getUTCDate(), 23, 59) - TR_OFFSET);
  const end = new Date(first.getTime() + 15 * 60000);
  const rrule = p.goal === 7 ? `FREQ=DAILY;UNTIL=${stamp(until)}Z` : `FREQ=WEEKLY;BYDAY=${days.map(d => RRULE_DAY[d]).join(',')};UNTIL=${stamp(until)}Z`;
  return { start: stamp(first), end: stamp(end), rrule };
}
function reminderText(p, site) {
  return { title: 'Dirilt: ' + (p.title || 'ilk adım'), details: `Bugünkü küçük adımın: ${p.step}\nYaptıysan günü işaretle: ${site}#planlar\nLaterland` };
}
function googleLink(p, time, site) {
  const r = reminderPlan(p, time), t = reminderText(p, site);
  const q = new URLSearchParams({ action: 'TEMPLATE', text: t.title, dates: r.start + '/' + r.end, ctz: 'Europe/Istanbul', details: t.details, recur: 'RRULE:' + r.rrule });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}
const icsEsc = v => String(v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function icsFold(line) { // RFC 5545: satırlar 75 baytı geçmez, devamı boşlukla başlar
  const out = []; let cur = '', bytes = 0;
  for (const ch of line) { const b = Buffer.byteLength(ch); if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; } cur += ch; bytes += b; }
  out.push(cur); return out.join('\r\n ');
}
function reminderIcs(p, time, site) {
  const r = reminderPlan(p, time), t = reminderText(p, site);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Laterland//Dirilt//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Istanbul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:+03', 'END:STANDARD', 'END:VTIMEZONE',
    'BEGIN:VEVENT', `UID:${p.id}-${time.replace(':', '')}@erteleme-mezarligi`, `DTSTAMP:${stamp(new Date())}Z`,
    `DTSTART;TZID=Europe/Istanbul:${r.start}`, `DTEND;TZID=Europe/Istanbul:${r.end}`, `RRULE:${r.rrule}`,
    `SUMMARY:${icsEsc(t.title)}`, `DESCRIPTION:${icsEsc(t.details)}`, `URL:${site}#planlar`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(t.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

// ---------- Sunucu ----------
const INDEX = path.join(__dirname, 'public', 'index.html');
const assets = path.join(__dirname,'public','assets');
const types={'.webp':'image/webp','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); }
  catch { return send(res,400,{error:'Geçersiz adres.'}); }
  const ip = clientIp(req);
  try {
    if (req.method === 'GET' && /^\/assets\/[a-zA-Z0-9-]+\.(webp|css|woff2|txt)$/.test(url.pathname)) {
      const file = path.join(assets,path.basename(url.pathname));
      if (!fs.existsSync(file)) return send(res,404,'Dosya bulunamadı.','text/plain');
      res.writeHead(200,{'Content-Type':types[path.extname(file)],'Cache-Control':'public, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff'});
      return fs.createReadStream(file).pipe(res);
    }
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html'))
      return send(res, 200, fs.readFileSync(INDEX), 'text/html; charset=utf-8');
    if (req.method === 'GET' && (url.pathname === '/gizlilik' || url.pathname === '/gizlilik.html'))
      return send(res, 200, fs.readFileSync(path.join(__dirname, 'public', 'gizlilik.html')), 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/og.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
      return res.end(fs.readFileSync(path.join(__dirname, 'public', 'og.png')));
    }
    // Giriş yapan, hesabının kimliğiyle; yapmayan, tarayıcısının rastgele kimliğiyle tanınır. Hesap kimliği başlıkla taklit edilemez.
    const baslik = req.headers['x-visitor'] || '';
    const misafir = /^[a-zA-Z0-9-]{8,64}$/.test(baslik) && !baslik.startsWith(hesap.ONEK) ? baslik : null;
    const anahtar = url.pathname.startsWith('/api/') ? hesap.cerezOku(req.headers) : null;
    const uye = anahtar ? await store.oturum(hesap.anahtarOzeti(anahtar)) : null;
    const vid = uye ? uye.vid : misafir;
    if (req.method === 'GET' && (url.pathname === '/disiplin' || url.pathname === '/disiplin.html')) { res.writeHead(302, { Location: '/#disiplin' }); return res.end(); }
    if (req.method === 'GET' && (url.pathname === '/mezarlik' || url.pathname === '/bahce.html')) { res.writeHead(302, { Location: '/#buyuk' }); return res.end(); }
    if (req.method === 'GET' && url.pathname === '/api/me') {
      if (!vid) return send(res, 400, { error: 'Ziyaretçi kimliği eksik.' });
      return send(res, 200, { ...await store.me(vid), hesap: uye ? uye.ad : null });
    }
    const hs = url.pathname.match(/^\/api\/hesap\/(ac|gir|cik|sifre|sil)$/);
    if (req.method === 'POST' && hs) {
      if (limited(ip)) return send(res, 429, { error: 'Biraz yavaş, bir dakika dinlen.' });
      const b = await readBody(req), guvenli = !!process.env.RENDER;
      const girisYap = async ad => {
        const yeni = hesap.yeniAnahtar();
        if (anahtar) await store.oturumKapat(hesap.anahtarOzeti(anahtar));
        await store.oturumAc(hesap.anahtarOzeti(yeni), ad);
        res.setHeader('Set-Cookie', hesap.cerez(yeni, guvenli));
      };
      const cok = () => send(res, 429, { error: 'Çok fazla yanlış deneme oldu. 15 dakika sonra yeniden dene.' });
      if (hs[1] === 'cik') {
        if (anahtar) await store.oturumKapat(hesap.anahtarOzeti(anahtar));
        res.setHeader('Set-Cookie', hesap.cerez(null, guvenli));
        return send(res, 200, { ok: true });
      }
      if (hs[1] === 'ac') {
        const ad = hesap.adDuzelt(b.ad), hata = hesap.kuralHatasi(ad, b.sifre) || badText(ad);
        if (hata) return send(res, 400, { error: hata });
        const h = await store.hesapAc(ad, await hesap.ozetle(b.sifre), b.aktar === true ? misafir : null);
        if (!h) return send(res, 409, { error: 'Bu kullanıcı adı alınmış.' });
        await girisYap(ad);
        return send(res, 201, { ...await store.me(h.vid), hesap: ad });
      }
      if (typeof b.sifre !== 'string' || b.sifre.length > 100) return send(res, 400, { error: 'Şifreni yaz.' });
      if (hs[1] === 'gir') {
        const ad = hesap.adDuzelt(b.ad).slice(0, 20), iade = hesap.denemeHakki(ad, ip);
        if (!iade) return cok();
        const h = await store.hesapBul(ad);
        if (!await hesap.dogrula(b.sifre, h && h.ozet)) return send(res, 401, { error: 'Kullanıcı adı ya da şifre yanlış.' });
        iade();
        if (b.aktar === true && misafir) await store.misafirTasi(misafir, h.vid);
        await girisYap(ad);
        return send(res, 200, { ...await store.me(h.vid), hesap: ad });
      }
      // Şifre değiştirme ve hesap silme: oturum açık olsa da şifre yeniden sorulur.
      if (!uye) return send(res, 401, { error: 'Önce giriş yap.' });
      const hata = hs[1] === 'sifre' && hesap.sifreHatasi(b.yeni, uye.ad); if (hata) return send(res, 400, { error: hata });
      const iade = hesap.denemeHakki(uye.ad, ip); if (!iade) return cok();
      if (!await hesap.dogrula(b.sifre, uye.ozet)) return send(res, 401, { error: 'Şifren yanlış.' });
      iade();
      if (hs[1] === 'sifre') await store.sifreDegis(uye.ad, await hesap.ozetle(b.yeni), hesap.anahtarOzeti(anahtar));
      else { await store.hesapSil(uye.ad, uye.vid); res.setHeader('Set-Cookie', hesap.cerez(null, guvenli)); }
      return send(res, 200, { ok: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/meta') return send(res, 200, { cats: CATS, causes: CAUSES, cities: Object.keys(CITIES) });
    if (req.method === 'GET' && url.pathname === '/api/conditions') {
      const city = CITIES[url.searchParams.get('city')] ? url.searchParams.get('city') : null;
      const [w, h] = await Promise.allSettled([city ? weather(city) : Promise.resolve(null), nextHoliday()]);
      return send(res, 200, { city, weather: w.value || null, holiday: h.value || null });
    }
    if (req.method === 'GET' && url.pathname === '/api/graves') {
      const cat = CATS.includes(url.searchParams.get('cat')) ? url.searchParams.get('cat') : null;
      return send(res, 200, await store.list(url.searchParams.get('sort'), cat));
    }
    if (req.method === 'GET' && url.pathname === '/api/stats') return send(res, 200, await store.stats());
    if (req.method === 'POST' && url.pathname === '/api/graves') {
      if (limited(ip)) return send(res, 429, { error: 'Biraz yavaş. Mezarlık kazıcısı yoruldu.' });
      const b = await readBody(req);
      const catOther = kendiMetni(b.catOther, 24, CATS), causeOther = kendiMetni(b.causeOther, 40, CAUSES);
      const g = { title: clean(b.title, 60), cat: b.cat === 'Diğer' && catOther.length >= 2 ? catOther : b.cat, cause: b.cause === 'Diğer' && causeOther.length >= 2 ? causeOther : b.cause, epitaph: clean(b.epitaph, 120), born: b.born || null, died: b.died || null, by: clean(b.by, 30), kind: KINDS.includes(b.kind) ? b.kind : 'abandoned', lesson: clean(b.lesson, 120), owner: vid };
      if (g.title.length < 2) return send(res, 400, { error: 'Neyi gömdüğünü yaz.' });
      if (g.epitaph.length < 2) g.epitaph = DEFAULT_EPITAPH;
      if (!CATS.includes(b.cat) || !CAUSES.includes(b.cause)) return send(res, 400, { error: 'Kategori ya da ölüm sebebi geçersiz.' });
      if (!isDate(g.born) || !isDate(g.died)) return send(res, 400, { error: 'Tarih biçimi geçersiz.' });
      const bad = badText(g.title) || badText(g.cat) || badText(g.cause) || badText(g.epitaph) || badText(g.lesson) || badText(g.by);
      if (bad) return send(res, 400, { error: bad });
      if (g.born > trDate() || g.died > trDate()) return send(res,400,{error:'Gelecekteki bir tarihi seçemezsin.'});
      if (g.born && g.died && g.born > g.died) return send(res, 400, { error: 'Ölüm tarihi doğumdan önce olamaz. Bu kadar da erteleme olmaz.' });
      const grave = await store.add(g);
      const me = vid ? await store.me(vid) : null;
      return send(res, 201, { ...grave, me });
    }
    if (req.method === 'GET' && url.pathname === '/api/mine') {
      if (!vid) return send(res, 400, { error: 'Ziyaretçi kimliği eksik.' });
      return send(res, 200, { graves: await store.mine(vid), revivals: await store.myRevivals(vid) });
    }
    if (req.method === 'GET' && url.pathname === '/api/analytics') {
      const period=Number(url.searchParams.get('days')||0);
      if (![0,7,30].includes(period)) return send(res,400,{error:'Geçersiz dönem.'});
      return send(res, 200, analytics(await store.allForAnalytics(), period));
    }
    if (req.method === 'GET' && url.pathname === '/api/revivals') {
      if (!vid) return send(res, 400, { error: 'Ziyaretçi kimliği eksik.' });
      return send(res, 200, await store.myRevivals(vid));
    }
    const rv = url.pathname.match(/^\/api\/graves\/([\w-]{1,64})\/revive$/);
    if (req.method === 'POST' && rv) {
      if (!vid) return send(res, 400, { error: 'Ziyaretçi kimliği eksik.' });
      if (limited(ip)) return send(res, 429, { error: 'Biraz yavaş, bir dakika dinlen.' });
      const b = await readBody(req); const step = clean(b.step, 140), planB = clean(b.planB, 140), city = CITIES[b.city] ? b.city : '', goal = [1, 3, 5, 7].includes(b.goal) ? b.goal : 0;
      if (step.length < 3) return send(res, 400, { error: 'İlk adımı yaz.' });
      if (!goal) return send(res, 400, { error: 'Haftalık hedefini seç.' });
      const bad = badText(step) || badText(planB); if (bad) return send(res, 400, { error: bad });
      const x = await store.revive(rv[1], vid, step, planB, city, goal);
      if (x === 'dup') return send(res, 409, { error: 'Bu işi zaten dirilttin. Diriltme planlarında devam edebilirsin.' });
      if (!x) return send(res, 404, { error: 'Mezar bulunamadı.' });
      return send(res, 201, { ...x, me: await store.me(vid) });
    }
    const rday = url.pathname.match(/^\/api\/revivals\/([\w-]{1,64})\/day$/);
    if (req.method === 'POST' && rday) {
      if (!vid) return send(res, 400, { error: 'Ziyaretçi kimliği eksik.' });
      const b = await readBody(req);
      if (!b.day || !isDate(b.day)) return send(res, 400, { error: 'Gün geçersiz.' });
      const today = trDate(), back = Math.round((Date.parse(today) - Date.parse(b.day)) / 864e5);
      if (back < 0) return send(res, 400, { error: 'Gelecek günleri işaretleyemezsin.' });
      if (back > 6) return send(res, 400, { error: 'Sadece son 7 günü işaretleyebilirsin.' });
      const x = await store.toggleDay(rday[1], vid, b.day, b.b === true, b.mark === true);
      if (x === 'early') return send(res, 400, { error: 'Diriltmeden önceki günleri işaretleyemezsin.' });
      if (!x) return send(res, 404, { error: 'Plan bulunamadı.' });
      if (x.brokenAt) x.me = await store.reward(vid, x.graveId, BREAK_REWARD); // taş kırılınca, taş başına bir kez
      return send(res, 200, x);
    }
    const rop = url.pathname.match(/^\/api\/revivals\/([\w-]{1,64})\/(goal|wake|abandon)$/);
    if (req.method === 'POST' && rop) {
      if (!vid) return send(res, 400, { error: 'Ziyaretçi kimliği eksik.' });
      const b = await readBody(req), goal = [1, 3, 5, 7].includes(b.goal) ? b.goal : 0;
      if (rop[2] === 'goal' && !goal) return send(res, 400, { error: 'Haftalık hedefini seç.' });
      const x = await store.setRevival(rop[1], vid, rop[2], goal);
      if (!x) return send(res, 404, { error: 'Plan bulunamadı.' });
      if (rop[2] === 'goal' && x.brokenAt) x.me = await store.reward(vid, x.graveId, BREAK_REWARD);
      return send(res, 200, x);
    }
    // Takvim hatırlatması: plan kimliği (tahmin edilemeyen UUID) yalnızca sahibinde olduğundan bağlantı başlık gerektirmez.
    const rcal = url.pathname.match(/^\/api\/revivals\/([\w-]{1,64})\/(google|takvim\.ics)$/);
    if (req.method === 'GET' && rcal) {
      const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(url.searchParams.get('saat') || '') ? url.searchParams.get('saat') : '20:00';
      const p = await store.getRevival(rcal[1]);
      if (!p) return send(res, 404, { error: 'Plan bulunamadı.' });
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'laterland.onrender.com').split(',')[0].trim();
      const proto = String(req.headers['x-forwarded-proto'] || (/^(localhost|127\.)/.test(host) ? 'http' : 'https')).split(',')[0].trim();
      const site = (/^[\w.-]+(:\d+)?$/.test(host) ? proto + '://' + host : 'https://laterland.onrender.com') + '/';
      if (rcal[2] === 'google') { res.writeHead(302, { Location: googleLink(p, time, site), 'Cache-Control': 'no-store' }); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="dirilt-hatirlatma.ics"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(reminderIcs(p, time, site));
    }
    const rd = url.pathname.match(/^\/api\/revivals\/([\w-]{1,64})\/done$/);
    if (req.method === 'POST' && rd) {
      if (!vid) return send(res, 400, { error: 'Ziyaretçi kimliği eksik.' });
      const x = await store.doneRevival(rd[1], vid);
      return x ? send(res, 200, x) : send(res, 404, { error: 'Plan bulunamadı.' });
    }
    const own = url.pathname.match(/^\/api\/graves\/([\w-]{1,64})\/(sil|duzenle|bildir)$/);
    if (req.method === 'POST' && own) {
      if (!vid) return send(res, 400, { error: 'Ziyaretçi kimliği eksik.' });
      if (limited(ip)) return send(res, 429, { error: 'Biraz yavaş, bir dakika dinlen.' });
      if (own[2] === 'sil') return (await store.removeOwn(own[1], vid)) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Bu taşı yalnızca gömen kişi silebilir.' });
      const b = await readBody(req);
      if (own[2] === 'bildir') {
        const reason = clean(b.reason, 60); const x = await store.report(own[1], vid, reason, ipHash(ip));
        return x ? send(res, 200, x) : send(res, 404, { error: 'Mezar bulunamadı.' });
      }
      const f = { title: clean(b.title, 60), epitaph: clean(b.epitaph, 120) || DEFAULT_EPITAPH, lesson: clean(b.lesson, 120) };
      if (f.title.length < 2) return send(res, 400, { error: 'Neyi gömdüğünü yaz.' });
      const bad = badText(f.title) || badText(f.epitaph) || badText(f.lesson); if (bad) return send(res, 400, { error: bad });
      const g = await store.editOwn(own[1], vid, f);
      return g ? send(res, 200, g) : send(res, 404, { error: 'Bu taşı yalnızca gömen kişi düzenleyebilir.' });
    }
    const m = url.pathname.match(/^\/api\/graves\/([\w-]{1,64})\/(candle|flower|metoo)$/);
    if (req.method === 'POST' && m) {
      if (limited(ip)) return send(res, 429, { error: 'Bu kadar yas fazla. Bir dakika dinlen.' });
      if (!vid) return send(res, 400, { error: 'Ziyaretçi kimliği eksik.' });
      if (m[2] === 'metoo' && await store.sahibiMi(m[1], vid)) return send(res, 403, { error: 'Bu senin taşın. "Ben de" başkaları için.' });
      let me = null;
      if (m[2] === 'candle') {
        me = await store.spend(vid);
        if (!me) return send(res, 402, { error: 'Mum hakkın kalmadı. Dirilttiğin bir işin taşını kırınca 3 mum kazanırsın.', candles: 0 });
      }
      const g = m[2] === 'candle' ? await store.react(m[1], 'candles') : await store.reactOnce(m[1], vid, m[2]);
      if (g === 'dup') return send(res, 409, { error: m[2] === 'flower' ? 'Çiçeğin zaten orada.' : 'Zaten "ben de" dedin.' });
      if (!g && me) await store.earn(vid, 1); // mezar yoksa mumu iade et
      return g ? send(res, 200, { ...g, me }) : send(res, 404, { error: 'Mezar bulunamadı.' });
    }
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Burada kimse yatmıyor.' });
    send(res, 404, fs.readFileSync(path.join(__dirname, 'public', '404.html')), 'text/html; charset=utf-8');
  } catch (e) {
    if (e.status === 400 || e.status === 413) return send(res,e.status,{error:e.message});
    console.error(e);
    send(res, 500, { error: 'Mezarlıkta bir aksilik oldu.' });
  }
});

store.init().then(() => server.listen(PORT, process.env.HOST || '0.0.0.0', () => console.log('Laterland açık: http://localhost:' + PORT)))
  .catch(e => { console.error('Veritabanı başlatılamadı', e); process.exit(1); });
module.exports = server;
