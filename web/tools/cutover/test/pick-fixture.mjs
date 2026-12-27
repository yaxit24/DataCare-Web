#!/usr/bin/env node
/**
 * WP-53 S8: a small test shop out of an extraction of the comparison lab, for the continuation tests.
 *
 *   node tools/cutover/test/pick-fixture.mjs <extraction folder> <picks.json> <out.json>
 *
 * picks.json: { "year": "2023-2024", "vouchers": ["026/00012"], "tags": ["GR00001"] }
 * Only for a shop with made-up data. The result is committed, so contact fields are emptied and the names of parties,
 * employees and logins are replaced; the command prints the remaining free text for a last look by a person.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openExtract } from '../transform.mjs';
import { webRoot } from '../schemas.mjs';

/** The shop's settings and lists, taken whole. */
const WHOLE = [
  ...[
    'CO_MAST',
    'LOCT_MAST',
    'YEAR_MAST',
    'CO_SET',
    'CO_SET_NEW',
    'LOGIN_MAST',
    'USER_MAST',
    'EMP_MAST',
  ],
  ...[
    'BOOK_DATA',
    'BOOK_DETL',
    'BOOK_IDTL',
    'AC_GROUP',
    'BAL_GR',
    'GROUP_MAST',
    'PRODUCT_MAST',
    'ITEM_MAST',
  ],
  ...['TAX_MAST', 'STATE_MAST', 'TABLE_MAST', 'TOUCH_MAST', 'LBR_MAST', 'RATE_MAST', 'PRINT_MAST'],
];
const CONTACT =
  /^((AC|CO|LC)_(ADD\d|PIN|PHONE2?|MOBILE2?|E?MAIL|PERSON|AREA|CITY|GST_?NO|PAN_?NO|CSTNO|ADHAR_NO|REF_NAME)|ADD\d|CITY|MOBILE(_NO)?|MEMB_EMAIL|NOMINEE_NAME|PASSPORT_NO|BIRTH_DATE|(L_)?BR_DATE|AN_DATE|CARD_NO|UPI_ID|E_LOGIN\w*|CO_LEGAL_NAME|FAN_CO_NAME|GSP_NAME|URL_NAME|HTTP_NAME|MAIL_API|BANK_(AREA|AC_NO|RTGS_NO|DETL)|CHQ_NO|\w*_PATH|REF_CUST|REF_NAME|DHRN_LIC_NO)$/;
const FREE_TEXT = /NAME|DESC|REMARK|NARR|PERSON|_USER|CUST/;
const isDate = (type) => /date|time/.test(type);
const same = (value) =>
  String(value ?? '')
    .trim()
    .toUpperCase();

const templateAccounts = () =>
  new Set(
    JSON.parse(
      readFileSync(
        resolve(webRoot, 'apps/api/test/fixtures/desktop-template/AC_MAST.json'),
        'utf8',
      ),
    ).map((account) => same(account.AC_CODE)),
  );

