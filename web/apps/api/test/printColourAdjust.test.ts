import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { docShell } from '../src/modules/documents/docChrome.js';

/**
 * G396 (Mac, 1 Jan 2027): a print keeps its colours when the browser prints without "Background graphics".
 *
 * G394b printed a web bill to a real PDF with `printBackground: false`: the blue head row of the items table (`#0b5cab`, white
 * captions, docChrome.ts DOC_CSS) printed white on white, so the customer got a bill whose columns have no names. Every print
 * page the web makes therefore carries `-webkit-print-color-adjust:exact;print-color-adjust:exact` on its root (the property
 * is inherited, so a background set inline in the body is held too).
 *
 * This is the one check over the list of prints. It is a static scan, so it sees every builder without sample data:
 *  - every source file that opens an HTML page (`<!doctype html`) must be named in PRINT_PAGES below, so a new print fails
 *    here until someone adds it to the list and says what it is;
 *  - every page of a `coloured` file (one that declares a `background`, `background-color` or `bgcolor` anywhere, inline or
 *    in its CSS) must carry both lines in its head, written there or in a same-file CSS constant the head interpolates;
 *  - a file listed as `colourless` must really have no background: the day it gets one, it must move to `coloured`;
 *  - a file that declares a background and opens no page must name the page that wraps it (WRAPPED);
 *  - every web screen that prints the app screen itself (`window.print()`) must be listed in SCREEN_PRINTS.
 *
 * To add a print: add its file to PRINT_PAGES as `coloured` (and put the two lines on the root of its CSS) or `colourless`.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const API_SRC = join(HERE, '..', 'src');
const WEB = join(HERE, '..', '..', 'web');

type Kind = 'coloured' | 'colourless' | 'not-a-print';
const PRINT_PAGES: Record<string, Kind> = {
  // Bills and vouchers: docShell's page (sale A4Gst, Credit Note, purchase, receipts, vouchers, repair, order, ...).
  'modules/documents/docChrome.ts': 'coloured',
  // G394's desktop paper (TagCanBill, OrderCancelVch): the line on its sheet (.dp-sheet).
  'modules/documents/desktopPaper.ts': 'coloured',
  'modules/documents/masterPrint.ts': 'coloured',
  'modules/forms/formLayoutEngine.ts': 'coloured',
  'modules/reports/crystalPage.ts': 'coloured',
  'modules/reports/gstPrintHtml.ts': 'coloured',
  'modules/reports/gstReport.ts': 'coloured',
  'modules/reports/orderReportLayout.ts': 'coloured',
  'modules/reports/render.ts': 'coloured',
  'modules/reports/reportEngine.ts': 'coloured',
  'modules/reports/reportPdf.ts': 'coloured',
  'modules/reports/reports4.ts': 'coloured',
  'modules/reports/rpAll/reportHtml.ts': 'coloured',
  'modules/finance/cashBankCheque.ts': 'colourless',
  'modules/finance/chequePrint.ts': 'colourless',
  'modules/masters/dailyRate.ts': 'colourless',
  'modules/reports/tagStockPrint.ts': 'colourless',
  // The tag labels: a background on the screen only (`@media screen`), none on the paper.
  'modules/stock/tagLabelSheet.ts': 'colourless',
  // The refusal page of a browser request and the error line of the tag print screen: not prints.
  'modules/shared/refusalPage.ts': 'not-a-print',
  'routes/tagPrintScreen.ts': 'not-a-print',
  // Our own console (S5).
  'modules/console/pages.ts': 'not-a-print',
};

/** A file that declares a background but opens no page of its own: the page file that wraps its HTML. */
const WRAPPED: Record<string, string> = {};

/**
 * Screens that print the app screen itself (no print page of their own): the Company master's print list and the Stone
 * DM/CF print view. They keep the app's CSS; forcing exact colours on the whole app screen would ink its chrome, so they
 * are listed here, not changed, and a new one must be listed too.
 */
const SCREEN_PRINTS = [
  'app/(app)/masters/companies/page.tsx',
  'app/(app)/txn/stone-dm-cf/page.tsx',
];

