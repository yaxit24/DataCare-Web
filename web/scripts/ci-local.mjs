#!/usr/bin/env node
/**
 * Local fast lane: the CI pipeline's test groups, in parallel on this machine (orchestration/CI.md).
 *
 *   node scripts/ci-local.mjs                       # everything: static gates, API shards, feature shards, journeys
 *   node scripts/ci-local.mjs --only api,features   # a subset of groups: static, api, features, journeys
 *   node scripts/ci-local.mjs --shards f2,f4        # only these feature shards (apps/web/test/features/shards.json)
 *   node scripts/ci-local.mjs --jobs 6              # parallel stacks (default: from free RAM and CPUs)
 *
 * Every database or browser task gets its own isolated Postgres project, ports (56000 + 10·slot, clear of the
 * work-package slots in orchestration/lite-finish/PORTS.md) and, for browser tasks, its own Next build folder
 * (NEXT_DIST_DIR=.next-<task>), because the web build fixes its API origin. It runs exactly the commands CI runs, so a
 * green local run predicts a green CI run; CI stays the record. Logs: test-results/ci-local/<task>.log.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, createWriteStream } from 'node:fs';
import { cpus, freemem, totalmem } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IS_WIN } from './proc.mjs';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(web, '..');
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = new Set((opt('only') ?? 'static,api,features,journeys').split(','));
const shardsFile = JSON.parse(
  readFileSync(resolve(web, 'apps/web/test/features/shards.json'), 'utf8'),
).shards;
const featureShards = (opt('shards') ?? Object.keys(shardsFile).join(',')).split(',');
const apiShards = Number(opt('api-shards') ?? 3);
const GB = 1024 ** 3;
// About 1.5 GB per stack (Postgres container, API, Next server, Chromium); keep 3 GB for the system and editors.
const jobs = Number(
  opt('jobs') ??
    Math.max(
      1,
      Math.min(cpus().length - 1, Math.floor((Math.min(freemem(), totalmem()) / GB - 3) / 1.5)),
    ),
);
const logDir = resolve(web, 'test-results/ci-local');
mkdirSync(logDir, { recursive: true });

/** Run a shell command (POSIX syntax via bash on Windows too), appending to the task log; resolves to the exit code. */
function sh(cmd, env, log) {
  return new Promise((done) => {
    log.write(`\n$ ${cmd}\n`);
    const child = spawn(cmd, {
      cwd: web,
      env: { ...process.env, ...env },
      shell: IS_WIN ? 'bash' : true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    child.on('exit', (code) => done(code ?? 1));
    child.on('error', () => done(127));
  });
}

let nextSlot = 0;
function slotEnv(name) {
  const base = 56000 + 10 * nextSlot++;
  return {
    PARITY_TEST_PORT: String(base),
    PARITY_API_PORT: String(base + 1),
    PARITY_WEB_PORT: String(base + 2),
    PARITY_TEST_PROJECT: `cil-${name}`,
  };
}
const env = (o) =>
  Object.entries(o)
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');

const tasks = [];
if (only.has('static'))
  tasks.push({
    name: 'static',
    steps: () => [
      'pnpm lint',
      'pnpm typecheck:tests',
      'pnpm format:check',
      'node scripts/check-size-budget.mjs',
      'node scripts/check-kernel-conformance.mjs',
      'pnpm docs:refs',
      'pnpm register:check',
      'pnpm cutover:test',
      'node scripts/generate-edition-table.mjs --check',
      `cd "${repo}" && ${IS_WIN ? 'python' : 'python3'} docs/tools/docs_check.py`,
      `cd "${repo}" && ${IS_WIN ? 'python' : 'python3'} docs/master-parity-plan-2026-09-29/validate_plan.py`,
      'node scripts/check-browser-test-coverage.mjs --base origin/main --head HEAD',
    ],
  });
if (only.has('api'))
  for (let i = 1; i <= apiShards; i++)
    tasks.push({
      name: `api-${i}`,
      steps: (s) => [
        `${env(s)} RUN_DB_SECURITY_TESTS=1 RUN_DB_INTEGRITY_TESTS=1 node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run --shard=${i}/${apiShards}`,
      ],
    });
// Builds share files in the app folder (next-env.d.ts, the TypeScript build info), so they take turns; tests run
// in parallel. A step marked { build } waits for the build lock.
const browserBuild = (s, name) => ({
  build: true,
  cmd: `NEXT_DIST_DIR=.next-${name} API_ORIGIN=http://127.0.0.1:${s.PARITY_API_PORT} pnpm --filter @datacare/web build`,
});
let buildLock = Promise.resolve();
const PRESERVE = ['apps/web/tsconfig.json', 'apps/web/next-env.d.ts'].map((f) => resolve(web, f));
if (only.has('features'))
  for (const shard of featureShards)
    tasks.push({
      name: `features-${shard}`,
      steps: (s) => [
        browserBuild(s, shard),
        `${env(s)} NEXT_DIST_DIR=.next-${shard} FEATURE_E2E_SHARD=${shard} node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs`,
      ],
    });
if (only.has('journeys'))
  tasks.push({
    name: 'journeys',
    steps: (s) => [
      browserBuild(s, 'journeys'),
      ...[
        'apps/web/test/parity.real-stack.mjs',
        'apps/web/test/session-context.real-stack.additive.mjs',
        'apps/web/test/labour-preview-lifecycle.real-stack.mjs',
        'apps/web/test/edition.real-stack.mjs',
        'apps/web/test/features/run-surface.mjs',
      ].map(
        (t) =>
          `${env(s)} NEXT_DIST_DIR=.next-journeys node scripts/parity-test-env.mjs -- node ${t}`,
      ),
    ],
  });

console.log(
  `ci-local: ${tasks.length} task(s), ${jobs} in parallel (CPUs ${cpus().length}, RAM ${(totalmem() / GB).toFixed(0)} GB); logs in ${logDir}`,
);
const prep = createWriteStream(resolve(logDir, 'prepare.log'));
const t0 = Date.now();
// Shared once: the database client and the API and its workspace dependencies (every task reads them).
if (
  (await sh('pnpm --filter @datacare/db db:generate', {}, prep)) ||
  (await sh('pnpm exec turbo run build --filter=@datacare/api...', {}, prep))
) {
  console.error('ci-local: preparation failed — see prepare.log');
  process.exit(1);
}

const results = [];
const queue = [...tasks];
async function worker() {
  for (let task = queue.shift(); task; task = queue.shift()) {
    const slot = slotEnv(task.name);
    const log = createWriteStream(resolve(logDir, `${task.name}.log`));
    const start = Date.now();
    let code = 0;
    for (const step of task.steps(slot)) {
      if (typeof step === 'string') code = await sh(step, {}, log);
      else {
        // `next build` into a custom distDir rewrites tsconfig.json and next-env.d.ts to point at that folder; put
        // them back after each build so the working tree stays clean (builds run one at a time).
        const turn = buildLock.then(async () => {
          const saved = PRESERVE.map((f) => [f, readFileSync(f, 'utf8')]);
          try {
            return await sh(step.cmd, {}, log);
          } finally {
            for (const [f, text] of saved) writeFileSync(f, text);
          }
        });
        buildLock = turn.catch(() => {});
        code = await turn;
      }
      if (code) break;
    }
    log.end();
    const minutes = ((Date.now() - start) / 60000).toFixed(1);
    results.push({ name: task.name, code, minutes });
    console.log(`${code ? 'FAIL' : 'PASS'} ${task.name.padEnd(14)} ${minutes} min`);
  }
}
await Promise.all(Array.from({ length: Math.min(jobs, tasks.length) }, worker));
const failed = results.filter((r) => r.code);
console.log(
  `\nci-local: ${results.length - failed.length}/${results.length} passed in ${((Date.now() - t0) / 60000).toFixed(1)} min` +
    (failed.length ? `; failed: ${failed.map((r) => r.name).join(', ')} (see their logs)` : ''),
);
process.exit(failed.length ? 1 : 0);
