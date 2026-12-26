/**
 * The recovery part of the full-year test: a year of data is lost twice and has to come back to the last row.
 *
 * 1. The server is lost: deploy/backup.sh writes the nightly file, deploy/restore.sh brings it back on a second, empty
 *    database server, and every table, rule and right there is compared with the first.
 * 2. One shop spoils its data: Data Backup is downloaded, vouchers and masters are deleted and changed, Restore Data brings
 *    them back through the web server, and every table of every shop is compared with the state before.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { webRoot } from './features/harness.mjs';

const MB = 1024 * 1024;

/** One line for each table: its rows and a sum over them that does not depend on their order. */
const TABLES = `SELECT string_agg(format(
    'SELECT %L t, count(*)::text n, coalesce(sum((''x''||substr(md5(r::text),1,15))::bit(60)::bigint),0)::text h FROM public.%I r',
    tablename, tablename), ' UNION ALL ' ORDER BY tablename) q FROM pg_tables WHERE schemaname='public'`;
/** What keeps the shops apart and the figures whole besides the rows. */
const RULES = `
  SELECT 'policy' k, concat_ws('|',tablename,policyname,permissive,roles,cmd,qual,with_check) v FROM pg_policies WHERE schemaname='public'
  UNION ALL SELECT 'protected', concat_ws('|',relname,relrowsecurity,relforcerowsecurity) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r'
  UNION ALL SELECT 'right', concat_ws('|',table_name,privilege_type) FROM information_schema.role_table_grants WHERE grantee='app_user'
  UNION ALL SELECT 'index', indexdef FROM pg_indexes WHERE schemaname='public'
  UNION ALL SELECT 'constraint', concat_ws('|',conrelid::regclass,conname,pg_get_constraintdef(oid)) FROM pg_constraint WHERE connamespace='public'::regnamespace
  UNION ALL SELECT 'trigger', pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal
  UNION ALL SELECT 'function', concat_ws('|',proname,md5(prosrc),prosecdef,proacl) FROM pg_proc WHERE pronamespace='public'::regnamespace`;

const server = (container) => (sql) => {
  const out = execFileSync(
    'docker',
    [
      ...['exec', '-i', container, 'psql', '-X', '-U', 'datacare', '-d', 'datacare'],
      ...['-v', 'ON_ERROR_STOP=1', '-At', '-F', '\t', '-f', '-'],
    ],
    { input: `SET client_min_messages=warning;\n${sql};\n`, encoding: 'utf8', maxBuffer: 256 * MB },
  );
  return out.split('\n').filter((line) => line && line !== 'SET');
};
const rowsOf = (psql) =>
  new Map(
    psql(psql(TABLES)[0]).map((line) => [line.split('\t')[0], line.slice(line.indexOf('\t') + 1)]),
  );
const changed = (before, after) =>
  [...new Set([...before.keys(), ...after.keys()])]
    .filter((t) => before.get(t) !== after.get(t))
    .sort();
const total = (rows) =>
  [...rows.values()].reduce((sum, line) => sum + Number(line.split('\t')[0]), 0);

const script = (name, args, container, env = {}) =>
  spawnSync('bash', [resolve(webRoot, 'deploy', name), ...args], {
    cwd: webRoot,
    encoding: 'utf8',
    env: { ...process.env, PG_EXEC: `docker exec -i ${container}`, ...env },
  });
/**
 * The rules, sorted. After a dump PostgreSQL writes the same list of allowed values with the cast on each value instead of
 * on the list; that one spelling is levelled out, nothing else.
 */