/** `tables` = { NAME: { columns: { X: 'varchar' }, rows: [[...]] } }, as test/extraction.mjs writes it. */
export function pickFixture(
  extract,
  { year, vouchers, tags = [] },
  ownAccounts = templateAccounts(),
) {
  const [bills, wantedTags] = [new Set(vouchers.map(same)), new Set(tags.map(same))];
  const found = new Set();
  const tables = {};
  const at = (names, row, name) => {
    const index = names.indexOf(name);
    return index < 0 ? undefined : row[index];
  };
  const take = (table, wanted) => {
    const { columns } = extract.tables[table];
    const names = columns.map(({ name }) => name);
    const rows = [...extract.rows(table)].filter((row) => wanted((name) => at(names, row, name)));
    if (!rows.length) return;
    tables[table] = {
      columns: Object.fromEntries(columns.map(({ name, type }) => [name, type])),
      rows,
      ...(columns.some(({ secret }) => secret)
        ? { secret: columns.filter(({ secret }) => secret).map(({ name }) => name) }
        : {}),
    };
  };
  for (const table of Object.keys(extract.tables)) {
    if (WHOLE.includes(table)) take(table, () => true);
    else if (table !== 'AC_MAST')
      take(table, (cell) => {
        if (cell('CO_YEAR') !== undefined && same(cell('CO_YEAR')) !== same(year)) return false;
        const bill = `${same(cell('CO_BOOK'))}/${same(cell('VCH_NO'))}`;
        if (cell('VCH_NO') !== undefined && bills.has(bill)) {
          found.add(bill);
          return true;
        }
        return Boolean(same(cell('TAG_NO'))) && wantedTags.has(same(cell('TAG_NO')));
      });
  }
  const missing = [...bills].filter((bill) => !found.has(bill));
  if (missing.length) throw new Error(`not in the extraction: ${missing.join(', ')}`);

  // The parties the picked rows name, and the desktop's own accounts.
  const accounts = new Set(ownAccounts);
  for (const { columns, rows } of Object.values(tables))
    Object.keys(columns).forEach((name, i) => {
      if (name.includes('AC_CODE')) for (const row of rows) accounts.add(same(row[i]));
    });
  take('AC_MAST', (cell) => accounts.has(same(cell('AC_CODE'))));

  // Names first, while the lists still have them; then the contact fields.
  const names = new Map();
  const rename = (table, column, to, keep = () => false) => {
    const source = tables[table];
    if (!source) return;
    const all = Object.keys(source.columns);
    for (const row of source.rows) {
      const name = same(at(all, row, column));
      if (name && !names.has(name) && !keep((other) => at(all, row, other)))
        names.set(name, `${to} ${names.size + 1}`);
    }
  };
  rename('AC_MAST', 'AC_NAME', 'PARTY', (cell) => ownAccounts.has(same(cell('AC_CODE'))));
  rename('EMP_MAST', 'EMP_NAME', 'STAFF');
  rename('LOGIN_MAST', 'LOGIN_NAME', 'USER');
  rename('CO_MAST', 'CO_NAME', 'SHOP');
  rename('LOCT_MAST', 'LC_NAME', 'SHOP');
  const longest = [...names].sort(([a], [b]) => b.length - a.length);
  const text = {};
  for (const [table, { columns, rows }] of Object.entries(tables)) {
    const list = Object.entries(columns);
    for (const row of rows)
      list.forEach(([name, type], i) => {
        if (typeof row[i] !== 'string' || !row[i].trim()) return;
        if (CONTACT.test(name)) row[i] = isDate(type) ? null : '';
        else if (/char|text/.test(type)) {
          const whole = names.get(same(row[i]));
          if (whole) row[i] = whole;
          else if (FREE_TEXT.test(name))
            for (const [from, to] of longest)
              if (from.length > 3 && row[i].toUpperCase().includes(from))
                row[i] = row[i].toUpperCase().replaceAll(from, to);
          if (FREE_TEXT.test(name) && !WHOLE.includes(table))
            (text[`${table}.${name}`] ??= new Set()).add(row[i]);
        }
      });
  }
  return { tables, text };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, picks, out] = process.argv.slice(2);
  if (!out) throw new Error('usage: pick-fixture.mjs <extraction folder> <picks.json> <out.json>');
  const { tables, text } = pickFixture(
    openExtract(resolve(folder)),
    JSON.parse(readFileSync(resolve(picks), 'utf8')),
  );
  const body = Object.entries(tables).map(
    ([name, { rows, ...rest }]) =>
      `${JSON.stringify(name)}:{${JSON.stringify(rest).slice(1, -1)},"rows":[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]}`,
  );
  writeFileSync(resolve(out), `{\n${body.join(',\n')}\n}\n`);
  console.log(`${dirname(resolve(out))}: ${Object.keys(tables).length} tables`);
  for (const [name, { rows }] of Object.entries(tables)) console.log(`  ${name} ${rows.length}`);
  console.log('Free text that stays (read it, nothing personal may be left):');
  for (const [column, values] of Object.entries(text))
    console.log(`  ${column}: ${[...values].join(' | ')}`);
}
