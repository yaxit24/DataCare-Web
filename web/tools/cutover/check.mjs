#!/usr/bin/env node
/**
 * `cutover check` (WP-53 slice S3): says whether an extraction can be loaded into the web exactly as it is.
 *
 *   node tools/cutover/check.mjs check --from=<folder written by extract> [--accept-rounding]
 *
 * Reads files only. Prints totals and known names; `LOCAL-ONLY-rounding.json`, written into the same folder, says how much
 * a rounding moves each account and stays on this machine. Exit code 0: ready, 2: something stops it, 1: error.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadKnowledge } from './inventory.mjs';
import { assertTotalsOnly, InventoryError } from './safe-output.mjs';
import { openExtract, prepare } from './transform.mjs';

const WORDS = [
  ...['kind', 'datacare.cutover-check/1', 'ready', 'stops', 'tables', 'rows', 'findings'],
  ...[
    'trimmed',
    'respelled',
    'zeroByte',
    'tooLong',
    'tooLarge',
    'timeLost',
    'missing',
    'noWebHome',
  ],
  ...['duplicateKeys', 'firstOf1900', 'leftOut', 'rounded', 'netMillionths', 'largestMillionths'],
];

export function parseArguments(args) {
  if (args[0] !== 'check') throw new InventoryError('check-usage');
  const options = { acceptRounding: false };
  for (const argument of args.slice(1)) {
    const from = argument.match(/^--from=(.+)$/s)?.[1].trim();
    if (argument === '--accept-rounding') options.acceptRounding = true;
    else if (from && !options.from) options.from = resolve(from);
    else throw new InventoryError('argument-not-allowed');
  }
  if (!options.from) throw new InventoryError('check-usage');
  return options;
}

export function main(args, { out, err }) {
  try {
    const { from, acceptRounding } = parseArguments(args);
    const knowledge = loadKnowledge();
    const { report, local } = prepare(openExtract(from), knowledge, { acceptRounding });
    assertTotalsOnly(report, new Set([...knowledge.vocabulary, ...WORDS]));
    if (Object.keys(local).length)
      writeFileSync(
        resolve(from, 'LOCAL-ONLY-rounding.json'),
        `${JSON.stringify({ note: 'What rounding adds to each account.', tables: local }, null, 1)}\n`,
        { mode: 0o600 },
      );
    out(`${JSON.stringify(report, null, 1)}\n`);
    err(report.ready ? 'Ready to load.\n' : 'Not ready: see "stops" above. Nothing was changed.\n');
    return report.ready ? 0 : 2;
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
