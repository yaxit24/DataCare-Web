import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createChat, isPrivate } from '../tools/chat.mjs';

const key = 'k'.repeat(32);
const folder = mkdtempSync(join(tmpdir(), 'chat-'));
let server;
let base;
const listen = () =>
  new Promise((resolve) => {
    server = createChat({ folder, key }).listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
const call = (me, path, method = 'GET', body, withKey = key) =>
  fetch(base + path, {
    method,
    headers: { 'x-chat-key': withKey, 'x-machine': me },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
const mine = async (me, query = '') =>
  (await (await call(me, `/messages?mine=1${query}`)).json()).messages.map((m) => m.text);

before(listen);
after(() => {
  server.closeAllConnections();
  server.close();
  rmSync(folder, { recursive: true });
});

test('nothing without the key or for an unknown machine', async () => {
  assert.equal((await call('Mac', '/messages', 'GET', undefined, 'wrong')).status, 401);
  assert.equal((await call('Win(9)', '/messages')).status, 400);
});

test('a message reaches its receivers, wakes a waiting one, and not its writer', async () => {
  const waiting = mine('Win(3)', '&wait=10');
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(
    (await call('Mac', '/messages', 'POST', { to: ['win(3)'], text: 'start C1' })).status,
    201,
  );
  assert.deepEqual(await waiting, ['start C1']);
  await call('Win(2)', '/messages', 'POST', { to: 'all', text: 'lab rebuilt' });
  assert.deepEqual(await mine('Win(3)'), ['start C1', 'lab rebuilt']);
  assert.deepEqual(await mine('Win(2)'), []);
  assert.equal((await call('Mac', '/messages', 'POST', { to: 'Win3', text: 'x' })).status, 400);
});

test('notes show the newest one and wake nobody', async () => {
  await call('Win(3)', '/note', 'POST', { text: 'C1: 1 of 38' });
  await call('Win(3)', '/note', 'POST', { text: 'C1: 2 of 38' });
  const notes = await (await call('Mac', '/notes')).json();
  assert.equal(notes.find((n) => n.name === 'Win(3)').note, 'C1: 2 of 38');
  assert.deepEqual(await mine('Mac'), ['lab rebuilt']);
});

test('files: plain names only, never replaced', async () => {
  assert.equal((await call('Mac', '/files/a.txt', 'PUT', 'one')).status, 201);
  assert.equal((await call('Mac', '/files/a.txt', 'PUT', 'two')).status, 409);
  assert.equal(await (await call('Win(3)', '/files/a.txt')).text(), 'one');
  for (const name of ['..%2Fmessages.jsonl', '..%5Cx', '.hidden'])
    assert.equal((await call('Mac', `/files/${name}`)).status, 400);
});

test('a restart keeps the messages', async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await listen();
  assert.deepEqual(await mine('Win(3)'), ['start C1', 'lab rebuilt']);
});

test('private addresses only', () => {
  for (const ip of ['127.0.0.1', '::ffff:192.168.1.7', '10.0.0.4', '172.20.0.2', '::1', 'fe80::1'])
    assert.equal(isPrivate(ip), true, ip);
  for (const ip of ['8.8.8.8', '::ffff:172.32.0.1', '2001:db8::1', undefined])
    assert.equal(isPrivate(ip), false, String(ip));
});
