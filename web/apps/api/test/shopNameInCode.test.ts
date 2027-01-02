import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * S9a: a difference between shops is a row in `shop_config`, never a shop named in the code. This finds a tenant number of
 * the sign-up (`s` and 23 hex digits) anywhere, and a comparison of a shop or its name with a fixed text.
 */
const web = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const ROOTS = [
  'apps/api/src',
  'apps/web/app',
  'apps/web/components',
  'apps/web/lib',
  'packages/core/src',
];
const SHOP = String.raw`(?:tenant_?id|shop_?id|shop_?name)["'\])]*`;
const TEXT = String.raw`['"\x60][^'"\x60$]`;
const PATTERNS = [
  /\bs[0-9a-f]{23}\b/,
  new RegExp(String.raw`(?<!typeof [\w.]*)\b${SHOP}\s*[!=]==?\s*${TEXT}`, 'i'),
  new RegExp(String.raw`${TEXT}[^'"\x60]*['"\x60]\s*[!=]==?\s*[\w.]*${SHOP}`, 'i'),
  /\btenant_id"?(?:::text)?\s*(?:=|<>|IN\s*\()\s*'[^'$]/i,
  new RegExp(String.raw`\.(?:includes|has)\(\s*[\w.]*${SHOP}\s*\)`, 'i'),
];
const names = (line: string) =>
  /tenant_?id|shop_?id|shop_?name|s[0-9a-f]{23}/i.test(line) &&
  !/^\s*(\*|\/\/|\/\*)/.test(line) &&
  !/\btypeof\b/.test(line) &&
  PATTERNS.some((pattern) => pattern.test(line));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe('no shop is named in the code', () => {
  it.each([
    `if (scope.tenantId === 'sharma') return;`,
    `if ('sharma' !== tenantId) return;`,
    `const big = ['a', 'b'].includes(tenantId);`,
    "`SELECT 1 FROM x WHERE tenant_id='sharma'`",
    `const OLD = 's0123456789abcdef0123456';`,
    `if (shop.shopName == "Sharma Jewellers") {}`,
  ])('finds %s', (line) => expect(names(line)).toBe(true));

  it.each([
    `if (scope.tenantId === other.tenantId) return;`,
    '`SELECT 1 FROM x WHERE tenant_id=$1`',
    `if (typeof data.tenantId !== 'string') return;`,
    "  tenantId = 'readiness',",
    `if (tenantId === '') return;`,
  ])('lets %s be', (line) => expect(names(line)).toBe(false));

  it('holds for the whole program', () => {
    const found = ROOTS.flatMap((root) =>
      files(join(web, root)).flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .flatMap((line, i) =>
            names(line)
              ? [`${relative(web, file).split(sep).join('/')}:${i + 1} ${line.trim()}`]
              : [],
          ),
      ),
    );
    expect(found).toEqual([]);
  });
});
