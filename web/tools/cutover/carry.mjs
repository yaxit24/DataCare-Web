#!/usr/bin/env node
/**
 * `cutover carry` (WP-53, R9 of orchestration/work/WP-53/cutover-design.md): did the shop's year begin with what the
 * year before ended with? It reads two folders of `figures` and no database.
 *
 *   node tools/cutover/carry.mjs carry --previous=<figures of last year> --live=<figures of this year>
 *     --local-dir=<new folder outside any repository>
 *
 *  - It checks the shop's own Balance TrFr, not the move: a difference is told to the shop and stops nothing. Mostly a
 *    voucher of the old year was changed after the carry, or an opening was typed by hand.
 *  - Balances: BtmSchm.cs:2699-2724 (only accounts of main groups 1 and 2). Untagged items: :2887. Tags: :2281.
 *  - Printed: totals only. Accounts, items and tags are named in the local folder.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFigures } from './compare.mjs';

import { prepareLocalDirectory } from './inventory.mjs';
import { assertTotalsOnly, InventoryError } from './safe-output.mjs';
import { add, difference, rowsOf, units } from './screens.mjs';

const RESULT_FILE = 'LOCAL-ONLY-carry.json';
const NEEDED = [
  ...['ledgerPerAccount', 'stockPerItem', 'tagsInStock'],
  ...['openingBalances', 'openingStock', 'tagsSeen', 'accountGroups'],
];
const WORDS = [
  ...[
    'kind',
    'datacare.cutover-carry/1',
    'equal',
    'balances',
    'items',
    'tags',
    'closing',
    'opening',
  ],
  ...['different', 'notCarried', 'withoutAccount'],
];

/** One year each: a database with several cannot say which of them ended last. */
function onlyYear(desktop, names) {
  const years = new Set(
    names.flatMap((name) => rowsOf(desktop.figures, name).map(({ key }) => key[1])),
  );
  if (years.size > 1) throw new InventoryError('more-than-one-year');
  return [...years][0];
}

export function compareCarry(previous, live) {
  if (previous.coCode !== live.coCode) throw new InventoryError('figures-other-company');
  for (const name of NEEDED)
    if (!previous.figures?.[name] || !live.figures?.[name])
      throw new InventoryError('figures-not-complete');
  const [ended, begun] = [previous, live].map((one) =>
    onlyYear(one, ['ledgerPerAccount', 'stockPerItem', 'openingBalances', 'openingStock']),
  );
  if (ended && begun && ended >= begun) throw new InventoryError('years-not-in-order');

  const groups = new Map(rowsOf(previous.figures, 'accountGroups').map(({ key }) => key));
  const [closing, opening] = [new Map(), new Map()];
  const [notCarried, withoutAccount] = [new Map(), new Map()];
  for (const { key, sums } of rowsOf(previous.figures, 'ledgerPerAccount')) {
    const [lc, , account, metal, sign] = key;
    const fine = sign === '+' ? units(sums[2]) : -units(sums[2]);
    const group = groups.get(account);
    const list = group === undefined ? withoutAccount : group < '3' ? closing : notCarried;
    add(list, 'all', JSON.stringify([lc, account]), [
      units(sums[1]) - units(sums[0]),
      metal === 'G' ? fine : 0n,
      metal === 'S' ? fine : 0n,
    ]);
  }
  for (const { key, sums } of rowsOf(live.figures, 'openingBalances')) {
    const [lc, , account, ...signs] = key;
    add(
      opening,
      'all',
      JSON.stringify([lc, account]),
      signs.map((sign, i) => (sign === 'C' ? units(sums[i]) : -units(sums[i]))),
    );
  }
  const [closingStock, openingStock] = [new Map(), new Map()];
  for (const { key, sums } of rowsOf(previous.figures, 'stockPerItem'))
    if (key[4] === 'N')
      add(closingStock, 'all', JSON.stringify([key[0], key[2]]), sums.slice(0, 3).map(units));
  for (const { key, sums } of rowsOf(live.figures, 'openingStock'))
    add(openingStock, 'all', JSON.stringify([key[0], key[2]]), sums.map(units));
  // A tag of the live year may be new; one that was in stock at the end must be known to it.
  const seen = new Set(rowsOf(live.figures, 'tagsSeen').map(({ key }) => JSON.stringify(key)));
  const closingTags = rowsOf(previous.figures, 'tagsInStock').map(({ key }) =>
    JSON.stringify([key[0], key[1], key[3]]),
  );
  const lost = closingTags.filter((tag) => !seen.has(tag));

  const of = (map) => map.get('all') ?? new Map();
  const open = (map) => [...of(map)].filter(([, amounts]) => amounts.some((value) => value !== 0n));
  const against = (a, b) => {
    const { totals, examples } = difference(of(a), of(b), Infinity);
    return {
      totals: { closing: open(a).length, opening: open(b).length, different: totals.different },
      examples: examples.map(({ key, desktop, web }) => ({
        key: JSON.parse(key),
        closing: desktop,
        opening: web,
      })),
    };
  };
  const [balances, items] = [against(closing, opening), against(closingStock, openingStock)];
  const report = {
    kind: 'datacare.cutover-carry/1',
    equal:
      !balances.totals.different &&
      !items.totals.different &&
      !lost.length &&
      !open(withoutAccount).length,
    // Income and expense begin at zero; a code without an account is left behind by the desktop without a word.
    balances: {
      ...balances.totals,
      notCarried: open(notCarried).length,
      withoutAccount: open(withoutAccount).length,
    },
    items: items.totals,
    tags: { closing: closingTags.length, different: lost.length },
  };
  assertTotalsOnly(report, new Set(WORDS));
  return {
    report,
    local: {
      balances: balances.examples,
      withoutAccount: difference(new Map(open(withoutAccount)), new Map(), Infinity).examples.map(
        ({ key, desktop }) => ({ key: JSON.parse(key), closing: desktop }),
      ),
      items: items.examples,
      tags: lost.map((tag) => JSON.parse(tag)),
    },
  };
}

export function parseArguments(args) {
  if (args[0] !== 'carry') throw new InventoryError('carry-usage');
  const options = {};
  for (const argument of args.slice(1)) {
    const [, name, value] = argument.match(/^--(previous|live|local-dir)=(.+)$/s) ?? [];
    if (!name || options[name] !== undefined) throw new InventoryError('argument-not-allowed');
    options[name] = value.trim();
  }
  if (!['previous', 'live', 'local-dir'].every((name) => options[name]))
    throw new InventoryError('carry-usage');
  return options;
}

/** 0: carried exactly; 2: something was not; 1: stopped by an error. */
export function main(args, { out, err }) {
  try {
    const options = parseArguments(args);
    const [previous, live] = [readFigures(options.previous), readFigures(options.live)];
    const { report, local } = compareCarry(previous, live);
    const write = prepareLocalDirectory(
      resolve(options['local-dir']),
      (name) => name === RESULT_FILE,
    );
    write(RESULT_FILE, `${JSON.stringify(local, null, 1)}\n`);
    out(`${JSON.stringify(report, null, 1)}\n`);
    err(
      report.equal
        ? 'Carried exactly.\n'
        : 'Not carried exactly: the local folder names what differs.\n',
    );
    return report.equal ? 0 : 2;
  } catch (error) {
    err(
      `${(error instanceof InventoryError ? error : new InventoryError('unexpected')).message}\n`,
    );
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = main(process.argv.slice(2), {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  });
