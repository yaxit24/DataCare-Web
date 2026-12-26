#!/usr/bin/env node
/**
 * B275: how much memory the API and the web server take for Backup, Check File and Restore of a company with many photos.
 * Not part of CI. It stores generated photos in the isolated test database, runs the real API and web server from their
 * builds, moves the file through the web server as the browser does, and prints the peak of each process. It fails when a
 * step takes more than 400 MB above idle.
 *
 *   pnpm --filter "@datacare/api..." build
 *   API_ORIGIN=http://127.0.0.1:4410 pnpm --filter @datacare/web build
 *   PARITY_API_PORT=4410 PARITY_WEB_PORT=4411 PARITY_TEST_PROJECT=.. PARITY_TEST_PORT=.. \
 *     node scripts/parity-test-env.mjs -- node scripts/backup-memory.mjs
 *
 * BACKUP_MEMORY_MB (500) is the size of the photos, BACKUP_MEMORY_PHOTO_KB (1000) of one. Restoring needs the photos about
 * four times over on the disk of the database (the live rows, the temporary copy, the new rows and the archived ones).
 */
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { isolatedDatabaseProblems } from './lib/isolated-database.mjs';

const problems = isolatedDatabaseProblems(process.env, { requireDatabaseName: true });
if (problems.length) {
  console.error(
    `BACKUP_MEMORY_REFUSED: only on the isolated test database: ${problems.join('; ')}`,
  );
  process.exit(1);
}
const { PrismaClient } = await import('../packages/db/dist/index.js');
const { hashPassword } = await import('../apps/api/dist/modules/auth/password.js');
const { seedCompany } = await import('../apps/api/dist/modules/ops/seedCompany.js');

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MB = 1024 * 1024;
/** What a step may take above idle, in the API and in the web server (B275). */
const LIMIT_MB = 400;
const megabytes = Number(process.env.BACKUP_MEMORY_MB ?? 500);
const photoBytes = Number(process.env.BACKUP_MEMORY_PHOTO_KB ?? 1000) * 1024;
const photos = Math.ceil((megabytes * MB) / photoBytes);
const apiPort = process.env.PARITY_API_PORT ?? '4410';
const webPort = process.env.PARITY_WEB_PORT ?? '4411';
const web = `http://127.0.0.1:${webPort}`;
const tenant = 'b275-memory';
const user = 'memory-admin';
const password = randomBytes(18).toString('base64url');
const year = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } },
});
const folder = await mkdtemp(join(tmpdir(), 'dc-backup-memory-'));
const children = [];
const start = (name, args, cwd, env) => {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  children.push(child);
  return { name, pid: child.pid };
};
/**
 * Megabytes a process takes now. On a Mac short of memory `ps` leaves out what the system has compressed, so there the
 * larger of `ps` and `footprint`, which counts it, is taken.
 */
const memory = ({ pid }) => {
  const out = (command, args) => execFileSync(command, args, { encoding: 'utf8' });
  const resident = Number(out('ps', ['-o', 'rss=', '-p', String(pid)]).trim()) / 1024;
  if (process.platform !== 'darwin') return resident;
  const [, amount, unit] = /Footprint: ([\d.]+) (KB|MB|GB)/.exec(
    out('footprint', ['-p', String(pid)]),
  );
  return Math.max(resident, Number(amount) * { KB: 1 / 1024, MB: 1, GB: 1024 }[unit]);
};
const until = async (url) => {
  for (let i = 0; i < 120; i++) {
    if (
      await fetch(url)
        .then((r) => r.status < 500)
        .catch(() => false)
    )
      return;
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`${url} did not start`);
};