const WEBKIT = /-webkit-print-color-adjust:\s*exact/;
const PLAIN = /(?<!-webkit-)print-color-adjust:\s*exact/;
const BACKGROUND = /background(-color)?\s*:|bgcolor\s*=/i;
/** A background that reaches the paper: one inside `@media screen{...}` only shows on the screen. */
const paints = (text: string) =>
  BACKGROUND.test(text.replace(/@media screen\{(?:[^{}]|\{[^{}]*\})*\}/g, ''));

function walk(dir: string, ext: RegExp, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, ext, out);
    else if (ext.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

const rel = (path: string, root: string) => relative(root, path).split('\\').join('/');
const sources = walk(API_SRC, /\.ts$/).map((path) => ({
  file: rel(path, API_SRC),
  text: readFileSync(path, 'utf8'),
}));

/** The head of every page the file opens: from `<!doctype html` to its `</head>` (or `</style>`). */
function heads(text: string): string[] {
  const out: string[] = [];
  const open = /<!doctype html/gi;
  let m: RegExpExecArray | null;
  while ((m = open.exec(text))) {
    const rest = text.slice(m.index);
    const end = [rest.indexOf('</head>'), rest.indexOf('</style>')].filter((i) => i >= 0);
    out.push(rest.slice(0, end.length ? Math.min(...end) + 8 : 600));
  }
  return out;
}

/** The head with every `${NAME}` it interpolates replaced by that same-file constant's text. */
function expand(head: string, text: string): string {
  return head.replace(/\$\{([A-Z_][A-Z0-9_]*)\}/g, (whole, name: string) => {
    const decl = new RegExp(`const ${name}\\s*=\\s*\``).exec(text);
    if (!decl) return whole;
    const start = decl.index + decl[0].length;
    return text.slice(start, text.indexOf('`', start));
  });
}

const carries = (css: string) => WEBKIT.test(css) && PLAIN.test(css);

describe('G396: every print keeps its colours without "Background graphics"', () => {
  const pages = sources.filter((s) => /<!doctype html/i.test(s.text));

  it('every file that opens an HTML page is in the list of prints', () => {
    const unlisted = pages.map((s) => s.file).filter((f) => !(f in PRINT_PAGES));
    expect(unlisted, 'add each to PRINT_PAGES in this test').toEqual([]);
    const stale = Object.keys(PRINT_PAGES).filter((f) => !pages.some((s) => s.file === f));
    expect(stale, 'listed but opens no page').toEqual([]);
  });

  it('every page of a coloured print carries -webkit-print-color-adjust and print-color-adjust exact', () => {
    const missing: string[] = [];
    for (const s of pages) {
      if (PRINT_PAGES[s.file] !== 'coloured') continue;
      expect(paints(s.text), `${s.file} is listed coloured but has no background`).toBe(true);
      heads(s.text).forEach((head, i) => {
        if (!carries(expand(head, s.text))) missing.push(`${s.file} page ${i + 1}`);
      });
    }
    expect(missing).toEqual([]);
  });

  it('a colourless print has no background (give it the line and list it coloured the day it gets one)', () => {
    const coloured = pages
      .filter((s) => PRINT_PAGES[s.file] === 'colourless' && paints(s.text))
      .map((s) => s.file);
    expect(coloured).toEqual([]);
  });

  it('a file with a background and no page of its own names the coloured page that wraps it', () => {
    const loose = sources
      .filter((s) => paints(s.text) && !/<!doctype html/i.test(s.text))
      .map((s) => s.file)
      .filter((f) => PRINT_PAGES[WRAPPED[f] ?? ''] !== 'coloured');
    expect(loose).toEqual([]);
  });

  it('every screen that prints the app screen itself is listed', () => {
    const screens = walk(WEB, /\.tsx?$/)
      .filter((path) => /window\.print\(\)/.test(readFileSync(path, 'utf8')))
      .map((path) => rel(path, WEB))
      .filter((f) => !f.startsWith('test/'));
    expect(screens.sort()).toEqual([...SCREEN_PRINTS].sort());
  });

  it("docShell's page (the web bills) carries both lines on its body", () => {
    const html = docShell({
      title: 'Tax Invoice',
      body: '<table class="items"><thead><tr><th>Item</th></tr></thead></table>',
    });
    const body = /body\{[^}]*\}/.exec(html)?.[0] ?? '';
    expect(carries(body), body).toBe(true);
  });
});
