import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { AUTO_PRINT_TAG, DOCUMENT_CSP } from '../src/modules/shared/documentPolicy.js';

const root = resolve(import.meta.dirname, '../src');
const sources = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts'))
  .map((file) => ({ file, text: readFileSync(join(root, file), 'utf8') }));
const allowed = (script: string) =>
  DOCUMENT_CSP.includes(`'sha256-${createHash('sha256').update(script).digest('base64')}'`);

describe('the browser policy of a printed document', () => {
  it('allows every script the documents contain, by its hash', () => {
    const handlers = sources.flatMap(({ file, text }) =>
      [...text.matchAll(/\son[a-z]+="([^"]*)"/g)].map((match) => ({ file, script: match[1]! })),
    );
    expect(handlers.length).toBeGreaterThan(0);
    expect(handlers.filter(({ script }) => !allowed(script))).toEqual([]);
    const own = /^<script>(.*)<\/script>$/.exec(AUTO_PRINT_TAG)![1]!;
    expect(allowed(own)).toBe(true);
    // Any other script tag in the sources would be blocked in the browser: put it in documentPolicy.ts.
    const tags = sources.filter(
      ({ file, text }) => /<script/i.test(text) && !file.endsWith('documentPolicy.ts'),
    );
    expect(tags.map(({ file }) => file)).toEqual([]);
  });

  it('is on HTML answers only; a JSON answer still cannot be framed', async () => {
    const app = await buildApp({ prisma: {}, secret: 'test-secret' });
    app.get('/', (_req, reply) => reply.type('text/html; charset=utf-8').send('<p>'));
    const document = await app.inject('/');
    expect(document.headers['content-security-policy']).toBe(DOCUMENT_CSP);
    expect(document.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(DOCUMENT_CSP).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    const json = await app.inject('/health');
    expect(json.headers['content-security-policy']).toBeUndefined();
    expect(json.headers['x-frame-options']).toBe('DENY');
    await app.close();
  });
});

describe('published ports', () => {
  it.each(['docker-compose.yml', 'deploy/docker-compose.prod.yml'])(
    '%s publishes the API on this host only',
    (file) => {
      const text = readFileSync(resolve(root, '../../..', file), 'utf8');
      const ports = [...text.matchAll(/^\s+- '([^']*:(?:3000|4000):(?:3000|4000))'$/gm)];
      expect(ports.map((match) => match[1])).toEqual([
        expect.stringMatching(/^\$\{API_BIND:-127\.0\.0\.1\}:/),
      ]);
    },
  );
});
