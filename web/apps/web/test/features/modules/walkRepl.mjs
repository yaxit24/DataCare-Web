import { readdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
const S = 'C:/Users/HP/AppData/Local/Temp/claude/3ee35bb0dd0af9b1/a7678e71-21fe-4c84-846a-f0f111d8b21f/scratchpad';
const AF = Object.getPrototypeOf(async function () {}).constructor;
export const walkRepl = {
  feature: 'walk-repl', title: 'interactive walk', inputs: [], fixtureManifest: {}, settingsManifest: {},
  defaultUser: { user: 'e2eadmin', password: process.env.FEATURE_E2E_PASSWORD },
  cases: [{ id: 'walk.repl', group: 'T01', source: 'walk', applicable: true, kind: 'read-only', requiredEvidence: [],
    run: async (ctx) => {
      const h = { S, dialogs: [], answer: true, mem: {} };
      globalThis.__dlg = async (d) => { h.dialogs.push(d.type() + ': ' + d.message()); await (h.answer ? d.accept() : d.dismiss()); };
      h.login = async (cred) => { const s = await ctx.session(cred ?? { user: 'e2eadmin', password: process.env.FEATURE_E2E_PASSWORD });
        await s.page.setViewportSize({ width: 1366, height: 768 }); return s; };
      h.use = (s) => { h.s = s; h.page = s.page; h.n = s.requests.length; h.popups = [];
        s.context.on('page', (p) => { if (p !== s.page) h.popups.push(p); }); };
      h.use(await h.login());
      h.shot = async (name, p = h.page, full = false) => { await p.screenshot({ path: S + '/shots/' + name + '.png', fullPage: full }); };
      // what the clerk sees: cursor, its value, windows, messages
      h.at = (p = h.page) => p.evaluate(() => { const a = document.activeElement; const l = (e) => { if (!e) return ''; const id = e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]'); return [e.tagName, e.getAttribute('aria-label') || id?.innerText || e.closest('label')?.innerText || e.name || e.innerText?.slice(0, 30) || e.id].join(':').replace(/\s+/g, ' ').slice(0, 70); };
        return l(a) + '=' + String(a?.value ?? '').slice(0, 40); });
      h.msgs = (p = h.page) => p.evaluate(() => [...document.querySelectorAll('[role=alert],[role=status],.msg,[role=dialog],[role=alertdialog]')].filter((e) => e.offsetParent || e.getClientRects().length).map((e) => (e.getAttribute('role') || 'msg') + '> ' + e.innerText.replace(/\s+/g, ' ').slice(0, 400)).filter((t, i, a) => a.indexOf(t) === i));
      h.wait = async (ms = 250) => { await h.page.waitForTimeout(ms); for (let i = 0; i < 40 && h.s.waiting().length; i++) await h.page.waitForTimeout(100); };
      h.key = async (...ks) => { const r = []; for (const k of ks) { if (k.startsWith('=')) await h.page.keyboard.type(k.slice(1)); else { await h.page.keyboard.press(k); } await h.wait(120); r.push(k + ' -> ' + await h.at()); } return r; };
      h.go = async (path) => { await h.page.goto(path); await h.page.waitForLoadState('networkidle').catch(() => {}); await h.wait(300); return h.at(); };
      h.nets = () => { const r = h.s.requests.slice(h.n).filter((x) => x.method !== 'GET' || x.status >= 400).map((x) => x.method + ' ' + x.path + ' ' + x.status); h.n = h.s.requests.length; return r; };
      h.rows = ctx.rows;
      h.sum = async () => { const o = { at: await h.at(), msgs: await h.msgs(), dialogs: h.dialogs.splice(0), nets: h.nets(), err: h.s.consoleErrors.splice(0), popups: h.popups.length }; return o; };
      writeFileSync(S + '/repl/ready', 'y');
      for (;;) {
        const f = readdirSync(S + '/repl/in').filter((x) => x.endsWith('.js')).sort()[0];
        if (!f) { await new Promise((r) => setTimeout(r, 200)); continue; }
        const src = readFileSync(S + '/repl/in/' + f, 'utf8'); renameSync(S + '/repl/in/' + f, S + '/repl/out/' + f);
        if (src.trim() === 'QUIT') break;
        let out; const log = []; const t = Date.now();
        try { const ret = await Promise.race([new AF('ctx', 'h', 'page', 'log', src)(ctx, h, h.page, (...a) => log.push(a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)).join(' '))), new Promise((_, j) => setTimeout(() => j(new Error('cmd 170s limit')), 170000))]);
          out = log.join('\n') + (ret === undefined ? '' : '\n' + (typeof ret === 'string' ? ret : JSON.stringify(ret, null, 1)));
        } catch (e) { out = log.join('\n') + '\nERROR ' + String(e.stack).slice(0, 900); await h.shot('err').catch(() => {}); }
        let s; try { s = await h.sum(); } catch (e) { s = { sumError: e.message }; }
        writeFileSync(S + '/repl/out/' + f + '.txt', out + '\n--- ' + JSON.stringify(s, null, 1) + ' ' + (Date.now() - t) + 'ms');
      }
      return { observation: 'walk over', expected: {}, database: {}, downstream: {} };
    } }],
};
