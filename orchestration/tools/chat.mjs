#!/usr/bin/env node
/**
 * A small chat for the three machines on one Wi-Fi (orchestration/THREE-MACHINES.md). No packages; Node 24 or later.
 *
 *   node orchestration/tools/chat.mjs send "Mac" "C1: does the mode box stay on Bank Received?"
 *   node orchestration/tools/chat.mjs wait                 wait for a message (chat or issue #480), print it, end
 *   node orchestration/tools/chat.mjs wait --once          print what is unread now, end
 *   node orchestration/tools/chat.mjs note "C1: 6 of 38 rows, now the employee box"
 *   node orchestration/tools/chat.mjs notes                what every machine is doing
 *   node orchestration/tools/chat.mjs put <file>           share a file;  files: list them;  get <name> [folder]
 *   node orchestration/tools/chat.mjs serve                on the Mac only
 *
 * Every machine has `.datacare-chat.json` in its home folder: { "me": "Win(3)", "key": "...", "servers": ["http://..."] }.
 * The key is made by the first `serve` and never belongs in the repository. The server answers private addresses only.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { homedir, hostname, networkInterfaces } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { issueReader } from './watch-issue.mjs';

const PORT = 4787;
const MAX_TEXT = 20_000;
const MAX_FILE = 50 * 1024 * 1024;
export const MACHINES = ['Mac', 'Win(2)', 'Win(3)'];
const NAMES = [...MACHINES, 'Owner'];
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,120}$/;

const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
export const reaches = (me, message) =>
  message.kind === 'message' &&
  !same(message.from, me) &&
  message.to.some((to) => same(to, me) || same(to, 'all'));

/** Loopback, home and office networks; never an address of the internet. */
export function isPrivate(address = '') {
  const ip = address.replace(/^::ffff:/, '');
  return (
    /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) ||
    ip === '::1' ||
    /^f[cde][0-9a-f]{2}:/i.test(ip)
  );
}

