/**
 * The step between the extraction and the load (WP-53 slice S3): reads the extraction's files, checks every value against
 * the web's schema, and hands over each row as the web stores it. Section 2.3 of orchestration/work/WP-53/cutover-design.md.
 *
 *  - Two readings: the first checks everything and collects the shop's own spelling of its codes, the second converts.
 *  - Whatever cannot be stored as it is, is counted under a name and stops the run; nothing is cut, dropped or guessed.
 *  - SQL Server takes "a01", "A01" and "A01 " for one code, Postgres for three. A code in a voucher is therefore written
 *    the way its master spells it, and those are counted.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { format, plain, toNumeric } from './decimal.mjs';
import { InventoryError } from './safe-output.mjs';

/** Where a code is defined, and the columns that hold it besides the one of the same name. */
const CODES = [
  { table: 'AC_MAST', column: 'AC_CODE', alias: /_AC_CODE$/ },
  { table: 'ITEM_MAST', column: 'IT_CODE', alias: /_IT_CODE$/ },
  { table: 'EMP_MAST', column: 'EMP_CODE', alias: /_EMP_CODE$/ },
  { table: 'TAX_MAST', column: 'TAX_CODE', alias: /^(HM_TAX|TCS|TDS)_CODE$/ },
  { table: 'AC_GROUP', column: 'AC_GR', alias: null },
  { table: 'GROUP_MAST', column: 'GR_CODE', alias: null },
  { table: 'LBR_MAST', column: 'LBR_CODE', alias: null },
  { table: 'PRODUCT_MAST', column: 'PR_CODE', alias: null },
  { table: 'DM_MAST', column: 'DM_CODE', alias: null },
  { table: 'STATE_MAST', column: 'STATE_CODE', alias: /_STATE_CODE$/ },
  { table: 'TABLE_MAST', column: 'TABLE_CODE', alias: /^(\w+_)?TBL_CODE$/ },
  { table: 'BAR_DETL', column: 'TAG_NO', alias: null },
];
const codeOf = (column) =>
  CODES.find((code) => code.column === column || code.alias?.test(column)) ?? null;

/**
 * Dates the web keeps as text. The Party and Address screens show and save dd/mm/yyyy (masters/partyMaster.ts,
 * masters/addressMaster.ts); every other reader casts the text to a date and writes yyyy-mm-dd.
 */
const DAY_FIRST = {
  AC_MAST: ['BR_DATE', 'AN_DATE', 'LAST_DATE', 'LAST_VISIT'],
  ADD_MAST: ['BR_DATE', 'AN_DATE'],
};

/**
 * Desktop columns the web does without, by name (`*` is any table). With `only`, just these values: they are what the
 * desktop's own update puts there and say nothing. Any other value stops the run as `noWebHome`.
 */
const LEFT_OUT = {
  // Set for the transfer between branches, which Lite does not have.
  '*.RE_TRFR': {},
  // The zoom of the desktop's print preview (MS_OPNCOMP.cs:1029).
  'CO_SET_NEW.PRINT_ZOOM': {},
  // Which report files the desktop prints with; the web follows "O" (MS_OPNCOMP.cs:1283-1285).
  'CO_SET_NEW.CRYSTAL_RPT': { only: ['O'] },
  // "Y" asks the next login to empty the company (MS_COMPANY.cs:6116, :6162).
  'CO_MAST.RTGS_TYPE': { only: ['N'] },
  // Written by TR_SL_PR_ITEM only, not a Lite form; TR_PURC leaves the defaults (MS_UPDATE.cs:31738, :6588).
  'PR_DETL.RATE_WITH': { only: ['F'] },
  'PR_DETL.TAX_CODE': { only: ['00'] },
};
const isLeftOut = (table, name, value) => {
  const rule = LEFT_OUT[`${table}.${name}`] ?? LEFT_OUT[`*.${name}`];
  return Boolean(rule) && (!rule.only || rule.only.includes(trimBlanks(value)));
};

const isText = (type) => /char$|text$/.test(type);
const isNumber = (type) => /int$|^(bit|float|real|decimal|numeric|(small)?money)$/.test(type);
const isDate = (type) => /^(date|(small)?datetime2?)$/.test(type);
const normal = (text) => text.trimEnd().toUpperCase();
/** SQL Server ignores trailing blanks only, not tabs or line ends. */
const trimBlanks = (text) => text.replace(/ +$/, '');

/** Opens a folder of the extractor. `rows(table)` reads the files again each time and checks their SHA-256. */
export function openExtract(directory) {
  let index;
  try {
    index = JSON.parse(readFileSync(resolve(directory, 'extract.json'), 'utf8'));
  } catch {
    throw new InventoryError('extract-not-complete');
  }
  if (index.kind !== 'datacare.cutover-extract/1' || index.complete !== true)
    throw new InventoryError('extract-not-complete');
  return {
    coCode: index.coCode,
    tables: index.extracted,
    *rows(table) {
      const { rows, chunks } = index.extracted[table];
      let read = 0;
      for (const { file, sha256 } of chunks) {
        let text;
        try {
          if (!/^\w+\.\d+\.ndjson\.gz$/.test(file)) throw new Error();
          text = gunzipSync(readFileSync(resolve(directory, file))).toString('utf8');
        } catch {
          throw new InventoryError('extract-damaged', { table });
        }
        if (createHash('sha256').update(text).digest('hex') !== sha256)
          throw new InventoryError('extract-damaged', { table });
        for (const line of text.split('\n')) {
          if (!line) continue;
          read += 1;
          yield JSON.parse(line);
        }
      }
      if (read !== rows) throw new InventoryError('extract-damaged', { table });
    },
  };
}

