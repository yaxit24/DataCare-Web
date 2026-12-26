/** deploy/check.sh against a small server of our own: who is told what, and when. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

const script = resolve(import.meta.dirname, '../deploy/check.sh');
const skip = process.platform === 'win32' ? 'runs on the Linux server' : false;
let folder;
let server;
let ready;
let heartbeats;

before(async () => {
  server = createServer((req, res) => {
    if (req.url === '/heartbeat') heartbeats += 1;
    res.writeHead(req.url === '/api/ready' && !ready ? 503 : 200).end();
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
});
after(() => server.close());
beforeEach((t) => {
  folder = mkdtempSync(join(tmpdir(), 'dc-check-'));
  t.after?.(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, 'datacare-1.dump'), 'x');
  ready = true;
  heartbeats = 0;
});

const check = (env = {}) =>
  new Promise((done) => {
    const url = `http://127.0.0.1:${server.address().port}`;
    const child = spawn('bash', [script], {
      env: {
        PATH: process.env.PATH,
        CHECK_ENV: join(folder, 'none'),
        APP_URL: url,
        HEARTBEAT_URL: `${url}/heartbeat`,
        BACKUP_DIR: folder,
        DISK_PERCENT: '101',
        STATE_FILE: join(folder, 'state'),
        LOG_COMMAND: 'true',
        ALERT_COMMAND: `cat >> '${join(folder, 'sent')}'`,
        ...env,
      },
    });
    child.on('exit', done);
  });
const sent = () => {
  const file = join(folder, 'sent');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  rmSync(file, { force: true });
  return text;
};

test('all is well: nobody is told, the heartbeat goes out', { skip }, async () => {
  assert.equal(await check(), 0);
  assert.equal(sent(), '');
  assert.equal(heartbeats, 1);
});

test('a problem is told once, again after some hours, and its end is told', { skip }, async () => {
  ready = false;
  assert.equal(await check(), 1);
  assert.match(sent(), /does not answer or is not ready/);
  assert.equal(await check(), 1);
  assert.equal(sent(), '', 'not every five minutes');
  assert.equal(await check({ REPEAT_HOURS: '0' }), 1);
  assert.match(sent(), /Still: The application/);
  assert.equal(heartbeats, 0);
  ready = true;
  assert.equal(await check(), 0);
  assert.match(sent(), /All is well again/);
  assert.equal(await check(), 0);
  assert.equal(sent(), '');
});

test(
  'a missing backup, a full disk, many errors and an unreadable log are told',
  { skip },
  async () => {
    rmSync(join(folder, 'datacare-1.dump'));
    const lines = `printf '{"level":50}\\n{"level":30}\\n{"level":60}\\n'`;
    await check({ DISK_PERCENT: '0', ERROR_LIMIT: '2', LOG_COMMAND: lines });
    const text = sent();
    assert.match(text, /No good backup/);
    assert.match(text, /The disk of \/ is over 0% full/);
    assert.match(text, /logged many errors/);
    await check({ ERROR_LIMIT: '3', LOG_COMMAND: lines });
    assert.doesNotMatch(sent(), /logged many errors/);
    await check({ LOG_COMMAND: 'false' });
    assert.match(sent(), /log of the API cannot be read/);
  },
);

test(
  'a message that could not be sent is tried again; no way to send one is a failure',
  { skip },
  async () => {
    ready = false;
    assert.equal(await check({ ALERT_COMMAND: 'false' }), 1);
    assert.equal(await check({ ALERT_COMMAND: '' }), 1);
    await check();
    assert.match(sent(), /does not answer/);
  },
);