export function createChat({ folder, key }) {
  const log = join(folder, 'messages.jsonl');
  const shared = join(folder, 'files');
  mkdirSync(shared, { recursive: true });
  const messages = existsSync(log)
    ? readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];
  const seen = new Map();
  const waiting = new Set();

  const add = (entry) => {
    const message = { id: (messages.at(-1)?.id ?? 0) + 1, at: new Date().toISOString(), ...entry };
    appendFileSync(log, `${JSON.stringify(message)}\n`, { mode: 0o600 });
    messages.push(message);
    for (const wake of [...waiting]) wake();
    return message;
  };
  const notes = () =>
    MACHINES.map((name) => {
      const note = messages.findLast((m) => m.kind === 'note' && same(m.from, name));
      return { name, note: note?.text ?? '', at: note?.at ?? null, seen: seen.get(name) ?? null };
    });
  const allowed = (request) => {
    const given = Buffer.from(String(request.headers['x-chat-key'] ?? ''));
    const wanted = Buffer.from(key);
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  };
  const read = async (request, limit) => {
    const parts = [];
    let size = 0;
    for await (const part of request) {
      size += part.length;
      if (size > limit) throw Object.assign(new Error('too large'), { status: 413 });
      parts.push(part);
    }
    return Buffer.concat(parts);
  };

  return createServer(async (request, response) => {
    const answer = (status, body, type = 'application/json; charset=utf-8') => {
      response.writeHead(status, {
        'content-type': type,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      response.end(Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body));
    };
    try {
      if (!isPrivate(request.socket.remoteAddress)) return request.socket.destroy();
      const url = new URL(request.url, 'http://chat');
      const route = `${request.method} ${url.pathname}`;
      if (route === 'GET /') return answer(200, PAGE, 'text/html; charset=utf-8');
      if (!allowed(request)) return answer(401, { error: 'wrong or missing key' });
      const me = NAMES.find((name) => same(name, request.headers['x-machine'] ?? ''));
      if (!me) return answer(400, { error: `name this machine: ${NAMES.join(', ')}` });
      seen.set(me, new Date().toISOString());

      if (route === 'GET /messages') {
        const after = Number(url.searchParams.get('after')) || 0;
        const forMe = url.searchParams.has('mine');
        const find = () => messages.filter((m) => m.id > after && (!forMe || reaches(me, m)));
        const seconds = Math.min(50, Number(url.searchParams.get('wait')) || 0);
        if (!find().length && seconds) {
          await new Promise((resolve) => {
            const done = () => {
              clearTimeout(timer);
              waiting.delete(done);
              resolve();
            };
            const timer = setTimeout(done, seconds * 1000);
            waiting.add(done);
            response.once('close', done);
          });
          seen.set(me, new Date().toISOString());
        }
        return answer(200, { messages: find().slice(-300), last: messages.at(-1)?.id ?? 0 });
      }
      if (route === 'POST /messages') {
        const body = JSON.parse(await read(request, MAX_TEXT * 4));
        const text = String(body.text ?? '').trim();
        const to = [body.to ?? 'all'].flat().map((name) => String(name).trim());
        const known = to.map((name) => [...NAMES, 'all'].find((n) => same(n, name)));
        if (!text || text.length > MAX_TEXT)
          return answer(400, { error: 'text is empty or too long' });
        if (known.includes(undefined))
          return answer(400, { error: `send to: ${[...NAMES, 'all'].join(', ')}` });
        return answer(201, add({ kind: 'message', from: me, to: known, text }));
      }
      if (route === 'POST /note') {
        const text = String(JSON.parse(await read(request, MAX_TEXT)).text ?? '').trim();
        if (!text) return answer(400, { error: 'text is empty' });
        return answer(201, add({ kind: 'note', from: me, to: [], text: text.slice(0, 1000) }));
      }
      if (route === 'GET /notes') return answer(200, notes());
      if (route === 'GET /files')
        return answer(
          200,
          readdirSync(shared).map((name) => ({ name, size: statSync(join(shared, name)).size })),
        );
      if (url.pathname.startsWith('/files/')) {
        const name = decodeURIComponent(url.pathname.slice(7));
        if (!FILE_NAME.test(name)) return answer(400, { error: 'use a plain file name' });
        const path = join(shared, name);
        if (request.method === 'GET')
          return existsSync(path)
            ? answer(200, readFileSync(path), 'application/octet-stream')
            : answer(404, { error: 'no such file' });
        if (request.method === 'PUT') {
          if (existsSync(path))
            return answer(409, { error: 'that name is taken; use another one' });
          writeFileSync(path, await read(request, MAX_FILE), { flag: 'wx', mode: 0o600 });
          return answer(201, { name });
        }
      }
      return answer(404, { error: 'not found' });
    } catch (error) {
      if (!response.headersSent) answer(error.status ?? 400, { error: error.message });
      else response.end();
    }
  });
}

