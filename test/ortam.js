// Testler bellekte çalışır. TEST_DATABASE_URL verilirse aynı testler PostgreSQL'de, kendi geçici şemalarında çalışır.
const temel = process.env.TEST_DATABASE_URL;
async function sema(ad) {
  const { Pool } = require('pg');
  const p = new Pool({ connectionString: temel });
  await p.query(`DROP SCHEMA IF EXISTS ${ad} CASCADE`);
  await p.query(`CREATE SCHEMA ${ad}`);
  await p.end();
  const u = new URL(temel); u.searchParams.set('options', '-c search_path=' + ad);
  return u.toString();
}
async function sunucu(ad) {
  delete process.env.DATABASE_URL;
  if (temel) process.env.DATABASE_URL = await sema(ad);
  Object.assign(process.env, { HOST: '127.0.0.1', PORT: '0', RENDER: 'true' });
  const server = require('../server');
  if (!server.listening) await require('node:events').once(server, 'listening');
  return { server, url: 'http://127.0.0.1:' + server.address().port };
}
module.exports = { sema, sunucu, postgres: !!temel };
