/** Checks the ownership manifest (WP-53 slice S1) against the schemas it describes. Returns every problem found. */
import { compareTable } from './schemas.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byKey = (object) => Object.fromEntries(Object.entries(object ?? {}).sort());
const FAMILIES = ['master', 'voucher', 'derived', 'opening'];
const SECRET_NAME = /(PWD|PASSW|SECRET|TOKEN|API_?KEY|MAIL_API|WAPP_API(_ID)?$|CLIENT_ID)/;

export function manifestProblems(manifest, { baseline, updates, web }) {
  const problems = [];
  const names = manifest.tables.map((entry) => entry.table);
  const entries = new Map(manifest.tables.map((entry) => [entry.table, entry]));
  for (const name of new Set(names.filter((n, i) => names.indexOf(n) !== i)))
    problems.push(`${name}: listed more than once`);
  const expected = new Set([
    ...Object.keys(baseline),
    ...Object.keys(updates).filter((name) => !name.includes(':')),
    ...manifest.nextMainTables,
  ]);
  for (const name of expected)
    if (!entries.has(name)) problems.push(`${name}: not in the manifest`);
  for (const name of entries.keys())
    if (!expected.has(name)) problems.push(`${name}: not a desktop table`);

  for (const entry of entries.values()) {
    const fail = (text) => problems.push(`${entry.table}: ${text}`);
    const carried = entry.disposition.startsWith('carry');
    if (!manifest.dispositions[entry.disposition]) fail('unknown disposition');
    if (carried !== FAMILIES.includes(entry.family)) fail('a carried table needs a family');
    const target = web[entry.table];
    if (!target) {
      fail('no such table in the web schema');
      continue;
    }
    const inNextMain = manifest.nextMainTables.includes(entry.table);
    if ((entry.sourceDatabase === 'main') !== inNextMain) fail('wrong source database');
    if (inNextMain !== (entry.nextMainSchema === 'awaiting-s0-capture'))
      fail('NextMain columns must be marked as awaiting the S0 capture');
    const source = baseline[entry.table];
    const added = updates[entry.table] ?? {};
    const known = { ...source?.columns, ...added };
    for (const name of [...entry.scope, ...entry.keys])
      if (source && !known[name]) fail(`${name} is not a desktop column`);
    if (!same(entry.keys, source?.primaryKey ?? []))
      fail('keys differ from the desktop primary key');
    for (const name of Object.keys(known))
      if (SECRET_NAME.test(name) && !entry.secretColumns?.includes(name))
        fail(`${name} looks like a credential and is not in secretColumns`);
    if (entry.disposition === 'must-be-empty' && !same(entry.validators, ['zero-rows']))
      fail('must-be-empty needs the zero-rows validator');
    // USER_SET, MENU_DATA, TILE_DATA and AC_MAST_SRNO: nothing to compare until NextMain is captured.
    if (!source && inNextMain) continue;
    const facts = compareTable(source ?? { columns: {}, primaryKey: [] }, added, target);
    const check = (field, actual) => {
      if (!same(entry[field] ?? (Array.isArray(actual) ? [] : {}), actual))
        fail(`${field} is stale; the schemas now give ${JSON.stringify(actual)}`);
    };
    if (!same(byKey(entry.typeChanges), byKey(facts.typeChanges)))
      fail(`typeChanges is stale; the schemas now give ${JSON.stringify(facts.typeChanges)}`);
    if (!same(byKey(entry.narrower), byKey(facts.narrower)))
      fail(`narrower is stale; the schemas now give ${JSON.stringify(facts.narrower)}`);
    check('noWebHome', facts.noWebHome);
    check('webUnique', facts.webUnique);
    if (carried) check('webOnly', facts.webOnly);
    for (const name of carried ? facts.webOnly : [])
      if (target.columns[name].required && !target.columns[name].hasDefault)
        fail(`web-only column ${name} is required and has no default`);
  }
  return problems;
}