/** The owner's page. Texts are put in with textContent only. */
const PAGE = `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>DataCare team chat</title><style>
:root{color-scheme:light dark;--line:light-dark(#d8d5cd,#45433e);--soft:light-dark(#f4f2ec,#2a2926);--ink:light-dark(#22211e,#eceae4);--dim:light-dark(#67635a,#aaa598);--act:light-dark(#8a5a00,#e2ad4d)}
*{box-sizing:border-box}body{margin:0 auto;max-width:900px;height:100dvh;display:flex;flex-direction:column;padding:16px;gap:12px;font:15px/1.5 system-ui,sans-serif;color:var(--ink);background:light-dark(#fff,#1d1c1a)}
#notes{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.m{background:var(--soft);border-radius:8px;padding:10px 12px}.m b{display:block}.m small,.t{color:var(--dim);font-size:13px}
#log{flex:1;overflow:auto;border-top:1px solid var(--line);padding-top:10px}.e{margin:0 0 14px;white-space:pre-wrap;overflow-wrap:anywhere}
form{display:flex;gap:8px;flex-wrap:wrap}input,select,button{font:inherit;color:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:6px;background:transparent}
#text{flex:1;min-width:200px}button{background:var(--act);color:light-dark(#fff,#1d1c1a);border:0}#state{color:var(--dim);font-size:13px;margin:0}</style>
<div id="notes"></div><div id="log" aria-live="polite"></div>
<form id="f"><label>To <select id="to"><option>all<option>Mac<option>Win(2)<option>Win(3)</select></label>
<input id="text" aria-label="Message" placeholder="Message" autocomplete="off"><button>Send</button></form><p id="state"></p>
<script>
const $=(id)=>document.getElementById(id);
if(location.hash.length>1){localStorage.chatKey=location.hash.slice(1);history.replaceState(null,'','/')}
const call=async(path,opts={})=>{const r=await fetch(path,{...opts,headers:{'x-chat-key':localStorage.chatKey||'','x-machine':'Owner'}});
 const b=await r.json();if(!r.ok)throw new Error(r.status===401?'Open this page with the link that contains the key.':b.error);return b};
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.textContent=text;return e};
const time=(at)=>at?new Date(at).toLocaleString([], {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'';
let last=0;
const notes=async()=>{const list=await call('/notes');$('notes').replaceChildren(...list.map((n)=>{const d=el('div','m','');
 const on=n.seen&&Date.now()-new Date(n.seen)<180000;d.append(el('b','',n.name),el('div','',n.note||'No note yet'),
 el('small','',(on?'Connected now':n.seen?'Last seen '+time(n.seen):'Not connected yet')+(n.at?' · note of '+time(n.at):'')));return d}))};
const loop=async()=>{for(;;){try{await notes();const r=await call('/messages?wait=20&after='+last);
 for(const m of r.messages){const e=el('div','e','');e.append(el('div','t',time(m.at)+' · '+m.from+(m.kind==='note'?' is doing':' to '+m.to.join(', '))),el('div','',m.text));$('log').append(e)}
 if(r.messages.length)$('log').scrollTop=$('log').scrollHeight;last=Math.max(last,r.last);$('state').textContent=''}
 catch(e){$('state').textContent=e.message==='Failed to fetch'?'No connection to the Mac. Trying again.':e.message;await new Promise((r)=>setTimeout(r,5000))}}};
$('f').onsubmit=async(e)=>{e.preventDefault();const text=$('text').value.trim();if(!text)return;
 try{await call('/messages',{method:'POST',body:JSON.stringify({to:$('to').value,text})});$('text').value=''}catch(x){$('state').textContent=x.message}};
loop();
</script></html>`;

const CONFIG = process.env.DATACARE_CHAT_CONFIG || join(homedir(), '.datacare-chat.json');
const loadConfig = () => {
  if (!existsSync(CONFIG))
    throw new Error(`${CONFIG} is missing; copy it from the Mac's kit folder.`);
  return JSON.parse(readFileSync(CONFIG, 'utf8').replace(/^\uFEFF/, ''));
};

/** One request, to the first server address that answers. */
async function ask(config, path, options = {}, seconds = 15) {
  let reason = 'no server address';
  for (const server of config.servers) {
    let response;
    try {
      response = await fetch(server + path, {
        ...options,
        headers: { 'x-chat-key': config.key, 'x-machine': config.me },
        signal: AbortSignal.timeout(seconds * 1000),
      });
    } catch (error) {
      reason = error.cause?.code ?? error.message;
      continue;
    }
    if (!response.ok) throw new Error(`chat: ${(await response.json()).error}`);
    return response;
  }
  throw Object.assign(new Error(`chat: the Mac does not answer (${reason})`), { offline: true });
}

