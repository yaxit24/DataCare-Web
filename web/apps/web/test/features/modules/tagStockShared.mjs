import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import assert from 'node:assert/strict';
import { reopenApproval } from './approvalHelpers.mjs';
import {
  cancelTag,
  deleteCancel,
  deleteOpening,
  deleteReturn,
  deleteSale,
  issueApproval,
  openTags,
  returnTag,
  sellTag,
  today,
} from './inventoryFlows.mjs';

/**
 * Helpers of the Tag Stock browser module (RP_TAG): the case builders, the seeded tags and movements, the screen
 * actions and the lifecycle journey steps. tagStock.mjs holds the cases of the report's screens,
 * tagStockCounterChecksCases.mjs the WP-R1 cases (no Location box, Counter print, the two data checks); both import
 * from here so neither imports the other.
 */
export const TENANT = 'feature-e2e';
export const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
export const C = (id, group, kind, source, run, extra = {}) => ({
  id: `tag-stock.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'output'
        ? ['browser', 'expected', 'output']
        : kind === 'refusal'
          ? ['browser', 'expected', 'database']
          : ['browser', 'expected'],
  run,
  ...extra,
});
export const notApplicable = (name, group, source, reason) => ({
  ...C(`${name}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});

export const startYear = fiscalYearStart();
export const YEAR = `${startYear}-${startYear + 1}`;
export const iso = (m, d) =>
  `${startYear}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const ui = (isoDate) => isoDate.split('-').reverse().join('/');
export const RUN = Date.now().toString(36).slice(-4).toUpperCase();
export let caseNo = 0;
export let idSeq = 0;
let mastersReady = false;
/** A case that deletes the masters it seeded asks the next seed to put them back. */
export const resetMasters = () => {
  mastersReady = false;
};

/** Seed B of orchestration/work/WP-15/cases.md: id = VCH_SRNO; pcs / gross / net / MRP / cost / labour / other. */
export const TAGS = [
  ['1', 'TS1', 1, 5, 4.8, 30000, 25000, 500, 100, '7', 'C1', iso(4, 5)],
  ['2', 'TS1', 2, 3, 2.9, 20000, 16000, 300, 50, '8', 'C1', iso(4, 10)],
  ['3', 'TS1', 1, 4, 3.8, 25000, 20000, 400, 80, '7', 'C1', iso(4, 5)],
  ['4', 'TS1', 1, 1, 0.95, 8000, 6000, 100, 10, '7', 'C1', iso(4, 5)],
  ['5', 'TS1', 1, 2, 1.9, 12000, 9000, 200, 20, '7', 'C1', iso(4, 5)],
  ['6', 'TS1', 1, 6, 5.8, 40000, 33000, 600, 120, '7', 'C1', iso(4, 5)],
  ['7', 'TS2', 1, 10, 10, 0, 4000, 100, 0, '18', 'C2', iso(4, 5)],
].map(([n, it, pcs, gwt, nwt, mrp, cost, lbr, oth, size, ctr, stk]) => ({
  n,
  it,
  pcs,
  gwt,
  nwt,
  mrp,
  cost,
  lbr,
  oth,
  size,
  ctr,
  stk,
}));
/** [tag number, sign, date, voucher type, voucher no] after each tag's opening. */
export const MOVES = [
  ['3', '-', iso(4, 20), 'SL', '0001'],
  ['5', '-', iso(4, 20), 'SL', '0002'],
  ['4', '-', iso(4, 25), 'TC', '0001'],
  ['5', '+', iso(5, 10), 'SR', '0001'],
  ['6', '-', iso(5, 15), 'AI', '0001'],
];

export async function ensureMasters(ctx) {
  if (mastersReady) return;
  const x = (sql, ...p) => ctx.owner.$executeRawUnsafe(sql, TENANT, ...p);
  for (const [code, name, type, pr, gr] of [
    ['TS1', 'TS Ring', 'G', 'T1', 'T1'],
    ['TS2', 'TS Chain', 'S', 'T2', 'T2'],
  ]) {
    await x(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","GR_CODE")
       VALUES ($1,'01',$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
      code,
      name,
      type,
      pr,
      gr,
    );
    await x(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","GR_TYPE","TRAD_TYPE","SALE_AC","PURC_AC","HSN_CODE")
       SELECT $1::text,'01',$2::text,$3::text,$4::text,'GO','SALES','PURCHASE','7113' WHERE NOT EXISTS
         (SELECT 1 FROM "GROUP_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "GR_CODE"=$2::text)`,
      gr,
      `TS Group ${gr}`,
      type,
    );
    await x(
      `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME")
       SELECT $1::text,'01',$2::text,$3::text WHERE NOT EXISTS
         (SELECT 1 FROM "PRODUCT_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "PR_CODE"=$2::text)`,
      pr,
      code === 'TS1' ? 'TS Rings' : 'TS Chains',
    );
  }
  mastersReady = true;
}

