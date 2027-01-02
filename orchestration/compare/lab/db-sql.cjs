// Usage: node db-sql.cjs <envfile> <step>  step = createdb | rls | roles | verify
const fs = require('fs');
const path = require('path');
const { Client } = require(path.join(process.env.WEB, 'node_modules/.pnpm/pg@8.23.1/node_modules/pg'));
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const step = process.argv[3];
const base = { host: '127.0.0.1', port: 55470, user: 'datacare', password: env.PARITY_OWNER_PASSWORD };
(async () => {
  if (step === 'createdb') {
    const c = new Client({ ...base, database: 'postgres' }); await c.connect();
    const r = await c.query("select 1 from pg_database where datname='datacare'");
    if (!r.rowCount) await c.query('CREATE DATABASE datacare');
    console.log('createdb ok'); return c.end();
  }
  const c = new Client({ ...base, database: 'datacare' }); await c.connect();
  if (step === 'rls') {
    await c.query(fs.readFileSync(path.join(process.env.WEB, 'packages/db/prisma/rls.sql'), 'utf8'));
    console.log('rls ok');
  } else if (step === 'roles') {
    // setup_roles.sql uses psql-only syntax (\if, :'var', \gexec); run the same statements here.
    const pw = env.PARITY_APP_PASSWORD;
    if (pw.length < 16) throw new Error('weak app password');
    await c.query(`DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='app_user') THEN CREATE ROLE app_user LOGIN; END IF; END $$;`);
    const lit = (await c.query('select quote_literal($1) q', [pw])).rows[0].q;
    await c.query(`ALTER ROLE app_user WITH LOGIN PASSWORD ${lit} NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS`);
    let sql = fs.readFileSync(path.join(process.env.WEB, 'packages/db/setup_roles.sql'), 'utf8');
    const start = sql.indexOf("SELECT format('GRANT CONNECT");
    sql = sql.slice(start).split("SELECT format('GRANT CONNECT ON DATABASE %I TO app_user', current_database()) \\gexec").join('GRANT CONNECT ON DATABASE datacare TO app_user;');
    if (/\gexec|\if|:'/.test(sql)) throw new Error('unhandled psql syntax remains in setup_roles.sql:\n' + sql.match(/.*(\gexec|\if|:').*/)[0]);
    await c.query(sql);
    console.log('roles ok');
  } else if (step === 'verify') {
    const r = await c.query(`SELECT current_database()='datacare' AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname='app_user'
     AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreatedb AND NOT rolcreaterole)
     AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='public' AND c.relkind='r' AND EXISTS
     (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='tenant_id')
     AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity)) ok`);
    console.log('verify', r.rows[0].ok);
  }
  await c.end();
})().catch(e => { console.error('FAILED', step, e.message); process.exit(1); });
