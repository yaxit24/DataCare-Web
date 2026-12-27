import assert from 'node:assert/strict';
import { test } from 'node:test';
import { main, parseArguments } from '../load.mjs';

const MARK = 'ZZMARKER';
const local = (role) => `postgresql://${role}:${MARK}@127.0.0.1:5433/datacare`;
const env = { MIGRATE_DATABASE_URL: local('owner'), DATABASE_URL: local('app') };

async function run(args, environment = env) {
  const printed = { out: '', err: '' };
  let opened = 0;
  const code = await main(args, environment, {
    open: async () => {
      opened += 1;
      throw new Error(MARK);
    },
    out: (text) => (printed.out += text),
    err: (text) => (printed.err += text),
  });
  assert.ok(!`${printed.out}${printed.err}`.includes(MARK));
  return { code, opened, ...printed };
}

test('only a trial tenant on this machine is ever opened', async () => {
  const blocked = [
    [['load', '--from=x', '--tenant=shop'], env],
    [['load', '--from=x', '--tenant=trial-'], env],
    [['clear', '--tenant=SHOP'], env],
    [
      ['load', '--from=x', '--tenant=trial-a'],
      { ...env, DATABASE_URL: `postgresql://a:${MARK}@db.example.com/x` },
    ],
    [
      ['clear', '--tenant=trial-a'],
      { ...env, MIGRATE_DATABASE_URL: 'postgresql://a:b@10.0.0.5/x' },
    ],
  ];
  for (const [args, environment] of blocked) {
    const { code, opened, err } = await run(args, environment);
    assert.deepEqual([code, opened], [1, 0], args.join(' '));
    assert.match(err, /^target-not-a-trial: .*production-cutover-load/);
  }
  assert.match((await run(['clear', '--tenant=trial-a'], {})).err, /^target-not-named: /);
  const { opened, err } = await run(['clear', '--tenant=trial-a']);
  assert.equal(opened, 1);
  assert.match(err, /^unexpected: /);
});

test('the arguments are checked and never repeated', () => {
  const refuse = (args, code) => assert.throws(() => parseArguments(args), { code });
  refuse([], 'load-usage');
  refuse(['load', '--tenant=trial-a'], 'load-usage');
  refuse(['clear', '--tenant=trial-a', '--from=x'], 'load-usage');
  refuse(['load', '--from=x', '--tenant=trial-a', '--force'], 'argument-not-allowed');
});