/** Seeds the seven tags of Seed B under a fresh prefix and returns { prefix, tags, moves } with the real tag numbers. */
export async function seedB(ctx, { only } = {}) {
  await ensureMasters(ctx);
  caseNo += 1;
  const prefix = `T${RUN}${caseNo}`;
  const tags = TAGS.filter((t) => !only || only.includes(t.n)).map((t) => {
    idSeq += 1;
    return { ...t, tag: `${prefix}A${t.n}`, id: 920000000000 + caseNo * 1000 + idSeq };
  });
  const byN = Object.fromEntries(tags.map((t) => [t.n, t]));
  const movements = [
    ...tags.map((t) => ({
      t,
      sign: '+',
      date: t.stk,
      type: 'TO',
      book: 'TOP',
      vchNo: `0${t.n}000`,
    })),
    ...MOVES.filter(([n]) => byN[n]).map(([n, sign, date, type, vchNo]) => ({
      t: byN[n],
      sign,
      date,
      type,
      book: type,
      vchNo,
    })),
  ];
  for (const t of tags) {
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","STK_DATE","VCH_TYPE",
         "BOOK_NAME","IT_CODE","TAG_NO","DESIGN_NO","TBL_CODE","ITM_SIZE","ITM_PCS","ITM_GWT","ITM_NWT","LBR_AMT","OTH_AMT",
         "KR_COST","ITM_MRP","VCH_SRNO","EMP_ISU")
       VALUES ($1::text,'01','01',$2::text,'TOP','0000',$3::date,$4::text,'TO','TAG OPENING',$5::text,$6::text,$7::text,$8::text,
         $9::text,$10::numeric,$11::numeric,$12::numeric,$13::numeric,$14::numeric,$15::float8,$16::numeric,$17::float8,'N')`,
      TENANT,
      YEAR,
      t.stk,
      t.stk,
      t.it,
      t.tag,
      `D${t.n}`,
      t.ctr,
      t.size,
      t.pcs,
      t.gwt,
      t.nwt,
      t.lbr,
      t.oth,
      t.cost,
      t.mrp,
      t.id,
    );
  }
  for (const m of movements) {
    const t = m.t;
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","STK_DATE","VCH_TYPE",
         "BOOK_NAME","IT_CODE","TAG_NO","TBL_CODE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","LBR_AMT","OTH_AMT","ITM_MRP",
         "DESIGN_NO","ITM_SIZE","VCH_SRNO")
       VALUES ($1::text,'01','01',$2::text,$3::text,$4::text,$5::date,$6::text,$7::text,$8::text,$9::text,$10::text,$11::text,
         $12::text,$13::numeric,$14::numeric,$15::numeric,$16::numeric,$17::numeric,$18::numeric,$19::text,$20::text,$21::float8)`,
      TENANT,
      YEAR,
      m.book,
      m.vchNo,
      m.date,
      t.stk,
      m.type,
      m.type === 'AI' ? 'APR ISU' : m.book,
      t.it,
      t.tag,
      t.ctr,
      m.sign,
      t.pcs,
      t.gwt,
      t.nwt,
      t.lbr,
      t.oth,
      t.mrp,
      `D${t.n}`,
      t.size,
      t.id,
    );
  }
  const six = byN['6'];
  if (six)
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TYPE","BOOK_NAME",
         "AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","ISU_REC","ITM_PCS","ITM_GWT","ITM_NWT","ITM_MRP")
       VALUES ($1::text,'01','01',$2::text,'AI','0001',$3::date,'AI','APR ISU','E2ELOC',$4::text,$5::text,$6::float8,'N',9,9.999,9.5,0)`,
      TENANT,
      YEAR,
      iso(5, 15),
      six.it,
      six.tag,
      six.id,
    );
  return { prefix, tags, byN, movements };
}

// ───────────── the desktop rule applied to the seeded movements (the oracle) ─────────────
export const inStock = (seed, asOf) =>
  seed.tags.filter(
    (t) =>
      seed.movements
        .filter((m) => m.t === t && m.date <= asOf)
        .reduce((a, m) => a + (m.sign === '+' ? t.id : -t.id), 0) > 0,
  );
export const sumOf = (rows, key) => rows.reduce((a, r) => a + r[key], 0);
export const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);
export const totalsOf = (rows) => ({
  qty: rows.length,
  pcs: sumOf(rows, 'pcs'),
  grossWt: sumOf(rows, 'gwt'),
  netWt: sumOf(rows, 'nwt'),
  mrp: sumOf(rows, 'mrp'),
  prCost: sumOf(rows, 'cost'),
  lbrAmt: sumOf(rows, 'lbr'),
  othAmt: sumOf(rows, 'oth'),
});

// ───────────── the screen ─────────────
export const num = (text) => Number(String(text).replaceAll(',', '') || 0);
/**
 * The harness accepts every dialog. The desktop asks "Report With Other Detail Item Name..." on every Apr run
 * (RP_TAG.cs:4221), and "Yes" adds columns, so the screen's cases answer No unless a case asks for the columns.
 */
export function answerDialogs(page, { otherItems = false } = {}) {
  page.removeAllListeners('dialog');
  const seen = [];
  page.on('dialog', async (dialog) => {
    seen.push(dialog.message());
    if (/^Report With Other Detail Item Name/.test(dialog.message()) && !otherItems)
      await dialog.dismiss();
    else await dialog.accept();
  });
  return seen;
}
/**
 * Opens Tag Stock. The form opens on the company's It Type (Gold for a gold company, RP_TAG.cs:3584-3591); the seeded
 * data mixes gold and silver tags, so a case picks the blank It Type the way an operator would, unless it asks to keep
 * the opening value (`keepItType`).
 */
export async function openScreen(page, options = {}) {
  const { keepItType = false, ...dialogs } = options;
  const seen = answerDialogs(page, dialogs);
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/reports/tag-stock/defaults'),
    page.goto('/reports/tag-stock'),
  ]);
  await page.getByRole('heading', { name: 'Tag Stock', exact: true }).waitFor();
  const itType = page.getByLabel('It Type', { exact: true });
  await page.waitForFunction(() => document.querySelector('#ts-ittype')?.value !== '');
  if (!keepItType) await itType.selectOption('');
  return seen;
}
export const setDates = async (page, from, to) => {
  await page.getByLabel('From', { exact: true }).fill(ui(from));
  await page.getByLabel('To', { exact: true }).fill(ui(to));
};
export async function runMode(page, label, tab) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => {
      const url = new URL(r.url());
      return (
        url.pathname === '/api/reports/tag-stock' && (!tab || url.searchParams.get('tab') === tab)
      );
    }),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
  await page.getByTestId('tag-stock-grid').waitFor();
  return response;
}
export const filterRows = async (page, text) => {
  await page.getByLabel('Search', { exact: true }).fill(text);
};
/** The visible grid as { heads, rows: [{header: text}] } and the footer as { colKey: number }. */
export async function readGrid(page) {
  return page.getByTestId('tag-stock-grid').evaluate((grid) => {
    const heads = [...grid.querySelectorAll('thead th')].map((h) => h.textContent.trim());
    const rows = [...grid.querySelectorAll('tbody tr')]
      .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim()))
      .filter((cells) => cells.length === heads.length && cells.some(Boolean))
      // A row is keyed by the field alias (the caption without its spaces: `Tag No` → TagNo, U271).
      .map((cells) => Object.fromEntries(heads.map((h, i) => [h.replace(/ /g, ''), cells[i]])));
    const footer = Object.fromEntries(
      [...grid.querySelectorAll('[data-testid="tag-stock-footer"] td[data-col]')].map((td) => [
        td.getAttribute('data-col'),
        td.textContent.trim(),
      ]),
    );
    return { heads, rows, footer };
  });
}
export const FOOT = {
  qty: 'qty',
  pcs: 'pcs',
  grossWt: 'grossWt',
  netWt: 'netWt',
  mrp: 'mrp',
  prCost: 'prCost',
  lbrAmt: 'lbrAmt',
  othAmt: 'othAmt',
};
export function assertFooter(footer, rows) {
  const want = totalsOf(rows);
  for (const k of Object.keys(FOOT)) close(num(footer[k]), want[k], `footer ${k}`);
}
export const tagsOf = (grid) => grid.rows.map((r) => r.TagNo);
export const tagsFrom = (report) => report.rows.map((r) => r.tagNo);

// ───────────── the lifecycle journey: vouchers made through the screens ─────────────
export const tagStockRead = async (page, query) => {
  const q = new URLSearchParams({ view: 'tag', ...query });
  const response = await page.request.get(`/api/reports/tag-stock?${q.toString()}`);
  assert.equal(response.status(), 200, await response.text());
  return response.json();
};
export const inStockNow = async (page, tags) => {
  const found = [];
  for (const tag of tags) {
    const report = await tagStockRead(page, {
      tab: 'stock',
      tagNo: tag,
      fromDate: `${startYear}-04-01`,
      toDate: today().iso,
    });
    if (report.rows.length) found.push(tag);
  }
  return found;
};
export const movementsOf = (ctx, tags) =>
  ctx.rows(
    `SELECT "TAG_NO" tag,"VCH_TYPE" vt,"BOOK_NAME" bn,"ITM_SIGN" sg,"VCH_NO" vch FROM "MAIN_STOCK"
      WHERE tenant_id=$1 AND "TAG_NO"=ANY($2::text[]) ORDER BY "TAG_NO",row_id`,
    tags,
  );
export const newLife = () => ({ tags: [], steps: [], vouchers: { sales: [] } });
/**
 * Five tags opened through Tag Opening: tag 1 stays, tags 2 and 3 are sold (Sales Invoice), tag 4 is cancelled (Tag
 * Cancel), tag 3 comes back (Sales Return) and tag 5 goes out on approval (Approval Issue). The Stock of the five after
 * each step is recorded as indexes into the tag list.
 */
export async function lifecycle(ctx, page, life) {
  const steps = life.steps;
  const record = async (name, tags) => {
    const live = await inStockNow(page, tags);
    steps.push({ name, inStock: live.map((t) => tags.indexOf(t)).sort() });
  };
  const opened = await openTags(
    page,
    Array.from({ length: 5 }, () => ({ gross: '10.5', net: '10', touch: '91.6' })),
  );
  const tags = opened.tagNos;
  life.tags = tags;
  life.vouchers.opening = opened.vchNo;
  await record('opened', tags);
  life.vouchers.sales.push(await sellTag(page, tags[1]));
  life.vouchers.sales.push(await sellTag(page, tags[2]));
  await record('sold', tags);
  life.vouchers.cancel = await cancelTag(page, tags[3]);
  await record('cancelled', tags);
  life.vouchers.returned = await returnTag(page, life.vouchers.sales[1]);
  await record('returned', tags);
  const issue = await issueApproval(ctx, tags[4], { page });
  life.vouchers.issue = issue.voucherNo;
  await record('approval issued', tags);
  return life;
}
/**
 * The journey cases leave nothing behind: the vouchers are deleted through their screens, last first (an approval
 * issue through its own Delete), and the rows of the tags are swept for what a failed run left.
 */
export async function purge(ctx, life, page) {
  const tags = life.tags;
  const attempt = async (work) => {
    try {
      await work();
    } catch {
      // already deleted by the case, or never created
    }
  };
  if (page) {
    const { vouchers } = life;
    if (vouchers.issue)
      await attempt(async () => {
        await reopenApproval(page, 'issue', vouchers.issue);
        await Promise.all([
          page.waitForResponse((r) => r.request().method() === 'DELETE'),
          page.getByTestId('approval-issue-delete').click(),
        ]);
      });
    if (vouchers.returned) await attempt(() => deleteReturn(page, vouchers.returned));
    if (vouchers.cancel) await attempt(() => deleteCancel(page, vouchers.cancel));
    for (const no of vouchers.sales ?? []) await attempt(() => deleteSale(page, no));
    if (vouchers.opening) await attempt(() => deleteOpening(page, vouchers.opening));
  }
  for (const table of ['APR_DETL', 'MAIN_STOCK', 'BAR_IDTL', 'BAR_DETL'])
    await ctx.owner.$executeRawUnsafe(
      `DELETE FROM "${table}" WHERE tenant_id=$1 AND "TAG_NO"=ANY($2::text[])`,
      TENANT,
      tags,
    );
}
