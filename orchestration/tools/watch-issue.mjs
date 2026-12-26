#!/usr/bin/env node
/**
 * Waits for a message for one machine on the coordination issue, prints it and exits (orchestration/THREE-MACHINES.md).
 *
 *   node orchestration/tools/watch-issue.mjs --me "Win(3)"          wait for the next message
 *   node orchestration/tools/watch-issue.mjs --me "Win(3)" --once   print what is unread now and exit
 *
 * A message starts with "**From → To[, To]". It is shown when To names this machine or "all"; a comment without such a
 * header (the owner's own) is shown to everybody. Only accounts with write access count: the repository is public, and
 * a stranger's comment must never reach a session. The last comment read is kept in the home folder, so a message
 * that arrives while no watcher runs is shown at the next start.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

/** Whether a comment is for `me`. */
export function isFor(me, comment) {
  if (!TRUSTED.has(comment.author_association)) return false;
  const header = /^\s*\*\*\s*([^→\n]+?)\s*→\s*([^:*\n]+)/.exec(comment.body ?? '');
  if (!header) return true;
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  if (same(header[1], me)) return false;
  return header[2].split(/,|\+| and /).some((to) => same(to, me) || same(to, 'all'));
}

async function main(argv) {
  const value = (name, fallback) => {
    const at = argv.indexOf(name);
    return at < 0 ? fallback : argv[at + 1];
  };
  const me = value('--me');
  if (!me) throw new Error('Name this machine: --me "Win(3)"');
  const issue = value('--issue', '480');
  const repo = value('--repo', 'yaxit24/DataCare-Web');
  const seconds = Math.max(60, Number(value('--every', '120')) || 120);
  const folder = join(homedir(), '.cache', 'datacare-watch');
  const file = join(folder, `${issue}-${me.replace(/[^A-Za-z0-9]/g, '')}.json`);
  mkdirSync(folder, { recursive: true });
  // The first start begins one day back, so that an instruction posted before the session opened is not missed.
  let state = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { id: 0, since: new Date(Date.now() - 86_400_000).toISOString() };

  for (;;) {
    try {
      const pages = JSON.parse(
        execFileSync(
          'gh',
          [
            'api',
            '--paginate',
            '--slurp',
            `repos/${repo}/issues/${issue}/comments?per_page=100&since=${state.since}`,
          ],
          { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] },
        ),
      );
      const fresh = pages.flat().filter((comment) => comment.id > state.id);
      const mine = fresh.filter((comment) => isFor(me, comment));
      for (const comment of mine) console.log(`--- ${comment.created_at}\n${comment.body}\n`);
      const last = fresh.at(-1);
      if (last) {
        state = { id: last.id, since: last.created_at };
        writeFileSync(file, JSON.stringify(state));
      }
      if (mine.length) return;
    } catch (error) {
      // No network for a while must not end the watch.
      console.error(
        `watch: ${
          String(error.stderr || error.message)
            .trim()
            .split('\n')[0]
        }`,
      );
      if (argv.includes('--once')) process.exitCode = 1;
    }
    if (argv.includes('--once')) return;
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  await main(process.argv.slice(2));
