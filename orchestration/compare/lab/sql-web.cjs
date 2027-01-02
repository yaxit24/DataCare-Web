// Read-only query against the web Postgres (compare DB). Usage: node sql-web.cjs "SELECT ..."  (prints JSON rows)
// Connects as the owner role, which bypasses RLS: always filter by tenant_id='default' and CO_CODE.
const fs = require('fs'), path = require('path');
const { Client } = require('/c/Users/DELL/datacare-web/web/node_modules/.pnpm/pg@8.23.1/node_modules/pg'.replace(/^\/c\//, 'C:/'));
const env = Object.fromEntries(fs.readFileSync('C:/Users/DELL/datacare-lab/secrets/compare.env', 'utf8').trim().split('\n').map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const sql = process.argv.slice(2).join(' ');
if (!/^\s*(select|with|explain|show)\b/i.test(sql)) { console.error('read-only: SELECT/WITH/SHOW only'); process.exit(2); }
(async () => {
  const c = new Client({ host: '127.0.0.1', port: 55470, user: 'datacare', password: env.PARITY_OWNER_PASSWORD, database: 'datacare' });
  await c.connect();
  await c.query('BEGIN READ ONLY');
  const r = await c.query(sql);
  console.table(r.rows);
  await c.end();
})().catch(e => { console.error('ERROR', e.message); process.exit(1); });
