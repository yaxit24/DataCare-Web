import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { formTier, LITE_MENU_FORMS, LITE_MENUS, ROUTE_EDITION } from '@datacare/core';
import { EDITION_EXEMPT_ROUTES, outsideMenusRefusal } from '../src/modules/rbac/editionGate.js';
import { resolvePolicyForm, routePolicyFor } from '../src/modules/rbac/routePolicy.js';

/**
 * D33: deployments run the Lite edition by default, so a Lite screen must not depend on an API of a higher edition,
 * or it breaks in Lite (403 edition-unavailable). This scans every Lite page and every shared component or library
 * module for the API calls it makes (`get('/…')`, `post(…)`, `put(…)`, `del(…)`) and checks each call resolves to a
 * route the Lite edition allows: a system route, a Lite or platform rights form, or one of the exempt configuration
 * reads (`EDITION_EXEMPT_ROUTES`). Components used only by higher-edition screens are listed in HIGHER_ONLY.
 */
const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, '../../web');
const routePattern = /\b(?:app|server)\.(get|post|put|patch|delete)\(\s*(['"`])([^'"`]+)\2/g;
const callPattern = /\b(get|post|put|del)(?:<[^>(]*>)?\(\s*[`'"](\/[^`'"?]*)/g;
const VERB: Record<string, string> = { get: 'GET', post: 'POST', put: 'PUT', del: 'DELETE' };

/** Shared files whose higher-edition calls are only reached from higher-edition screens. */
const HIGHER_ONLY = new Set([
  'components/EBillEntry.tsx', // E Invoice and E Credit Note (Basic)
  'components/KarigarForm.tsx', // karigar and job-work screens (Basic)
  // Purchase / Purchase Rtn date F1 user request (Utilities/User Request, Enterprise): the Lite screens mount it only
  // when userRequestOffered(edition) is true (lib/userRequestGate.ts, tested in web userRequestGate.test.ts).
  'components/PurchaseUserRequest.tsx',
  'components/RepairImagePanel.tsx', // repair screens (Standard)
  'components/TagSplitForm.tsx', // Tag Split (Advance)
  'components/UrdBookSettings.tsx', // Company Settings → Old Gold Purchase Books (Utilities/Settings, Basic)
  // Sales Order date F1 user request (Utilities/User Request, Enterprise): the Lite screen opens it only when
  // userRequestOffered(edition) is true (lib/userRequestGate.ts, tested in web userRequestGate.test.ts).
  'components/UserRequestDialog.tsx',
]);

function declaredRoutes(): Array<{ method: string; path: string; pattern: RegExp }> {
  const files = [
    resolve(here, '../src/app.ts'),
    ...readdirSync(resolve(here, '../src/routes'))
      .filter((name) => name.endsWith('.ts'))
      .map((name) => resolve(here, '../src/routes', name)),
  ];
  const routes: Array<{ method: string; path: string; pattern: RegExp }> = [];
  for (const file of files)
    for (const m of readFileSync(file, 'utf8').matchAll(routePattern)) {
      const path = m[3]!;
      const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[A-Za-z_]+/g, '[^/]+');
      routes.push({ method: m[1]!.toUpperCase(), path, pattern: new RegExp(`^${escaped}$`) });
    }
  // Literal paths first, so `/ac-opbl` wins over a parameterised sibling.
  return routes.sort((a, b) => a.path.split(':').length - b.path.split(':').length);
}

function callsIn(source: string): Array<{ method: string; url: string }> {
  const out: Array<{ method: string; url: string }> = [];
  for (const m of source.matchAll(callPattern)) {
    const url = m[2]!.replace(/\$\{[^}]*\}/g, 'x1').replace(/\/+$/, '');
    if (url) out.push({ method: VERB[m[1]!]!, url });
  }
  return out;
}

function liteSources(): Array<{ file: string; source: string }> {
  const out: Array<{ file: string; source: string }> = [];
  for (const [route, tier] of Object.entries(ROUTE_EDITION)) {
    if (tier !== 'L') continue;
    const file = resolve(web, 'app/(app)' + route, 'page.tsx');
    if (existsSync(file))
      out.push({ file: `app/(app)${route}/page.tsx`, source: readFileSync(file, 'utf8') });
  }
  for (const dir of ['components', 'lib'])
    for (const name of readdirSync(resolve(web, dir))) {
      const rel = `${dir}/${name}`;
      if (!/\.(ts|tsx)$/.test(name) || HIGHER_ONLY.has(rel)) continue;
      out.push({ file: rel, source: readFileSync(resolve(web, rel), 'utf8') });
    }
  return out;
}

describe('Lite screens use only Lite APIs (D33)', () => {
  it('every API call of a Lite page or shared module is allowed in the Lite edition', () => {
    const routes = declaredRoutes();
    const problems: string[] = [];
    let checked = 0;
    for (const { file, source } of liteSources())
      for (const call of callsIn(source)) {
        const route = routes.find((r) => r.method === call.method && r.pattern.test(call.url));
        if (!route) continue; // a document link or a non-API path
        checked += 1;
        const key = `${route.method} ${route.path}`;
        if (EDITION_EXEMPT_ROUTES.has(key)) continue;
        const policy = routePolicyFor(route.method, route.path);
        if (!policy || policy.kind !== 'form') continue;
        const params: Record<string, string> = {};
        route.path.split('/').forEach((part, i) => {
          if (part.startsWith(':')) params[part.slice(1)] = call.url.split('/')[i] ?? '';
        });
        const form = resolvePolicyForm(policy, params);
        if (!form) continue; // a dynamic master or report named by a variable; checked at request time
        const tier = formTier(form);
        if (tier !== 'L' && tier !== 'platform')
          problems.push(`${file}: ${key} -> ${form} [${tier}]`);
      }
    expect(checked).toBeGreaterThan(100);
    expect(problems).toEqual([]);
  });

  // B407: a Lite menu screen, or a module it shares, must not read under a form that Lite's rights table (the forms of
  // core liteMenus.ts) does not show, or no administrator can give a user that right. GET /settings and GET
  // /integrations/device-settings were such reads (Utilities/Settings); they are now for every signed-in user.
  it('no Lite menu screen or shared module calls a route whose form is missing from the Lite rights table', () => {
    const liteForms = LITE_MENU_FORMS;
    const liteHrefs = new Set(LITE_MENUS.map(([, , href]) => href.split('?')[0]!));
    expect(liteForms.size).toBeGreaterThan(40);
    const routes = declaredRoutes();
    const problems: string[] = [];
    for (const { file, source } of liteSources()) {
      const page = /^app\/\(app\)(.*)\/page\.tsx$/.exec(file)?.[1];
      if (page !== undefined && !liteHrefs.has(page)) continue; // a Lite-tier page outside the Lite menus
      for (const call of callsIn(source)) {
        const route = routes.find((r) => r.method === call.method && r.pattern.test(call.url));
        if (!route) continue;
        const policy = routePolicyFor(route.method, route.path);
        if (!policy || policy.kind !== 'form' || policy.adminOnly) continue;
        const params: Record<string, string> = {};
        route.path.split('/').forEach((part, i) => {
          if (part.startsWith(':')) params[part.slice(1)] = call.url.split('/')[i] ?? '';
        });
        const form = resolvePolicyForm(policy, params);
        if (form && !liteForms.has(form))
          problems.push(`${file}: ${route.method} ${route.path} -> ${form}`);
      }
    }
    expect(problems).toEqual([]);
  });

  // S1: where many shops share the service a shop reaches only its menus' forms. Every address a Lite menu screen or the
  // dashboard names, however it calls it, must be open there. The browser suites run with the same rule (harness.mjs).
  it('a shop of the service may ask for every address its screens name', () => {
    const shop = { code: 'L', beta: false } as const;
    const routes = declaredRoutes();
    const closed = new Set<string>();
    let checked = 0;
    for (const href of new Set(['/dashboard', ...LITE_MENUS.map(([, , h]) => h.split('?')[0]!)])) {
      const dir = resolve(web, 'app/(app)' + href);
      for (const name of readdirSync(dir).filter((n) => /\.tsx?$/.test(n)))
        for (const m of readFileSync(resolve(dir, name), 'utf8').matchAll(
          /['"`](?:\/api)?(\/[a-z][^'"`?\s]*)/g,
        )) {
          const url = m[1]!.replace(/\$\{[^}]*\}/g, 'x1').replace(/\/+$/, '');
          for (const route of routes.filter((r) => r.pattern.test(url)).slice(0, 1)) {
            const key = `${route.method} ${route.path}`;
            const policy = routePolicyFor(route.method, route.path);
            if (policy?.kind !== 'form' || EDITION_EXEMPT_ROUTES.has(key)) continue;
            const params: Record<string, string> = {};
            route.path.split('/').forEach((part, i) => {
              if (part.startsWith(':')) params[part.slice(1)] = url.split('/')[i] ?? '';
            });
            const form = resolvePolicyForm(policy, params);
            if (!form) continue;
            checked += 1;
            if (outsideMenusRefusal(form, key, shop)) closed.add(`${href}: ${url}`);
          }
        }
    }
    expect(checked).toBeGreaterThan(150);
    expect([...closed].sort()).toEqual([
      '/dashboard: /masters/accounts', // a link of the higher editions' dashboard
      '/dashboard: /reports/trial-balance', // a tile Lite does not draw (B388)
    ]);
  });

  it('the exempt reads are the configuration every edition loads, and nothing else', () => {
    expect([...EDITION_EXEMPT_ROUTES].sort()).toEqual([
      'GET /integrations/device-settings',
      'GET /settings',
    ]);
  });
});