function dateText(value, { table, column, target }) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}:\d{2}(?:\.\d+)?))?$/.exec(value);
  if (!match) throw new InventoryError('value-not-readable', { table });
  const [, year, month, day, time = '00:00:00'] = match;
  const date = `${year}-${month}-${day}`;
  const midnight = /^00:00:00(\.0+)?$/.test(time);
  const problems = date === '1900-01-01' ? ['firstOf1900'] : [];
  if (target.type === 'String') {
    if (DAY_FIRST[table]?.includes(column)) {
      if (!midnight) problems.push('timeLost');
      return { text: `${day}/${month}/${year}`, problems };
    }
    return { text: midnight ? date : `${date} ${time}`, problems };
  }
  if (target.native === 'Date') {
    if (!midnight) problems.push('timeLost');
    return { text: date, problems };
  }
  // The shop's wall clock. A column with a time zone needs to be told that it is Indian time.
  return { text: `${date} ${time}${target.native === 'Timestamptz' ? '+05:30' : ''}`, problems };
}

/** Converts one value that is not NULL. `problems` are names of counters; `effect` is a rounding's, times 10^10. */
export function convertValue(value, context) {
  const { type, target, table, code, spelling, key } = context;
  if (isText(type)) {
    let text = value;
    const problems = [];
    if (code || key) {
      text = trimBlanks(value);
      if (text !== value) problems.push('trimmed');
      const own = code && spelling?.get(normal(text));
      if (own !== undefined && own !== null && own !== text) {
        text = own;
        problems.push('respelled');
      }
    }
    if (text.includes('\0')) problems.push('zeroByte');
    if (target.type !== 'String') throw new InventoryError('value-not-readable', { table });
    if (target.width && [...text].length > target.width) problems.push('tooLong');
    return { text, problems };
  }
  if (isDate(type)) return dateText(value, context);
  if (/^(var)?binary$|^image$/.test(type)) return { text: `\\x${value}`, problems: [] };
  if (!isNumber(type)) throw new InventoryError('value-not-readable', { table });
  if (target.type === 'Float') {
    toNumeric(value, null); // Only to be sure that it is a number; a double is loaded as its 17 digits.
    return { text: value.trim(), problems: [] };
  }
  if (target.type === 'Decimal' || target.type === 'Int') {
    const scale = target.type === 'Int' ? 0 : target.scale;
    const { text, changed, effect } = toNumeric(value, scale);
    const problems = changed ? ['rounded'] : [];
    const whole = text.replace(/^-/, '').split('.')[0].replace(/^0+/, '');
    const room = target.type === 'Int' ? 9 : (target.precision ?? 38) - (scale ?? 10);
    if (whole.length > room) problems.push('tooLarge');
    return { text, problems, effect: changed ? effect : 0n };
  }
  if (target.type === 'String') return { text: toNumeric(value, null).text, problems: [] };
  throw new InventoryError('value-not-readable', { table });
}

/** What each column of a table becomes. Columns without a home are kept apart: they may hold nothing. */
function planTable(table, extracted, entry, web) {
  const keyColumns = new Set([...entry.keys, ...(entry.webUnique ?? []).flat()]);
  const columns = [];
  const homeless = [];
  extracted.columns.forEach(({ name, type, secret }, index) => {
    const target = web.columns[name];
    if (!target) {
      if (!secret) homeless.push({ name, type, index });
    } else
      columns.push({
        ...{ index, name, column: name, table, type, target, secret: Boolean(secret) },
        key: keyColumns.has(name),
        code: isText(type) ? codeOf(name) : null,
      });
  });
  return { columns, homeless };
}

const says = (type, value) =>
  value !== null &&
  (isText(type)
    ? trimBlanks(value) !== ''
    : !isNumber(type) || toNumeric(value, null).text !== '0');

/** The shop's spelling per code: the first one of the table that defines it. */
function collectSpellings(extract) {
  const spellings = new Map();
  for (const code of CODES) {
    const spelling = new Map();
    const extracted = extract.tables[code.table];
    const index = extracted?.columns.findIndex(({ name }) => name === code.column) ?? -1;
    if (index >= 0)
      for (const row of extract.rows(code.table)) {
        const text = row[index] === null ? '' : trimBlanks(row[index]);
        if (text && !spelling.has(normal(text))) spelling.set(normal(text), text);
      }
    spellings.set(code, spelling);
  }
  return spellings;
}

