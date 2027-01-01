import { PrismaClient } from '@datacare/db';
import { LITE_MENU_FORMS } from '@datacare/core';
import { buildApp } from '../../src/app.js';
import { routePolicyFor } from '../../src/modules/rbac/routePolicy.js';

export interface KnownRoute {
  method: string;
  path: string;
  key: string;
  /** A Lite menu's form, a master or report named in the address, or no form at all. */
  lite: boolean;
}

/** Every route the API has registered, read from the running app and not from its source. */
export async function allRoutes(): Promise<KnownRoute[]> {
  const app = await buildApp({ prisma: new PrismaClient(), secret: 'x'.repeat(40) });
  const tree = app.printRoutes({ commonPrefix: false });
  await app.close();
  const routes: KnownRoute[] = [];
  const parents: string[] = [];
  for (const line of tree.split('\n')) {
    const m = /^((?:│ {3}| {4})*)(?:├── |└── )(.*?)(?: \(([A-Z, ]+)\))?$/.exec(line);
    if (!m) continue;
    const depth = m[1]!.length / 4;
    parents.length = depth;
    parents[depth] = m[2]!;
    const path = parents.join('');
    for (const method of (m[3] ?? '').split(', ').filter((name) => name && name !== 'HEAD')) {
      const policy = routePolicyFor(method, path);
      const form = policy?.kind === 'form' ? policy.form : undefined;
      const lite = !form || form.startsWith('@') || LITE_MENU_FORMS.has(form);
      routes.push({ method, path, key: `${method} ${path}`, lite });
    }
  }
  return routes;
}