async function wait(config, once) {
  const folder = join(homedir(), '.cache', 'datacare-watch');
  const file = join(folder, `chat-${config.me.replace(/[^A-Za-z0-9]/g, '')}.json`);
  mkdirSync(folder, { recursive: true });
  let after = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).after : 0;
  const issue = issueReader({ me: config.me });
  const pause = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  let githubAt = 0;
  for (;;) {
    let found = 0;
    if (Date.now() - githubAt > 120_000) {
      githubAt = Date.now();
      try {
        for (const comment of await issue()) {
          found += 1;
          console.log(`--- GitHub #480, ${comment.created_at}\n${comment.body}\n`);
        }
      } catch (error) {
        console.error(
          `GitHub: ${
            String(error.stderr || error.message)
              .trim()
              .split('\n')[0]
          }`,
        );
      }
    }
    try {
      const seconds = once || found ? 0 : 45;
      const path = `/messages?mine=1&after=${after}&wait=${seconds}`;
      const result = await (await ask(config, path, {}, seconds + 15)).json();
      for (const m of result.messages) {
        found += 1;
        console.log(`--- chat ${m.id}, ${m.at}\n${m.from} → ${m.to.join(', ')}: ${m.text}\n`);
      }
      if (result.last !== after)
        writeFileSync(file, JSON.stringify({ after: (after = result.last) }));
    } catch (error) {
      if (!error.offline || once) console.error(error.message);
      if (!found && !once) await pause(30);
    }
    if (found || once) return;
  }
}

function serve() {
  const folder = join(homedir(), '.datacare-chat');
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a.family === 'IPv4' && !a.internal && isPrivate(a.address))
    .map((a) => a.address);
  const name = hostname().replace(/\.local$/, '');
  const old = existsSync(CONFIG) ? loadConfig() : {};
  const key = old.key ?? randomBytes(24).toString('base64url');
  // The number first: Windows does not always find a Mac by its name. The name still works when the number changes.
  const servers = [...addresses.map((a) => `http://${a}:${PORT}`), `http://${name}.local:${PORT}`];
  const own = { me: 'Mac', key, servers: [`http://127.0.0.1:${PORT}`] };
  writeFileSync(CONFIG, JSON.stringify(own, null, 2), { mode: 0o600 });
  for (const machine of MACHINES.slice(1))
    writeFileSync(
      join(folder, `${machine.replace(/\W/g, '')}.datacare-chat.json`),
      JSON.stringify({ me: machine, key, servers }, null, 2),
      { mode: 0o600 },
    );
  writeFileSync(join(folder, 'page-link.txt'), `${servers[0]}/#${key}\n`, { mode: 0o600 });
  createChat({ folder, key }).listen(PORT, '0.0.0.0', async () => {
    // Another program may hold this port on 127.0.0.1 only; the Mac would then talk to that one.
    const page = await fetch(own.servers[0])
      .then((response) => response.text())
      .catch(() => '');
    if (page !== PAGE) {
      console.error(`chat: another program answers on port ${PORT}; choose another PORT`);
      process.exit(1);
    }
    console.log(`chat: ${servers.join(', ')}; the key and the machines' files are in ${folder}`);
  });
}

async function main([command, ...args]) {
  if (command === 'serve') return serve();
  const config = loadConfig();
  const send = (path, body, method = 'POST') =>
    ask(config, path, { method, body: JSON.stringify(body) });
  if (command === 'send' && args.length === 2) {
    const message = await (
      await send('/messages', { to: args[0].split(','), text: args[1] })
    ).json();
    console.log(`sent (${message.id})`);
  } else if (command === 'wait') await wait(config, args.includes('--once'));
  else if (command === 'note' && args[0]) {
    await send('/note', { text: args[0] });
    console.log('noted');
  } else if (command === 'notes')
    for (const n of await (await ask(config, '/notes')).json())
      console.log(`${n.name}: ${n.note || '-'} (note ${n.at ?? '-'}, seen ${n.seen ?? '-'})`);
  else if (command === 'files')
    for (const f of await (await ask(config, '/files')).json()) console.log(`${f.name}  ${f.size}`);
  else if (command === 'put' && args[0]) {
    const path = `/files/${encodeURIComponent(basename(args[0]))}`;
    await ask(config, path, { method: 'PUT', body: readFileSync(args[0]) }, 300);
    console.log('shared');
  } else if (command === 'get' && args[0]) {
    const file = await ask(config, `/files/${encodeURIComponent(args[0])}`, {}, 300);
    const path = join(args[1] ?? '.', basename(args[0]));
    writeFileSync(path, Buffer.from(await file.arrayBuffer()), { flag: 'wx' });
    console.log(path);
  } else
    throw new Error(
      'send <to> <text> | wait [--once] | note <text> | notes | put <file> | files | get <name> [folder] | serve',
    );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  await main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