/** Counters that stop the run; the others are told and go on. */
const STOPS = [
  'zeroByte',
  'tooLong',
  'tooLarge',
  'timeLost',
  'missing',
  'noWebHome',
  'duplicateKeys',
];

/**
 * Checks a whole extraction. `report` holds totals and known names only; `local` names the accounts a rounding touches and
 * stays on the machine. `rows(table)` yields objects { column: text or null } and may be used only when `report.ready`.
 */
export function prepare(extract, { entries, web }, { acceptRounding = false } = {}) {
  const spellings = collectSpellings(extract);
  const plans = new Map();
  const tables = {};
  const perAccount = {};
  for (const [table, extracted] of Object.entries(extract.tables)) {
    const entry = entries.get(table);
    if (!entry?.disposition.startsWith('carry') || !web[table])
      throw new InventoryError('extract-damaged');
    const plan = planTable(table, extracted, entry, web[table]);
    for (const column of plan.columns) column.spelling = spellings.get(column.code);
    plans.set(table, plan);
    const counters = {};
    const count = (what, column, n = 1) => {
      counters[what] ??= {};
      counters[what][column] = (counters[what][column] ?? 0) + n;
    };
    const effects = new Map();
    const place = new Map(plan.columns.map((column, i) => [column.name, i]));
    const uniques = [entry.keys, ...(entry.webUnique ?? [])]
      .filter((key) => key.length && key.every((name) => place.has(name)))
      .map((key) => ({ key: key.map((name) => place.get(name)), seen: new Set() }));
    const account = place.get('AC_CODE');
    for (const row of extract.rows(table)) {
      for (const { name, type, index } of plan.homeless)
        if (says(type, row[index]))
          count(isLeftOut(table, name, row[index]) ? 'leftOut' : 'noWebHome', name);
      const values = plan.columns.map((column) => {
        const value = row[column.index];
        if (value === null) {
          if (column.target.required) count('missing', column.name);
          return null;
        }
        const { text, problems, effect } = convertValue(value, column);
        for (const problem of problems) count(problem, column.name);
        if (effect) {
          const sum = effects.get(column.name) ?? { net: 0n, largest: 0n };
          sum.net += effect;
          const size = effect < 0n ? -effect : effect;
          if (size > sum.largest) sum.largest = size;
          effects.set(column.name, sum);
        }
        return { text, effect };
      });
      if (account !== undefined)
        values.forEach((value, i) => {
          if (!value?.effect) return;
          const code = values[account]?.text ?? '';
          const sums = ((perAccount[table] ??= {})[code] ??= {});
          const name = plan.columns[i].name;
          sums[name] = (sums[name] ?? 0n) + value.effect;
        });
      for (const { key, seen } of uniques) {
        if (key.some((i) => values[i] === null)) continue;
        const text = key.map((i) => normal(values[i].text)).join('\u0001');
        if (seen.has(text)) count('duplicateKeys', plan.columns[key.at(-1)].name);
        seen.add(text);
      }
    }
    // A column the web requires and the desktop does not have, without a default to stand in.
    for (const [name, target] of Object.entries(web[table].columns))
      if (target.required && !target.hasDefault && !place.has(name) && extracted.rows)
        if (name !== 'tenant_id' && name !== 'row_id') count('missing', name, extracted.rows);
    if (counters.rounded)
      counters.rounded = Object.fromEntries(
        Object.entries(counters.rounded).map(([name, rows]) => {
          const { net, largest } = effects.get(name);
          return [
            name,
            {
              rows,
              netMillionths: Number(net / 10_000n),
              largestMillionths: Number(largest / 10_000n),
            },
          ];
        }),
      );
    tables[table] = { rows: extracted.rows, ...counters };
  }
  const has = (what) => Object.values(tables).some((counters) => counters[what]);
  const stops = STOPS.filter(has);
  if (has('rounded') && !acceptRounding) stops.push('rounded');
  const all = Object.values(tables);
  const report = {
    kind: 'datacare.cutover-check/1',
    ready: stops.length === 0,
    stops,
    tables: all.length,
    rows: all.reduce((sum, { rows }) => sum + rows, 0),
    findings: Object.fromEntries(
      Object.entries(tables).filter(([, counters]) => Object.keys(counters).length > 1),
    ),
  };
  const local = Object.fromEntries(
    Object.entries(perAccount).map(([table, accounts]) => [
      table,
      Object.fromEntries(
        Object.entries(accounts).map(([code, sums]) => [
          code,
          Object.fromEntries(
            Object.entries(sums).map(([name, sum]) => [name, plain(format(sum, 10))]),
          ),
        ]),
      ),
    ]),
  );
  return {
    report,
    local,
    columns: (table) =>
      plans
        .get(table)
        .columns.filter(({ secret }) => !secret)
        .map(({ name }) => name),
    *rows(table) {
      if (!report.ready) throw new InventoryError('unexpected');
      for (const row of extract.rows(table))
        yield Object.fromEntries(
          plans
            .get(table)
            .columns.filter(({ secret }) => !secret)
            .map((column) => {
              const value = row[column.index];
              return [column.name, value === null ? null : convertValue(value, column).text];
            }),
        );
    },
  };
}