const rulesOf = (psql) =>
  psql(RULES)
    .map((line) =>
      line
        .replace(/\(('[^']*'::character varying)\)::text/g, '$1')
        .replace(/\((ARRAY\[(?:'[^']*'::character varying(?:, )?)+\])\)::text\[\]/g, '$1'),
    )
    .sort();
const seconds = (from) => ((performance.now() - from) / 1000).toFixed(1);

export async function serverIsLost(log) {
  const first = process.env.PARITY_TEST_CONTAINER_ID;
  const second = `dc-recovery-${randomBytes(4).toString('hex')}`;
  const folder = mkdtempSync(join(tmpdir(), 'dc-recovery-'));
  const secret = randomBytes(18).toString('hex');
  const from = server(first);
  try {
    const before = rowsOf(from);
    let at = performance.now();
    const backup = script('backup.sh', [], first, { BACKUP_DIR: folder });
    assert.equal(backup.status, 0, backup.stderr);
    const [file, ...more] = readdirSync(folder);
    assert.deepEqual(more, [], 'one file and no half one');
    const dump = join(folder, file);
    log(
      `  backup.sh: ${total(before)} rows, ${(statSync(dump).size / MB).toFixed(1)} MB in ${seconds(at)} s`,
    );
    assert.deepEqual(changed(before, rowsOf(from)), [], 'nothing was written meanwhile');

    // A server that stops in the middle: no file, a status other than 0, and the good file stays.
    const broken = script('backup.sh', [], `${second}-none`, { BACKUP_DIR: folder });
    assert.notEqual(broken.status, 0, 'a failed backup must be reported');
    assert.deepEqual(readdirSync(folder), [file], 'a failed backup leaves no file');

    // The production database starts with the same mounts; it must come up by itself on an empty disk.
    execFileSync(
      'docker',
      [
        ...['run', '-d', '--rm', '--name', second],
        ...[
          '-e',
          'POSTGRES_USER=datacare',
          '-e',
          'POSTGRES_DB=datacare',
          '-e',
          'POSTGRES_PASSWORD',
        ],
        'postgres:16-alpine',
      ],
      { env: { ...process.env, POSTGRES_PASSWORD: secret }, stdio: 'ignore' },
    );
    // The server restarts once while it is made; over TCP it answers only after that.
    const ready = () =>
      spawnSync('docker', ['exec', second, 'pg_isready', '-h', '127.0.0.1', '-U', 'datacare'])
        .status === 0;
    for (let i = 0; i < 120 && !ready(); i += 1) await new Promise((done) => setTimeout(done, 500));
    assert(ready(), 'the second server started');
    const to = server(second);
    const env = { APP_DB_PASSWORD: secret };

    const cut = join(folder, 'cut.dump');
    writeFileSync(cut, readFileSync(dump).subarray(0, Math.floor(statSync(dump).size * 0.7)));
    assert.notEqual(
      script('restore.sh', [cut], second, env).status,
      0,
      'a cut-off file is refused',
    );
    assert.deepEqual(to(`SELECT count(*) FROM pg_tables WHERE schemaname='public'`), ['0']);

    at = performance.now();
    const restore = script('restore.sh', [dump], second, env);
    assert.equal(restore.status, 0, restore.stderr);
    log(`  restore.sh on an empty server: ${seconds(at)} s`);
    const after = rowsOf(to);
    assert.deepEqual(changed(before, after), [], 'every row of every table is back');
    assert.deepEqual(rulesOf(to), rulesOf(from), 'every rule and right is back');
    const next = `SELECT sequencename, coalesce(last_value,0) FROM pg_sequences WHERE schemaname='public' ORDER BY 1`;
    const had = new Map(from(next).map((line) => line.split('\t')));
    for (const [name, value] of to(next).map((line) => line.split('\t')))
      assert(Number(value) >= Number(had.get(name)), `${name} goes on after the last number`);
    log(
      `  ${before.size} tables, ${total(after)} rows and ${to(RULES).length} rules and rights are the same`,
    );

    const again = script('restore.sh', [dump], second, env);
    assert.notEqual(again.status, 0, 'a database with data is never written over');
    assert.match(again.stderr, /refused/);
    assert.deepEqual(changed(before, rowsOf(to)), []);
  } finally {
    spawnSync('docker', ['rm', '-f', '-v', second], { stdio: 'ignore' });
    if (existsSync(folder)) rmSync(folder, { recursive: true });
  }
}

/** What a sign-in, a download and a restore write themselves; everything else must be as before. */
const OWN_RECORDS = [
  ...[
    'audit_log',
    'auth_session',
    'company_backup_run',
    'company_reset_archive',
    'data_repair_run',
  ],
  ...['idempotency_receipt'],
];

export async function shopIsSpoiled({ owner, tenant, request, origin, password, log }) {
  const psql = server(process.env.PARITY_TEST_CONTAINER_ID);
  const call = async (method, path, options = {}) => {
    const answer = await request.fetch(`${origin}/api${path}`, { method, timeout: 0, ...options });
    assert(
      answer.ok(),
      `${method} ${path}: ${answer.status()} ${answer.ok() ? '' : await answer.text()}`,
    );
    return answer;
  };
  const before = rowsOf(psql);
  let at = performance.now();
  const file = await (await call('GET', '/backup')).body();
  log(`  Data Backup: ${(file.length / MB).toFixed(1)} MB in ${seconds(at)} s`);

  const spoil = (sql) => owner.$executeRawUnsafe(sql, tenant);
  const lost = {
    'sale lines deleted': await spoil(
      `DELETE FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    ),
    'ledger legs changed': await spoil(
      `UPDATE "AC_DATA" SET "DR_AMT"=coalesce("DR_AMT",0)+1 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    ),
    'stock rows deleted': await spoil(
      `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    ),
    'items renamed': await spoil(
      `UPDATE "ITEM_MAST" SET "IT_NAME"='SPOILED' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    ),
  };
  for (const [what, n] of Object.entries(lost)) assert(n > 0, `${what}: ${n}`);
  log(
    `  spoiled: ${Object.entries(lost)
      .map(([what, n]) => `${n} ${what}`)
      .join(', ')}`,
  );

  at = performance.now();
  const { uploadId, partBytes } = await (
    await call('POST', '/backup/restore/uploads', { data: { size: file.length } })
  ).json();
  for (let offset = 0; offset < file.length; offset += partBytes)
    await call('PUT', `/backup/restore/uploads/${uploadId}?offset=${offset}`, {
      headers: { 'content-type': 'application/octet-stream' },
      data: file.subarray(offset, offset + partBytes),
    });
  const ended = async (step, body) => {
    let answer = await call(
      'POST',
      step === 'preview' ? '/backup/restore/preview' : '/backup/restore',
      {
        data: { uploadId, ...body },
      },
    );
    while (answer.status() === 202)
      answer = await call('GET', `/backup/restore/uploads/${uploadId}?step=${step}`);
    return answer.json();
  };
  const preview = await ended('preview');
  const result = await ended('restore', {
    coCode: '01',
    password,
    reason: 'Full-year test: a spoiled company comes back',
  });
  assert.equal(result.restored, preview.archive.rows, 'every row of the file');
  log(`  Restore Data: ${result.restored} rows in ${seconds(at)} s`);
  const left = changed(before, rowsOf(psql)).filter((table) => !OWN_RECORDS.includes(table));
  assert.deepEqual(left, [], 'every table of every shop is as before');
}