async function main() {
  const runtime = new PrismaClient();
  await seedCompany(runtime, tenant, '01', { coName: 'Backup memory', lcCode: '01' });
  await runtime.$disconnect();
  await owner.$executeRawUnsafe(
    `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","PASSWORD_RESET_REQUIRED")
     VALUES ($1,'01',$2,$3,'ADMIN','N')`,
    tenant,
    user,
    await hashPassword(password),
  );
  for (let n = 0; n < photos; n++)
    await owner.$executeRawUnsafe(
      `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","IMAGE_TYPE",
         "MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES","MAIN_USER")
       VALUES ($1,'01','01','TAG',$2,1,'T','image/jpeg',$3,$4,'memory')`,
      tenant,
      `MEM${n}`,
      photoBytes,
      randomBytes(photoBytes),
    );
  await owner.$disconnect();

  const secret = randomBytes(32).toString('hex');
  const api = start('api', ['dist/server.js'], join(root, 'apps/api'), {
    PORT: apiPort,
    JWT_SECRET: secret,
    APP_TENANT_ID: tenant,
    SEED_DEMO: '0',
    TMPDIR: folder,
  });
  const next = start(
    'web',
    ['node_modules/next/dist/bin/next', 'start', '-p', webPort, '-H', '127.0.0.1'],
    join(root, 'apps/web'),
    { NODE_ENV: 'production' },
  );
  await until(`http://127.0.0.1:${apiPort}/health`);
  await until(`${web}/login`);

  let cookie = '';
  const call = async (method, path, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const response = await fetch(`${web}/api${path}`, {
      method,
      headers: {
        cookie,
        'x-tenant-id': tenant,
        ...(body ? { 'content-type': raw ? 'application/octet-stream' : 'application/json' } : {}),
        ...headers,
      },
      body: raw ? body : body && JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return response;
  };
  const signIn = async () => {
    const login = await call('POST', '/auth/login', {
      coCode: '01',
      lcCode: '01',
      coYear: `${year}-${year + 1}`,
      loginName: user,
      password,
    });
    cookie = login.headers
      .getSetCookie()
      .map((value) => value.split(';', 1)[0])
      .join('; ');
  };
  await signIn();
  await call('GET', '/me');
  await new Promise((done) => setTimeout(done, 3000));

  const processes = [api, next];
  const idle = new Map(processes.map((entry) => [entry.name, memory(entry)]));
  const report = [];
  const measured = async (step, run) => {
    const peak = new Map(processes.map((entry) => [entry.name, memory(entry)]));
    const timer = setInterval(() => {
      for (const entry of processes)
        peak.set(entry.name, Math.max(peak.get(entry.name), memory(entry)));
    }, 500);
    const started = performance.now();
    try {
      return await run();
    } finally {
      clearInterval(timer);
      const row = { step, seconds: Math.round((performance.now() - started) / 1000) };
      for (const { name } of processes) {
        row[`${name} peak MB`] = Math.round(peak.get(name));
        row[`${name} above idle MB`] = Math.round(peak.get(name) - idle.get(name));
      }
      report.push(row);
      console.log(JSON.stringify(row));
    }
  };
  const ended = async (step, uploadId, response) => {
    while (response.status === 202)
      response = await call('GET', `/backup/restore/uploads/${uploadId}?step=${step}`);
    return response.json();
  };

  const file = join(folder, 'backup.json.gz');
  await measured('Backup', async () => {
    const response = await call('GET', '/backup');
    await pipeline(Readable.fromWeb(response.body), createWriteStream(file));
  });
  const { size } = await stat(file);
  await signIn();
  const uploadId = await measured('Send file', async () => {
    const begun = await (await call('POST', '/backup/restore/uploads', { size })).json();
    let offset = 0;
    for await (const part of createReadStream(file, { highWaterMark: begun.partBytes })) {
      await call('PUT', `/backup/restore/uploads/${begun.uploadId}?offset=${offset}`, part);
      offset += part.length;
    }
    return begun.uploadId;
  });
  await rm(file);
  const preview = await measured('Check File', async () =>
    ended('preview', uploadId, await call('POST', '/backup/restore/preview', { uploadId })),
  );
  const result = await measured('Restore', async () =>
    ended(
      'restore',
      uploadId,
      await call('POST', '/backup/restore', {
        uploadId,
        coCode: '01',
        password,
        reason: 'Measuring the memory of a restore',
      }),
    ),
  );
  if (result.restored !== preview.archive.rows) throw new Error('not every row was restored');
  console.log(
    JSON.stringify({
      photos,
      photoMB: Math.round((photos * photoBytes) / MB),
      fileMB: Math.round(size / MB),
      rows: result.restored,
      idleMB: Object.fromEntries([...idle].map(([name, value]) => [name, Math.round(value)])),
    }),
  );
  console.table(report);
  const over = report.filter((row) =>
    processes.some(({ name }) => row[`${name} above idle MB`] > LIMIT_MB),
  );
  if (over.length)
    throw new Error(
      `more than ${LIMIT_MB} MB above idle: ${over.map((row) => row.step).join(', ')}`,
    );
}

main()
  .catch((error) => {
    console.error(`BACKUP_MEMORY_FAILED: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const child of children) child.kill();
    await owner.$disconnect().catch(() => undefined);
    await rm(folder, { recursive: true, force: true });
  });
