import assert from 'node:assert/strict';
import { businessToday, fiscalYearStart } from '../fixtures/businessClock.mjs';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { holdAdvisoryLock } from '../harness.mjs';
import { changedTables, tenantFingerprint } from '../faults.mjs';
import { withoutCashLimit } from './inventoryFlows.mjs';

/**
 * Feature: Company → Data Refresh (desktop MS_UPDATE).
 *
 * Approval Adj, Field Update and Image Data apply. Account checks and repairs one voucher family at a time. Stock is a
 * check by area of every Lite voucher type (WP-D3, WP-D3F: G47, G109): it lists the vouchers whose stock, stone and lot
 * rows differ from what the desktop's builders would write after the corrections it makes first, says what it covers,
 * and writes nothing (it is read over GET). Old Field reads the statements of the desktop's upgrade that change business
 * records against the company's data (G48, G109). An applied Account, Approval Adj or Field Update run can be undone from
 * the history (G48).
 */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `data-refresh.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : kind === 'output'
          ? ['browser', 'expected', 'output']
          : ['browser', 'expected'],
  run,
  ...extra,
});
const notApplicable = (id, group, source, reason) => ({
  ...C(id, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});
const blocked = (id, group, source, reason) => ({
  ...C(id, group, 'read-only', source, async () => ({})),
  blocked: reason,
});

const captions = ['Account', 'Stock', 'Field Update', 'Approval Adj', 'Image Data', 'Old Field'];
const previewOnlyOperations = [
  ['data-refresh-account', 'Account'],
  ['data-refresh-stock', 'Stock'],
  ['data-refresh-old-field', 'Old Field'],
];
const hidden = ['Crm Data', 'Problem Qry', 'TagDiff Set', 'Mfg Refresh', 'Scheme Data'];
const startYear = fiscalYearStart();
const YEAR = `${startYear}-${startYear + 1}`;
const PADDED_YEAR = `${YEAR} `;
const WRONG_YEAR = `${startYear - 1}-${startYear}`;
const apiPath = (response) => new URL(response.url()).pathname;
const isApi = (response, suffix) => apiPath(response) === `/api${suffix}`;
/** A pure check (Stock, Old Field) is read over GET, so looking at it writes nothing; the others post a preview. */
const CHECKS = new Set(['data-refresh-stock', 'data-refresh-old-field']);
const previewPath = (id) =>
  CHECKS.has(id) ? `/utilities/data-refresh/checks/${id}` : `/utilities/data-refresh/${id}/preview`;
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);

/** The desktop reference size (docs/handbook/web/testing.md): the new panels must fit it without sideways scrolling. */
async function atDesktopSize(page) {
  await page.setViewportSize({ width: 1366, height: 768 });
  return async () => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px at 1366x768`);
  };
}

async function openScreen(page) {
  await page.goto('/dashboard');
  const link = page.getByRole('link', { name: 'Data Refresh', exact: true });
  await link.click();
  await page.getByRole('heading', { name: 'Data Refresh', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Account', exact: true }).waitFor();
  // The operation buttons are disabled while the screen loads, and a disabled button cannot take focus.
  await page.locator('main[aria-busy="false"]').waitFor();
}

async function cleanApprovalFixtures(ctx, tx = ctx.owner) {
  for (const table of ['APR_DETL', 'SL_DETL', 'RATE_CUT_ISU', 'BAR_DETL'])
    await tx.$executeRawUnsafe(
      `DELETE FROM "${table}" WHERE tenant_id=$1
        AND (coalesce("TAG_NO",'') LIKE 'DRF%' OR coalesce("VCH_NO",'') LIKE 'DRF%')`,
      ctx.tenantId,
    );
}

async function approvalSnapshot(ctx) {
  const [apr, bars, runs] = await Promise.all([
    ctx.rows(
      `SELECT row_id::text id,"ISU_REC" flag FROM "APR_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
          AND "BOOK_NAME"='APR ISU' ORDER BY row_id`,
    ),
    // Approval Adj re-marks every year of the location (NextDm MS_UPDATE.cs:8247, :8264-8265; B154).
    ctx.rows(
      `SELECT row_id::text id,"APR_ISU" flag FROM "BAR_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
        ORDER BY row_id`,
    ),
    ctx.rows(
      `SELECT row_id::text id FROM "data_repair_run"
        WHERE tenant_id=$1 AND operation_id='approval-reconcile' ORDER BY row_id`,
    ),
  ]);
  return { apr, bars, runIds: runs.map((row) => row.id) };
}

async function restoreApprovalSnapshot(ctx, snapshot) {
  await ctx.owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
    await cleanApprovalFixtures(ctx, tx);
    if (snapshot.runIds.length) {
      await tx.$executeRawUnsafe(
        `DELETE FROM "data_repair_run"
          WHERE tenant_id=$1 AND operation_id='approval-reconcile'
            AND NOT (row_id::text = ANY($2::text[]))`,
        ctx.tenantId,
        snapshot.runIds,
      );
    } else {
      await tx.$executeRawUnsafe(
        `DELETE FROM "data_repair_run"
          WHERE tenant_id=$1 AND operation_id='approval-reconcile'`,
        ctx.tenantId,
      );
    }
    for (const row of snapshot.apr)
      await tx.$executeRawUnsafe(
        `UPDATE "APR_DETL" SET "ISU_REC"=$3
          WHERE tenant_id=$1 AND row_id=$2::bigint AND "ISU_REC" IS DISTINCT FROM $3`,
        ctx.tenantId,
        row.id,
        row.flag,
      );
    for (const row of snapshot.bars)
      await tx.$executeRawUnsafe(
        `UPDATE "BAR_DETL" SET "APR_ISU"=$3
          WHERE tenant_id=$1 AND row_id=$2::bigint AND "APR_ISU" IS DISTINCT FROM $3`,
        ctx.tenantId,
        row.id,
        row.flag,
      );
  });
}

async function withApprovalFixtures(ctx, run) {
  await cleanApprovalFixtures(ctx);
  const snapshot = await approvalSnapshot(ctx);
  try {
    await seedApproval(ctx);
    return await run();
  } finally {
    // Approval Adj intentionally normalizes the whole selected scope. Restore every pre-existing flag and remove
    // this case's fixture/history so repeated cases cannot affect one another or modules that run afterward.
    await restoreApprovalSnapshot(ctx, snapshot);
  }
}

async function seedApproval(ctx) {
  await exec(
    ctx,
    `INSERT INTO "APR_DETL"
      (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","BOOK_NAME","TAG_NO","VCH_SRNO","ISU_REC")
     VALUES ($1,'01','01',$2,'AI','DRFI1',1,1,'APR ISU','DRF-APRRTN',901,'N'),
            ($1,'01','01',$2,'AI','DRFI2',1,2,'APR ISU','DRF-SALES',902,'N'),
            ($1,'01','01',$2,'AI','DRFI3',1,3,'APR ISU','DRF-WH',903,'N'),
            ($1,'01','01',$2,'AI','DRFI4',1,4,'APR ISU','DRF-RATE',904,'N'),
            ($1,'01','01',$2,'AI','DRFI5',1,5,'APR ISU','DRF-OPEN',905,'Y'),
            ($1,'01','02',$2,'AI','DRFI6',1,6,'APR ISU','DRF-OTHER-LC',906,'Y'),
            ($1,'01','01',$3,'AI','DRFI7',1,7,'APR ISU','DRF-EARLIER-YR',907,'Y'),
            ($1,'01','01',$2,'ART','DRFR1',1,1,'APR RTN','N',0,'N')`,
    YEAR,
    WRONG_YEAR,
  );
  await exec(
    ctx,
    `UPDATE "APR_DETL" SET "ISU_YRCD"=$2,"ISU_DBCD"='AI ',"ISU_NO"='DRFI1  ',"ISU_SRNO"=1
      WHERE tenant_id=$1 AND "VCH_NO"='DRFR1'`,
    PADDED_YEAR,
  );
  await exec(
    ctx,
    `INSERT INTO "SL_DETL"
      (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","TAG_NO","ISU_YRCD","ISU_DBCD","ISU_NO","ISU_SRNO")
     VALUES ($1,'01','01',$2,'SL','DRFS1',1,'SALES','N',$3,'AI ','DRFI2  ',2),
            ($1,'01','01',$2,'SL','DRFS2',1,'SALES','N',$3,'AI ',' DRFI5',5)`,
    YEAR,
    PADDED_YEAR,
  );
  await exec(
    ctx,
    `INSERT INTO "RATE_CUT_ISU"
      (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","TAG_NO","ISU_YRCD","ISU_DBCD","ISU_NO","ISU_SRNO")
     VALUES ($1,'01','01',$2,'WHS','DRFW1',1,'WH SALES','N',$3,'AI ','DRFI3  ',3),
            ($1,'01','01',$2,'RTC','DRFC1',1,'RATE CUT','N',$3,'AI ','DRFI4  ',4)`,
    YEAR,
    PADDED_YEAR,
  );
  await exec(
    ctx,
    `INSERT INTO "BAR_DETL"
      (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","TAG_NO","VCH_SRNO","IT_CODE","APR_ISU")
     VALUES ($1,'01','01',$2,'TAG','DRFB1',1,'TAG OPENING','DRF-APRRTN',901,'GLD22','Y'),
            ($1,'01','01',$2,'TAG','DRFB2',1,'TAG OPENING','DRF-SALES',902,'GLD22','Y'),
            ($1,'01','01',$2,'TAG','DRFB3',1,'TAG OPENING','DRF-WH',903,'GLD22','Y'),
            ($1,'01','01',$2,'TAG','DRFB4',1,'TAG OPENING','DRF-RATE',904,'GLD22','Y'),
            ($1,'01','01',$2,'TAG','DRFB5',1,'TAG OPENING','DRF-OPEN',905,'GLD22','N'),
            ($1,'01','02',$2,'TAG','DRFB6',1,'TAG OPENING','DRF-OTHER-LC',906,'GLD22','N'),
            ($1,'01','01',$3,'TAG','DRFB7',1,'TAG OPENING','DRF-EARLIER-YR',907,'GLD22','N')`,
    YEAR,
    WRONG_YEAR,
  );
}

const flags = (ctx) =>
  ctx.rows(
    `SELECT 'APR' kind,"TAG_NO" tag,"ISU_REC" flag FROM "APR_DETL"
      WHERE tenant_id=$1 AND "TAG_NO" LIKE 'DRF%'
     UNION ALL
     SELECT 'BAR',"TAG_NO","APR_ISU" FROM "BAR_DETL"
      WHERE tenant_id=$1 AND "TAG_NO" LIKE 'DRF%'
     ORDER BY kind,tag`,
  );

const rtrimSpaces = (value) => String(value ?? '').replace(/ +$/u, '');
const sqlEqual = (left, right) => left != null && right != null && left === right;

/**
 * Independent source oracle for MS_UPDATE.cs:8815-8820. The queries only fetch raw rows; JavaScript performs the
 * four-source trailing-space match and then derives every issue and BAR flag in the selected whole scope.
 */
async function approvalOracle(ctx) {
  const [issues, sources, bars] = await Promise.all([
    ctx.rows(
      `SELECT row_id::text id,"CO_CODE" co,"LC_CODE" lc,"CO_YEAR" yr,"CO_BOOK" book,
              "VCH_NO" vch,"OLD_SRNO" oldsr,"TAG_NO" tag,"VCH_SRNO" vchsr,
              coalesce("ISU_REC",'') stored
         FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
          AND "BOOK_NAME"='APR ISU' ORDER BY row_id`,
    ),
    ctx.rows(
      `SELECT 'APR_DETL' source,"CO_CODE" co,"LC_CODE" lc,"BOOK_NAME" bookname,
              "ISU_YRCD" isuyr,"ISU_DBCD" isubook,"ISU_NO" isuno,"ISU_SRNO" isusr
         FROM "APR_DETL" WHERE tenant_id=$1
       UNION ALL
       SELECT 'SL_DETL',"CO_CODE","LC_CODE","BOOK_NAME","ISU_YRCD","ISU_DBCD","ISU_NO","ISU_SRNO"
         FROM "SL_DETL" WHERE tenant_id=$1
       UNION ALL
       SELECT 'RATE_CUT_ISU',"CO_CODE","LC_CODE","BOOK_NAME","ISU_YRCD","ISU_DBCD","ISU_NO","ISU_SRNO"
         FROM "RATE_CUT_ISU" WHERE tenant_id=$1`,
    ),
    ctx.rows(
      `SELECT row_id::text id,"CO_CODE" co,"LC_CODE" lc,"CO_YEAR" yr,"TAG_NO" tag,
              "VCH_SRNO" vchsr,coalesce("APR_ISU",'') stored
         FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'
          ORDER BY row_id`,
    ),
  ]);
  const acceptedBook = (row) =>
    (row.source === 'APR_DETL' && row.bookname === 'APR RTN') ||
    (row.source === 'SL_DETL' && row.bookname === 'SALES') ||
    (row.source === 'RATE_CUT_ISU' && ['WH SALES', 'RATE CUT'].includes(row.bookname));
  const consumed = (issue) =>
    sources.some(
      (source) =>
        acceptedBook(source) &&
        rtrimSpaces(source.isuno) !== '' &&
        sqlEqual(source.co, issue.co) &&
        sqlEqual(source.lc, issue.lc) &&
        rtrimSpaces(source.isuyr) === rtrimSpaces(issue.yr) &&
        rtrimSpaces(source.isubook) === rtrimSpaces(issue.book) &&
        rtrimSpaces(source.isuno) === rtrimSpaces(issue.vch) &&
        source.isusr != null &&
        issue.oldsr != null &&
        Number(source.isusr) === Number(issue.oldsr),
    );
  const issueStates = issues.map((issue) => ({ ...issue, consumed: consumed(issue) }));
  const issueUpdates = issueStates.filter(
    (issue) => issue.stored !== (issue.consumed ? 'Y' : 'N'),
  ).length;
  const barUpdates = bars.filter((bar) => {
    const unconsumed = issueStates.some(
      (issue) =>
        !issue.consumed &&
        sqlEqual(issue.co, bar.co) &&
        sqlEqual(issue.lc, bar.lc) &&
        sqlEqual(issue.tag, bar.tag) &&
        issue.vchsr != null &&
        bar.vchsr != null &&
        Number(issue.vchsr) === Number(bar.vchsr),
    );
    return bar.stored !== (unconsumed ? 'Y' : 'N');
  }).length;
  return [
    ...(issueUpdates ? [{ table: 'APR_DETL', insert: 0, update: issueUpdates, delete: 0 }] : []),
    ...(barUpdates ? [{ table: 'BAR_DETL', insert: 0, update: barUpdates, delete: 0 }] : []),
  ];
}

function assertApprovalFixture(rows) {
  assert.deepEqual(
    rows.map((row) => [row.kind, row.tag, row.flag]),
    [
      ['APR', 'DRF-APRRTN', 'Y'],
      // B154: the earlier year's unconsumed issue is re-marked too (no year filter, NextDm MS_UPDATE.cs:8247).
      ['APR', 'DRF-EARLIER-YR', 'N'],
      ['APR', 'DRF-OPEN', 'N'],
      ['APR', 'DRF-OTHER-LC', 'Y'],
      ['APR', 'DRF-RATE', 'Y'],
      ['APR', 'DRF-SALES', 'Y'],
      ['APR', 'DRF-WH', 'Y'],
      ['BAR', 'DRF-APRRTN', 'N'],
      ['BAR', 'DRF-EARLIER-YR', 'Y'],
      ['BAR', 'DRF-OPEN', 'Y'],
      ['BAR', 'DRF-OTHER-LC', 'N'],
      ['BAR', 'DRF-RATE', 'N'],
      ['BAR', 'DRF-SALES', 'N'],
      ['BAR', 'DRF-WH', 'N'],
    ],
  );
}

async function previewApproval(page) {
  const [response] = await Promise.all([
    page.waitForResponse((value) =>
      isApi(value, '/utilities/data-refresh/approval-reconcile/preview'),
    ),
    page.getByRole('button', { name: 'Approval Adj', exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
  return response.json();
}

async function applyApproval(page) {
  const [response] = await Promise.all([
    page.waitForResponse((value) =>
      isApi(value, '/utilities/data-refresh/approval-reconcile/apply'),
    ),
    page.getByRole('button', { name: 'Apply Approval Adj', exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
  return response.json();
}

async function approvalLifecycle(ctx, inspect) {
  return withApprovalFixtures(ctx, async () => {
    const before = await flags(ctx);
    const expectedDiffs = await approvalOracle(ctx);
    const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-approval'));
    await openScreen(page);
    const preview = await previewApproval(page);
    assert.deepEqual(preview.diffs, expectedDiffs);
    const result = await applyApproval(page);
    assert.deepEqual(result.applied, expectedDiffs);
    await page.getByText('Approval Refersh Process Complete.', { exact: true }).waitFor();
    const after = await flags(ctx);
    assertApprovalFixture(after);
    return inspect({ page, preview, result, before, after, expectedDiffs });
  });
}

/**
 * Account check-and-repair per voucher family (owner decision 2026-11-27): a voucher saved through the family's normal
 * route, one ledger debit damaged in the database, found by the screen's check, repaired by its apply, and clean on
 * the next check. `spec` names the family, its book, the save request and the tables to clean up.
 */
const ACCOUNT_FAMILIES = {
  purchase: {
    title: 'Purchase',
    coBook: 'PR',
    endpoint: '/api/purchases',
    applies: true,
    body: (date) => ({
      coBook: 'PR',
      vchDate: date,
      acCode: PARTIES.local.code,
      taxRatePct: 0,
      interState: false,
      lines: [{ itCode: ITEMS.gold.code, pcs: 1, netWt: 1, touch: 100, metalAmount: 100 }],
    }),
    tables: [
      'PR_DATA',
      'PR_DETL',
      'PR_IDTL',
      'MAIN_STOCK',
      'AC_DATA',
      'ROJ_MEL_DATA',
      'TAX_DATA',
      'TEMP_BOOK_DATA',
    ],
  },
  sales: {
    title: 'Sales',
    coBook: 'SL',
    endpoint: '/api/sales',
    applies: true,
    body: (date) => ({
      coBook: 'SL',
      vchDate: date,
      acCode: PARTIES.local.code,
      taxRatePct: 0,
      interState: false,
      lines: [{ itCode: ITEMS.gold.code, pcs: 1, grossWt: 1, netWt: 1, touch: 100, rate: 100 }],
    }),
    tables: [
      'SL_DATA',
      'SL_DETL',
      'SL_IDTL',
      'MAIN_STOCK',
      'AC_DATA',
      'ROJ_MEL_DATA',
      'TAX_DATA',
      'BILL_OS_DATA',
      'TEMP_BOOK_DATA',
    ],
  },
  // WP-D2: a Sales Order with a cash advance in the seeded SOR book (Order_Ledr legs 01/02, Ac_Ledr.cs:30-32).
  'sales-order': {
    title: 'Sales Order',
    coBook: 'SOR',
    endpoint: '/api/sales-orders',
    applies: false,
    body: (date) => ({
      coBook: 'SOR',
      vchDate: date,
      acCode: PARTIES.local.code,
      acName: PARTIES.local.name,
      taxRatePct: 0,
      advanceAmount: 150,
      lines: [
        {
          srNo: 1,
          itCode: ITEMS.gold.code,
          designNo: 'DRF',
          designImageId: 'N',
          pcs: 1,
          grossWt: 1,
          netWt: 1,
          touch: 100,
          rate: 100,
          labourAmount: 0,
          labourRate: 0,
          labourPct: 0,
          components: [],
        },
      ],
    }),
    tables: [
      'SL_ORD_DATA',
      'SL_ORD_DETL',
      'SL_ORD_IDTL',
      'SL_ORD_ADJ',
      'SL_PR_DETL',
      'UPI_DATA',
      'MAIN_STOCK',
      'AC_DATA',
      'ROJ_MEL_DATA',
      'TEMP_BOOK_DATA',
    ],
  },
  // A return of one loose gold line in the company's PURC RETURN book (TR_KR_ISU; Purc_Rtn_Ledr Ac_Ledr.cs:481-564).
  'purchase-return': {
    title: 'Purchase Return',
    coBook: 'PRT',
    endpoint: '/api/purchase-returns',
    applies: false,
    body: (date) => ({
      coBook: 'PRT',
      vchDate: date,
      acCode: PARTIES.local.code,
      taxRatePct: 0,
      interState: false,
      lines: [{ itCode: ITEMS.gold.code, pcs: 1, netWt: 1, touch: 100, metalAmount: 100 }],
    }),
    tables: [
      'PR_DATA',
      'PR_DETL',
      'MAIN_STOCK',
      'AC_DATA',
      'ROJ_MEL_DATA',
      'TAX_DATA',
      'TEMP_BOOK_DATA',
    ],
  },
  // A return of one typed gold line in the company's SALES RETURNE book (TR_SALE_RTN; SaleReturn_Ledr :1321-1396). A
  // typed line without a tag becomes a new tag (B214: BAR_DATA and its BAR_DETL row, TR_SALE_RTN.cs:13073, :13895).
  'sales-return': {
    title: 'Sales Return',
    coBook: 'SRT',
    endpoint: '/api/sales-returns',
    applies: false,
    body: (date) => ({
      coBook: 'SRT',
      vchDate: date,
      acCode: PARTIES.local.code,
      taxRatePct: 0,
      interState: false,
      lines: [{ itCode: ITEMS.gold.code, pcs: 1, grossWt: 1, netWt: 1, touch: 100, rate: 100 }],
    }),
    tables: [
      'SL_DATA',
      'SL_DETL_RTN',
      'BAR_DATA',
      'BAR_DETL',
      'MAIN_STOCK',
      'AC_DATA',
      'ROJ_MEL_DATA',
      'TAX_DATA',
      'BILL_OS_DATA',
      'TEMP_BOOK_DATA',
    ],
  },
  contra: {
    title: 'Contra',
    coBook: 'CON',
    endpoint: '/api/contra',
    body: (date) => ({
      coBook: 'CON',
      vchDate: date,
      lines: [
        { crdr: 'DR', acCode: 'BANK', amount: 321.5, itDesc: 'DRF account check' },
        { crdr: 'CR', acCode: 'CASH', amount: 321.5 },
      ],
    }),
    tables: ['CONTRA_DATA', 'AC_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA', 'TEMP_BOOK_DATA'],
    applies: true,
  },
  // A cash payment in the generic web PAYMENT book (TR_CASH; Cash_Ledr Ac_Ledr.cs:565-583): the party leg debits.
  // A payment, not a receipt: the shared E2E LOCAL CUSTOMER is near the cash-receipt ceiling (TR_CASH.cs:2913-2922)
  // once earlier modules have run, and a payment has no ceiling.
  'cash-bank': {
    title: 'Cash/Bank',
    coBook: 'PAY',
    endpoint: '/api/payments',
    body: (date) => ({
      coBook: 'PAY',
      vchDate: date,
      partyAc: PARTIES.local.code,
      partyName: PARTIES.local.name,
      amount: 187.25,
      mode: 'cash',
      itDesc: 'DRF account check',
    }),
    tables: ['CASH_DATA', 'AC_DATA', 'ROJ_MEL_DATA', 'TEMP_BOOK_DATA'],
    applies: true,
  },
};

async function familyPostings(ctx, coBook, vchNo) {
  const out = {};
  for (const table of ['AC_DATA', 'ROJ_MEL_DATA', 'TAX_DATA'])
    out[table] = await ctx.rows(
      `SELECT to_jsonb(t) - 'row_id' AS r FROM "${table}" t
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$2 AND "CO_BOOK"=$3 AND "VCH_NO"=$4
        ORDER BY to_jsonb(t)::text`,
      YEAR,
      coBook,
      vchNo,
    );
  return out;
}

async function checkFamily(page, family) {
  const [response] = await Promise.all([
    page.waitForResponse((value) =>
      isApi(value, `/utilities/data-refresh/data-refresh-account-${family}/preview`),
    ),
    page.getByRole('button', { name: 'Check vouchers', exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
  return response.json();
}

async function accountFamilyLifecycle(ctx, family, after) {
  const spec = ACCOUNT_FAMILIES[family];
  const operation = `data-refresh-account-${family}`;
  // B108: Contra_Ledr posts a Contra book's ledger legs only when BOOK_INOUT is 'O' (Ac_Ledr.cs:842, :844). The Contra
  // family damages and repairs those legs (and its undo puts them back), and the catalogue's CON is seeded inward, so
  // the book is made outward first.
  if (family === 'contra')
    await exec(
      ctx,
      `UPDATE "BOOK_DATA" SET "BOOK_INOUT"='O' WHERE tenant_id=$1 AND "CO_BOOK"='CON'`,
    );
  const { page } = await ctx.session(as(USERS.admin.user, operation));
  // Purc_Rtn_Ledr posts group accounts only on an ITM_TYPE 'A' book (Ac_Ledr.cs:518) and slot 1 elsewhere (:520-528);
  // the writer posts both (B42). The case gives the catalogue's PRT type 'A' so its damaged leg is the party's 01 leg.
  const priorItmType =
    family === 'purchase-return'
      ? ((
          await ctx.rows(
            `SELECT "ITM_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='PRT'`,
          )
        )[0]?.t ?? null)
      : undefined;
  if (family === 'purchase-return')
    await exec(
      ctx,
      `UPDATE "BOOK_DATA" SET "ITM_TYPE"='A' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='PRT'`,
    );
  await openScreen(page);
  const vchDate = businessToday();
  const created = await page.evaluate(
    async ({ endpoint, body }) => {
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: response.status, body: await response.text() };
    },
    { endpoint: spec.endpoint, body: spec.body(vchDate) },
  );
  assert.equal(created.status, 201, created.body);
  const vchNo = String(JSON.parse(created.body).vchNo).padStart(5, '0');
  const { coBook } = spec;
  const checksum = `${'d'.repeat(48)}${String(Date.now()).slice(-16).padStart(16, '0')}`;
  try {
    const writer = await familyPostings(ctx, coBook, vchNo);
    await exec(
      ctx,
      `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$2 AND "CO_BOOK"=$3 AND "VCH_NO"=$4
          AND "DR_AMT"<>0`,
      YEAR,
      coBook,
      vchNo,
    );
    await exec(
      ctx,
      `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
       VALUES ($1,'01',$2,1,now(),1,0,$3)`,
      checksum,
      USERS.admin.user,
    );
    const [accountResponse] = await Promise.all([
      page.waitForResponse((value) =>
        isApi(value, '/utilities/data-refresh/data-refresh-account/preview'),
      ),
      page.getByRole('button', { name: 'Account', exact: true }).click(),
    ]);
    assert.equal(accountResponse.status(), 200, await accountResponse.text());
    await page.locator('#account-family').selectOption(family);
    const first = await checkFamily(page, family);
    const differing = first.detail.vouchers.filter((v) =>
      ['differs', 'missing'].includes(v.status),
    );
    assert.deepEqual(
      differing
        // Other modules may alter orders in the shared company directly in the database (orderCancel.mjs
        // refusal.rate-cut-advance-is-metal sets RCUT_FINE without re-posting), which the check rightly lists.
        .filter((v) => family !== 'sales-order' || v.vchNo === vchNo)
        .map((v) => [v.coBook, v.vchNo, v.status]),
      [[coBook, vchNo, 'differs']],
    );
    if (family === 'sales-order')
      assert.deepEqual(
        differing
          .find((v) => v.vchNo === vchNo)
          ?.tables.map((t) => [
            t.table,
            t.onlyStored.length,
            t.onlyExpected.length,
            t.changed.length,
          ]),
        [['AC_DATA', 0, 0, 1]],
      );
    else assert.deepEqual(first.diffs, [{ table: 'AC_DATA', insert: 0, update: 1, delete: 0 }]);
    const row = page.locator(`tr[data-voucher="${coBook}/${vchNo}"]`);
    await row.getByText('Ledger: 0 missing, 0 extra, 1 changed (DR_AMT)').waitFor();
    if (!spec.applies) {
      // Preview-only family: the screen says so, offers no Apply, and a direct apply changes nothing.
      await page.getByText(/Apply not available until verified/).waitFor();
      assert.equal(
        await page.getByRole('button', { name: `Apply ${spec.title} repair`, exact: true }).count(),
        0,
      );
      const damaged = await familyPostings(ctx, coBook, vchNo);
      const refused = await page.request.post(`/api/utilities/data-refresh/${operation}/apply`, {
        data: { previewHash: first.previewHash },
      });
      assert.equal(refused.status(), 400);
      assert.equal((await refused.json()).code, 'preview-only');
      assert.deepEqual(await familyPostings(ctx, coBook, vchNo), damaged);
      return { vchNo, first, applied: null, second: first, writer, repaired: damaged };
    }
    await page.locator('#account-reason').fill(`repair the damaged ${spec.title} ledger leg`);
    await page.locator('#account-confirmation').fill(first.requiresConfirmation);
    await page.locator('#account-backup').fill(checksum);
    await page.locator('#account-password').fill(process.env.FEATURE_E2E_PASSWORD ?? '');
    const [applyResponse] = await Promise.all([
      page.waitForResponse((value) => isApi(value, `/utilities/data-refresh/${operation}/apply`)),
      page.getByRole('button', { name: `Apply ${spec.title} repair`, exact: true }).click(),
    ]);
    assert.equal(applyResponse.status(), 200, await applyResponse.text());
    const applied = await applyResponse.json();
    assert.deepEqual(applied.applied, first.diffs);
    await page.getByText(/Account Refersh Process Complete\./).waitFor();
    const repaired = await familyPostings(ctx, coBook, vchNo);
    assert.deepEqual(
      repaired,
      writer,
      `the apply restores the rows the ${spec.title} writer posted`,
    );
    const second = await checkFamily(page, family);
    assert.equal(
      second.detail.vouchers.some((v) => v.vchNo === vchNo && v.coBook === coBook),
      false,
    );
    const [run] = await ctx.rows(
      `SELECT jsonb_array_length(before_rows) n FROM "data_repair_run"
        WHERE tenant_id=$1 AND operation_id=$2 AND state='applied'
        ORDER BY row_id DESC LIMIT 1`,
      operation,
    );
    assert.equal(Number(run.n), 1);
    if (after) await after({ page, vchNo, coBook, writer, repaired, checksum, operation });
    return { vchNo, first, applied, second, writer, repaired };
  } finally {
    await ctx.owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const table of spec.tables)
        await tx.$executeRawUnsafe(
          `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          ctx.tenantId,
          coBook,
          vchNo,
        );
      await tx.$executeRawUnsafe(
        `DELETE FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id=$2`,
        ctx.tenantId,
        operation,
      );
      await tx.$executeRawUnsafe(
        `DELETE FROM "company_backup_run" WHERE tenant_id=$1 AND checksum=$2`,
        ctx.tenantId,
        checksum,
      );
      if (priorItmType !== undefined)
        await tx.$executeRawUnsafe(
          `UPDATE "BOOK_DATA" SET "ITM_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='PRT'`,
          ctx.tenantId,
          priorItmType,
        );
    });
  }
}

export const dataRefresh = {
  feature: 'data-refresh',
  title: 'Company → Data Refresh (MS_UPDATE, /utilities/data-refresh)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'unified/src/csharp/DataCareNext/MS_UPDATE.cs',
    'web/apps/api/src/modules/utilities/dataRepair.ts',
    'web/apps/api/src/modules/utilities/dataRepairOps.ts',
    'web/apps/api/src/modules/utilities/dataRefreshOps.ts',
    'web/apps/api/src/modules/shared/postingAccounts.ts',
    'web/apps/api/src/modules/utilities/accountRefresh.ts',
    'web/apps/api/src/modules/utilities/accountRefreshCompare.ts',
    'web/apps/api/src/modules/finance/partyOpeningRefresh.ts',
    'web/apps/api/src/modules/purchase/purchaseReturnRefresh.ts',
    'web/apps/api/src/modules/finance/cashBankRefresh.ts',
    'web/apps/api/src/routes/dataRepair.ts',
    'web/apps/web/app/(app)/utilities/data-refresh/page.tsx',
    'web/apps/web/app/(app)/utilities/data-repair/page.tsx',
    'web/apps/web/test/features/modules/dataRefresh.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    operationScope: `company 01, location 01, year ${YEAR} (current April-March)`,
  },
  cases: [
    C(
      'entry.six-visible-actions',
      'T01',
      'read-only',
      'MS_UPDATE.cs:1371-1504,1606-1615,2275-2301: six default buttons in tab order; Ctrl+O/vendor controls hidden',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        const actual = await page
          .getByRole('group', { name: 'Data refresh operations' })
          .getByRole('button')
          .allTextContents();
        assert.deepEqual(actual, captions);
        for (const name of hidden)
          assert.equal(await page.getByText(name, { exact: true }).count(), 0);
        return { observation: `visible actions: ${actual.join(', ')}`, expected: captions };
      },
    ),
    C(
      'routing.each-action-previews',
      'T02',
      'read-only',
      'MS_UPDATE.cs:2334-3047,3958-9038,9412-33074; D-REF-1 through D-REF-3',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        for (const caption of captions) {
          const [response] = await Promise.all([
            // Stock and Old Field are read over GET (.../checks/<id>), the other four post a preview.
            page.waitForResponse(
              (value) =>
                apiPath(value).endsWith('/preview') ||
                /\/utilities\/data-refresh\/checks\/[\w-]+$/.test(apiPath(value)),
            ),
            page.getByRole('button', { name: caption, exact: true }).click(),
          ]);
          assert.equal(response.status(), 200, `${caption}: ${await response.text()}`);
          await page.getByRole('heading', { name: `${caption} preview`, exact: true }).waitFor();
        }
        return {
          observation:
            'all six actions produced a preview; the two pure checks (Stock, Old Field) were read over GET and recorded nothing',
          expected: captions,
        };
      },
    ),
    C(
      'formula.approval-four-consumed-sources',
      'T03',
      'mutation',
      'MS_UPDATE.cs:8815-8820: APR RTN, SALES, WH SALES and RATE CUT consume APR ISU by issue year/book/no/old serial',
      async (ctx) =>
        approvalLifecycle(ctx, async (result) => ({
          observation:
            'consumed issue became Y, open issue became N, and BAR flags were their inverse',
          expected: result.preview.diffs,
          database: result.after,
          downstream: 'BAR_DETL now exposes only the unconsumed tag as APR_ISU=Y',
        })),
    ),
    notApplicable(
      'lookup.not-applicable',
      'T04',
      'MS_UPDATE.cs:1371-1986',
      'The six-button MS_UPDATE operator surface has no lookup or editable lookup-backed field.',
    ),
    notApplicable(
      'children.not-applicable',
      'T05',
      'MS_UPDATE.cs:1371-1986',
      'The six-button MS_UPDATE operator surface has no editable child grid.',
    ),
    C(
      'refusal.preview-only-direct-apply',
      'T06',
      'refusal',
      'D-REF-3 and MS_UPDATE.cs:2334-3047,9412-33074: unproved full graphs must not partially apply',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        const before = await flags(ctx);
        for (const id of ['data-refresh-account', 'data-refresh-stock', 'data-refresh-old-field']) {
          const response = await page.request.post(`/api/utilities/data-refresh/${id}/apply`, {
            data: { previewHash: '0'.repeat(64) },
          });
          assert.equal(response.status(), 400);
          assert.equal((await response.json()).code, 'preview-only');
        }
        assert.deepEqual(await flags(ctx), before);
        return {
          observation: 'the three direct applies refused with preview-only',
          expected: 'preview-only',
          database: before,
        };
      },
    ),
    C(
      'create.approval-single-transaction',
      'T07',
      'mutation',
      'MS_UPDATE.cs:8815-8821; D-REF-2: preview then one audited transaction',
      async (ctx) =>
        approvalLifecycle(ctx, async (result) => ({
          observation:
            'Approval Adj applied both two-row diffs and showed the source completion text',
          expected: result.preview.diffs,
          database: result.after,
          downstream: 'APR_DETL and BAR_DETL agree on consumed/open state',
        })),
    ),
    C(
      'reopen.clean-preview',
      'T08',
      'read-only',
      'D-REF-2: a fresh preview after apply is clean',
      async (ctx) =>
        approvalLifecycle(ctx, async ({ page }) => {
          const preview = await previewApproval(page);
          assert.equal(preview.clean, true);
          assert.deepEqual(preview.diffs, []);
          return { observation: 'fresh Approval Adj preview was clean', expected: [] };
        }),
    ),
    C(
      'edit.account-stock-classification',
      'T09',
      'read-only',
      'MS_UPDATE.cs:2334-3047: safe anomaly prefixes are classified; complete builder graphs remain unavailable',
      async (ctx) => {
        const { page } = await ctx.session();
        await openScreen(page);
        for (const [id, caption] of previewOnlyOperations) {
          const [response] = await Promise.all([
            page.waitForResponse((value) => isApi(value, previewPath(id))),
            page.getByRole('button', { name: caption, exact: true }).click(),
          ]);
          assert.equal(response.status(), 200, `${caption}: ${await response.text()}`);
          const preview = await response.json();
          assert.equal(preview.applyAvailable, false);
          assert.equal(preview.requiresConfirmation, null);
          assert.deepEqual(preview.authority, {
            confirmation: null,
            reason: false,
            reauthentication: false,
            backupReference: false,
          });
          await page.getByRole('heading', { name: `${caption} preview`, exact: true }).waitFor();
          await page.getByText(/Preview only:/).waitFor();
          assert.equal(
            await page.getByRole('button', { name: `Apply ${caption}`, exact: true }).count(),
            0,
          );
          assert.equal(
            await page.locator('#reason,#confirmation,#operatorPassword,#backupReference').count(),
            0,
          );
        }
        // Image Data (MS_UPDATE.cs:8825-9038) only builds schema the web migrations own: it verifies and is clean.
        const [imageResponse] = await Promise.all([
          page.waitForResponse((value) =>
            isApi(value, '/utilities/data-refresh/data-refresh-image-data/preview'),
          ),
          page.getByRole('button', { name: 'Image Data', exact: true }).click(),
        ]);
        assert.equal(imageResponse.status(), 200, await imageResponse.text());
        const image = await imageResponse.json();
        assert.equal(image.applyAvailable, true);
        assert.equal(image.clean, true);
        assert.match(image.samples.join('\n'), /tag image storage is ready/);
        await page.getByText('No records need adjustment.', { exact: true }).waitFor();
        assert.equal(await page.getByText(/Preview only:/).count(), 0);
        // Field Update is no longer a preview-only classification: its two class-a repairs
        // (MS_UPDATE.cs:7214 AC_MAIN_GR, MS_UPDATE.cs:8608 DEFAULTER_AC) apply after a preview.
        const [fieldResponse] = await Promise.all([
          page.waitForResponse((value) =>
            isApi(value, '/utilities/data-refresh/data-refresh-field-update/preview'),
          ),
          page.getByRole('button', { name: 'Field Update', exact: true }).click(),
        ]);
        assert.equal(fieldResponse.status(), 200, await fieldResponse.text());
        const field = await fieldResponse.json();
        assert.equal(field.applyAvailable, true);
        await page.getByRole('heading', { name: 'Field Update preview', exact: true }).waitFor();
        await (
          field.clean
            ? page.getByText('No records need adjustment.', { exact: true })
            : page.getByRole('button', { name: 'Apply Field Update', exact: true })
        ).waitFor();
        assert.equal(await page.getByText(/Preview only:/).count(), 0);
        return {
          observation:
            'the three unproved classifications show no Apply or authority inputs; Image Data verifies and is clean; Field Update previews as an applicable repair',
          expected: { previewOnly: previewOnlyOperations.map(([id]) => id), field: true },
        };
      },
    ),
    C(
      'history.compatibility-ledger',
      'T10',
      'read-only',
      'D-REF-2: previews and applies remain visible in the compatibility history',
      async (ctx) =>
        approvalLifecycle(ctx, async ({ page }) => {
          await page.goto('/utilities/data-repair');
          await page.getByRole('heading', { name: /Data Repair/ }).waitFor();
          const operationTable = page.getByRole('table').first();
          for (const [id, caption] of previewOnlyOperations) {
            const row = operationTable.locator(`tr[data-operation-id="${id}"]`);
            const [response] = await Promise.all([
              page.waitForResponse((value) => isApi(value, `/utilities/data-repair/${id}/preview`)),
              row.getByRole('button', { name: 'Preview', exact: true }).click(),
            ]);
            assert.equal(response.status(), 200, `${caption}: ${await response.text()}`);
            await page.getByText(/Preview only:/).waitFor();
            assert.equal(
              await page.getByRole('button', { name: 'Apply repair', exact: true }).count(),
              0,
            );
            assert.equal(
              await page
                .locator('#reason,#confirmation,#operatorPassword,#backupReference')
                .count(),
              0,
            );
          }
          const history = await page.getByRole('table').last().innerText();
          assert.match(history, /approval-reconcile/);
          assert.match(history, /applied/);
          return {
            observation:
              'advanced Data Repair shows shared history and suppresses Apply and authority inputs for all four preview-only operations',
            expected: 'history retained; preview-only capability honored',
          };
        }),
    ),
    C(
      'rights.caption-print-handoff',
      'T11',
      'refusal',
      'MS_UPDATE.cs:2042-2050 reads USER_SET FRM_PRINT under the caption Data Refresh; :2338-2342, :2675-2679 answer "You Have No Print Rights....."; the owner applies the Print boundary to all six actions (G225)',
      async (ctx) =>
        withApprovalFixtures(ctx, async () => {
          const rights = (view, print) =>
            exec(
              ctx,
              `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
               VALUES ($1,'01','01',$2,'Company','Data Refresh',$3,'N','N',$4)`,
              USERS.clerk.user,
              view,
              print,
            );
          const drop = () =>
            exec(
              ctx,
              `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "SUB_MENU"='Data Refresh' AND "USER_NAME"=$2`,
              USERS.clerk.user,
            );
          await drop();
          try {
            const before = await flags(ctx);
            const { page } = await ctx.session(as(USERS.clerk.user, 'data-refresh-rights'));
            const attempt = async () => ({
              operations: (
                await page.request.get('/api/utilities/data-refresh/operations')
              ).status(),
              preview: (
                await page.request.post('/api/utilities/data-refresh/approval-reconcile/preview', {
                  data: {},
                })
              ).status(),
              apply: (
                await page.request.post('/api/utilities/data-refresh/approval-reconcile/apply', {
                  data: { previewHash: '0'.repeat(64) },
                })
              ).status(),
            });
            const refusedNone = await attempt();
            const message = (
              await (await page.request.get('/api/utilities/data-refresh/operations')).json()
            ).message;
            await rights('Y', 'N');
            const refusedViewOnly = await attempt();
            for (const result of [refusedNone, refusedViewOnly])
              assert.deepEqual(result, { operations: 403, preview: 403, apply: 403 });
            assert.equal(message, 'You Have No Print Rights.....');
            // The administrator-only advanced console is not opened by the Data Refresh right.
            assert.equal(
              (await page.request.get('/api/utilities/data-repair/operations')).status(),
              403,
            );
            assert.deepEqual(await flags(ctx), before, 'a refused user changes nothing');
            // With the Print right the same user runs Approval Adj through the screen.
            await drop();
            await rights('Y', 'Y');
            await openScreen(page);
            const preview = await previewApproval(page);
            const result = await applyApproval(page);
            assert.deepEqual(result.applied, preview.diffs);
            await page.getByText('Approval Refersh Process Complete.', { exact: true }).waitFor();
            assertApprovalFixture(await flags(ctx));
            const [{ operator }] = await ctx.rows(
              `SELECT operator FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id='approval-reconcile'
                 AND state='applied' ORDER BY row_id DESC LIMIT 1`,
            );
            assert.equal(operator, USERS.clerk.user);
            return {
              observation: `no row and View-only refused (${message}); View+Print previewed and applied, recorded under ${operator}`,
              expected: { refused: 403, viewPrint: 'applied' },
              database: { before, after: await flags(ctx), operator },
              downstream: { advancedConsole: 403 },
            };
          } finally {
            await drop();
          }
        }),
    ),
    C(
      'concurrency.voucher-save-during-apply',
      'T12',
      'mutation',
      'D-REF-2: a voucher saved while Approval Adj waits at the repair lock invalidates the reviewed set (stale-preview) and is not lost; MS_UPDATE.cs:8815-8820 selects what the voucher now consumes',
      async (ctx) =>
        withApprovalFixtures(ctx, async () => {
          const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-race'));
          await openScreen(page);
          const preview = await previewApproval(page);
          const lock = await holdAdvisoryLock(
            ctx.owner,
            'hashtext',
            `repair:${ctx.tenantId}:approval-reconcile`,
          );
          let released = false;
          try {
            const answer = page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/approval-reconcile/apply'),
            );
            await page.getByRole('button', { name: 'Apply Approval Adj', exact: true }).click();
            let waiting = 0;
            for (let i = 0; i < 100 && waiting < 1; i += 1) {
              [{ n: waiting }] = await ctx.owner.$queryRawUnsafe(
                `SELECT count(*)::int n FROM pg_locks WHERE locktype='advisory' AND NOT granted`,
              );
              if (waiting < 1) await page.waitForTimeout(100);
            }
            assert.equal(waiting, 1, 'the apply is waiting at the repair lock');
            // The voucher save: a Sales row that consumes issue DRFI5 commits while the apply waits (SL_DETL is what
            // the Sales save writes; the screen's own save is covered by the sales module).
            await exec(
              ctx,
              `INSERT INTO "SL_DETL"
                (tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","TAG_NO","ISU_YRCD","ISU_DBCD","ISU_NO","ISU_SRNO")
               VALUES ($1,'01','01',$2::text,'SL','DRFS3',1,'SALES','N',$2::text,'AI','DRFI5',5)`,
              YEAR,
            );
            await lock.release();
            released = true;
            const response = await answer;
            assert.equal(response.status(), 400, await response.text());
            assert.equal((await response.json()).code, 'stale-preview');
            await page.locator('.msg[role="alert"]').waitFor();
            assert.equal(
              await page.getByText('Approval Refersh Process Complete.', { exact: true }).count(),
              0,
            );
            const kept = await ctx.rows(
              `SELECT "VCH_NO" FROM "SL_DETL" WHERE tenant_id=$1 AND "VCH_NO"='DRFS3'`,
            );
            assert.equal(kept.length, 1, 'the saved voucher is not lost');
            // Nothing of the reviewed set was applied; the new preview shows the changed set and applies it.
            const second = await previewApproval(page);
            assert.notEqual(second.previewHash, preview.previewHash);
            assert.deepEqual(second.diffs, await approvalOracle(ctx));
            const applied = await applyApproval(page);
            assert.deepEqual(applied.applied, second.diffs);
            return {
              observation:
                'the voucher saved during the wait made the reviewed set stale; it was kept; a fresh review applied the new set',
              expected: { first: 'stale-preview', second: second.diffs },
              database: {
                voucherKept: kept.length,
                reviewed: preview.diffs,
                current: second.diffs,
              },
              downstream: { applied: applied.applied },
            };
          } finally {
            if (!released) await lock.release().catch(() => {});
          }
        }),
    ),
    C(
      'retry.replay-hash-deduplicates',
      'T13',
      'mutation',
      'D-REF-2: replaying the reviewed hash resolves to the existing applied run',
      async (ctx) =>
        approvalLifecycle(ctx, async (result) => {
          const replay = await result.page.request.post(
            '/api/utilities/data-refresh/approval-reconcile/apply',
            {
              data: { previewHash: result.preview.previewHash },
            },
          );
          assert.equal(replay.status(), 200);
          const body = await replay.json();
          assert.equal(body.deduplicated, true);
          return {
            observation: 'same hash returned deduplicated=true',
            expected: true,
            database: result.after,
            downstream: 'no repeated writes',
          };
        }),
    ),
    C(
      'rollback.browser-fault-boundary',
      'T14',
      'refusal',
      'D-REF-2 and MS_UPDATE.cs:8815-8820: the APR_DETL update and the BAR_DETL update are one transaction',
      async (ctx) =>
        withApprovalFixtures(ctx, async () => {
          const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-rollback'));
          await openScreen(page);
          const preview = await previewApproval(page);
          const before = await flags(ctx);
          // A BEFORE UPDATE trigger on BAR_DETL (the second write) fails for the fixture's tags only; the test
          // installs it on its own connection and drops it again.
          await ctx.owner.$executeRawUnsafe(
            `CREATE OR REPLACE FUNCTION e2e_refresh_fault() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $f$
             BEGIN
               IF NEW.tenant_id = '${ctx.tenantId}' AND NEW."TAG_NO" LIKE 'DRF%' THEN
                 RAISE EXCEPTION 'e2e fault on BAR_DETL';
               END IF;
               RETURN NEW;
             END $f$`,
          );
          await ctx.owner.$executeRawUnsafe(
            `CREATE TRIGGER e2e_refresh_fault BEFORE UPDATE ON "BAR_DETL" FOR EACH ROW EXECUTE FUNCTION e2e_refresh_fault()`,
          );
          let faulted;
          try {
            const fingerprint = await tenantFingerprint(ctx);
            const [response] = await Promise.all([
              page.waitForResponse((value) =>
                isApi(value, '/utilities/data-refresh/approval-reconcile/apply'),
              ),
              page.getByRole('button', { name: 'Apply Approval Adj', exact: true }).click(),
            ]);
            faulted = response.status();
            assert.ok(faulted >= 400, `the faulted apply answered ${faulted}`);
            await page.locator('.msg[role="alert"]').waitFor();
            assert.equal(
              await page.getByText('Approval Refersh Process Complete.', { exact: true }).count(),
              0,
            );
            assert.deepEqual(
              await flags(ctx),
              before,
              'the APR_DETL update was rolled back with the BAR_DETL one',
            );
            assert.deepEqual(changedTables(fingerprint, await tenantFingerprint(ctx)), []);
          } finally {
            await ctx.owner.$executeRawUnsafe(
              `DROP TRIGGER IF EXISTS e2e_refresh_fault ON "BAR_DETL"`,
            );
            await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS e2e_refresh_fault()`);
          }
          // The fault is gone: the reviewed set still applies, whole.
          await page.getByRole('button', { name: 'Apply Approval Adj', exact: true }).click();
          await page.getByText('Approval Refersh Process Complete.', { exact: true }).waitFor();
          assertApprovalFixture(await flags(ctx));
          return {
            observation: `a failed BAR_DETL write (answer ${faulted}) left every tenant table as before; the retry applied the reviewed set`,
            expected: { faulted: '>= 400', unchanged: true, retry: preview.diffs },
            database: { before, after: await flags(ctx) },
            downstream: { retried: preview.diffs },
          };
        }),
    ),
    C(
      'scope.location-sentinel',
      'T15',
      'mutation',
      'MS_UPDATE.cs:8815-8820 (NextDm :8247-8265, no CO_YEAR in any statement, B154) plus safe tenant/company/location containment',
      async (ctx) =>
        approvalLifecycle(ctx, async (result) => {
          const sentinels = result.after.filter((row) =>
            /OTHER-LC|EARLIER-YR/u.test(String(row.tag)),
          );
          assert.deepEqual(
            sentinels.map((row) => [row.tag, row.flag]),
            [
              ['DRF-EARLIER-YR', 'N'],
              ['DRF-OTHER-LC', 'Y'],
              ['DRF-EARLIER-YR', 'Y'],
              ['DRF-OTHER-LC', 'N'],
            ],
          );
          return {
            observation:
              'the other location stays unchanged; the earlier year issue (unconsumed) is re-marked N and its tag Y',
            expected: ['N', 'Y', 'Y', 'N'],
            database: sentinels,
            downstream: 'selected location, every year',
          };
        }),
    ),
    C(
      'scope.defaulter-repair-all-locations',
      'T15',
      'mutation',
      'MS_UPDATE.cs:8608 repairs NULL DEFAULTER_AC in every location of the company; MS_UPDATE.cs:7214 repairs AC_MAIN_GR only in the session location',
      async (ctx) => {
        const accounts = () =>
          ctx.rows(
            `SELECT row_id::text id,"AC_CODE" code,"LC_CODE" lc,"AC_GR" gr,"AC_MAIN_GR" mg,"DEFAULTER_AC" df
               FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY row_id`,
          );
        const original = await accounts();
        // The preview lists the first 20 accounts by code, so take the two that sort first.
        const [here, there] = original
          .filter((row) => row.lc === '01')
          .sort((x, y) => (x.code < y.code ? -1 : 1));
        assert.ok(here && there, 'two accounts in the session location');
        try {
          // The account group owns main group M1. Both accounts drift to Z and lose their defaulter flag; one of them
          // sits in location 02, which is not the session location (01).
          await exec(
            ctx,
            `INSERT INTO "AC_GROUP"(tenant_id,"CO_CODE","AC_GR","AC_MAIN_GR") VALUES ($1,'01','DRG','M1')`,
          );
          await exec(
            ctx,
            `UPDATE "AC_MAST" SET "AC_GR"='DRG',"AC_MAIN_GR"='Z',"DEFAULTER_AC"=NULL
              WHERE tenant_id=$1 AND row_id IN ($2::bigint,$3::bigint)`,
            here.id,
            there.id,
          );
          await exec(
            ctx,
            `UPDATE "AC_MAST" SET "LC_CODE"='02' WHERE tenant_id=$1 AND row_id=$2::bigint`,
            there.id,
          );
          const before = await accounts();
          const { page } = await ctx.session();
          await openScreen(page);
          const [previewResponse] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/data-refresh-field-update/preview'),
            ),
            page.getByRole('button', { name: 'Field Update', exact: true }).click(),
          ]);
          assert.equal(previewResponse.status(), 200, await previewResponse.text());
          const preview = await previewResponse.json();
          const mine = preview.samples.filter(
            (line) =>
              line.startsWith(`Account ${here.code}:`) || line.startsWith(`Account ${there.code}:`),
          );
          assert.deepEqual(
            mine.sort(),
            [
              `Account ${here.code}: main group Z should be M1; defaulter flag is blank and should be N`,
              `Account ${there.code}: defaulter flag is blank and should be N`,
            ].sort(),
          );
          await page.getByRole('heading', { name: 'Field Update preview', exact: true }).waitFor();
          const [applyResponse] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/data-refresh-field-update/apply'),
            ),
            page.getByRole('button', { name: 'Apply Field Update', exact: true }).click(),
          ]);
          assert.equal(applyResponse.status(), 200, await applyResponse.text());
          await page
            .getByText('Field Is Update ok....Please Re open Software', { exact: true })
            .waitFor();
          const after = await accounts();
          const pick = (rows, id) => rows.find((row) => row.id === id);
          const sessionRow = pick(after, here.id);
          const otherRow = pick(after, there.id);
          assert.deepEqual([sessionRow.mg, sessionRow.df], ['M1', 'N']);
          assert.deepEqual([otherRow.lc, otherRow.mg, otherRow.df], ['02', 'Z', 'N']);
          return {
            observation: `${there.code} in location 02: defaulter NULL -> N, main group Z kept; ${here.code} in location 01: both repaired`,
            expected: { location02: ['Z', 'N'], location01: ['M1', 'N'] },
            database: {
              before: [pick(before, here.id), pick(before, there.id)],
              after: [sessionRow, otherRow],
            },
            downstream: { previewSamples: mine },
          };
        } finally {
          for (const row of original)
            await exec(
              ctx,
              `UPDATE "AC_MAST" SET "LC_CODE"=$3,"AC_GR"=$4,"AC_MAIN_GR"=$5,"DEFAULTER_AC"=$6
                WHERE tenant_id=$1 AND row_id=$2::bigint`,
              row.id,
              row.lc,
              row.gr,
              row.mg,
              row.df,
            );
          await exec(
            ctx,
            `DELETE FROM "AC_GROUP" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_GR"='DRG'`,
          );
        }
      },
    ),
    C(
      'output.message-and-history',
      'T16',
      'output',
      'MS_UPDATE.cs:8821: exact message; this maintenance screen has no PDF/CSV output',
      async (ctx) =>
        approvalLifecycle(ctx, async ({ page }) => {
          const text = await page
            .getByText('Approval Refersh Process Complete.', { exact: true })
            .innerText();
          const history = await page.getByRole('table').last().innerText();
          assert.match(history, /Approval Adj/);
          assert.match(history, /Applied/);
          return { observation: `${text}; history rendered`, expected: text, output: history };
        }),
    ),
    C(
      'keyboard.native-order-no-secret-shortcut',
      'T17',
      'mutation',
      'MS_UPDATE.cs:1371-1504,1606-1615,2275-2301: desktop tab order; Ctrl+O tools excluded by D-REF-1',
      async (ctx) =>
        withApprovalFixtures(ctx, async () => {
          const before = await flags(ctx);
          const expectedDiffs = await approvalOracle(ctx);
          const { page } = await ctx.session();
          await openScreen(page);
          await page.getByRole('button', { name: 'Account', exact: true }).focus();
          const order = [];
          for (let index = 0; index < captions.length; index++) {
            order.push(await page.evaluate(() => document.activeElement?.textContent?.trim()));
            if (index < captions.length - 1) await page.keyboard.press('Tab');
          }
          assert.deepEqual(order, captions);
          await page.keyboard.press('Control+O');
          for (const name of hidden)
            assert.equal(await page.getByText(name, { exact: true }).count(), 0);

          const operation = page.getByRole('button', { name: 'Approval Adj', exact: true });
          await operation.focus();
          const [previewResponse] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/approval-reconcile/preview'),
            ),
            page.keyboard.press('Enter'),
          ]);
          assert.equal(previewResponse.status(), 200);
          const preview = await previewResponse.json();
          assert.deepEqual(preview.diffs, expectedDiffs);
          const heading = page.getByRole('heading', { name: 'Approval Adj preview', exact: true });
          await heading.waitFor();
          await page.waitForFunction(
            (element) => document.activeElement === element,
            await heading.elementHandle(),
          );

          const apply = page.getByRole('button', { name: 'Apply Approval Adj', exact: true });
          await apply.waitFor();
          await page.waitForFunction(
            (element) => !(element instanceof HTMLButtonElement) || !element.disabled,
            await apply.elementHandle(),
          );
          await page.keyboard.press('Tab');
          assert.equal(await apply.evaluate((element) => document.activeElement === element), true);
          const [applyResponse] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/approval-reconcile/apply'),
            ),
            page.keyboard.press('Enter'),
          ]);
          assert.equal(applyResponse.status(), 200);
          assert.deepEqual((await applyResponse.json()).applied, expectedDiffs);
          await page.getByText('Approval Refersh Process Complete.', { exact: true }).waitFor();
          await page.waitForFunction(
            (element) => document.activeElement === element,
            await operation.elementHandle(),
          );

          const after = await flags(ctx);
          assertApprovalFixture(after);
          return {
            observation: `Tab order ${order.join(' → ')}; focus Approval Adj → preview heading → Apply → Approval Adj; Ctrl+O inert`,
            expected: { captions, diffs: expectedDiffs },
            database: { before, after },
            downstream: 'successful apply restored focus to its originating operation',
          };
        }),
    ),
    blocked(
      'journey.account-full-builder',
      'T18',
      'MS_UPDATE.cs:2334-2669; playbook J23',
      'Partly built: per the owner decision of 27 Nov 2026 Account is check-and-repair per voucher family, and Contra and Fine Jv apply (case account.contra-check-and-repair), Cash/Bank, Purchase and Sales apply too after their real desktop replay check (cases account.cash-bank-check-and-repair, account.purchase-check-and-repair, account.sales-check-and-repair), and Purchase Return and Sales Return check only; the other families remain. The desktop Account button deletes AC_DATA, ROJ_MEL_DATA, TAX_DATA, DHRN_DATA and re-posts every voucher of the year through about 120 builder methods (Ac_Ledr 55, Ac_Rojmel 44, Ac_Tax 48; MS_UPDATE.cs:2401-2663). The web writes those rows inside each voucher save with its own posting rules, so an equal rebuild needs a per-voucher-type re-posting engine the web does not have. D-REF-3 (owner, 2 Nov 2026) says ship preview-only when the effect cannot be reproduced exactly. The proven prefix (book flags, clearing dates, bank reconciliation) is applied by the advanced operation ledger-normalise, covered by dataRepair.db.test.ts. Owner question: approve a re-posting engine, or accept preview-only for good.',
    ),
    C(
      'stock.check-by-area',
      'T18',
      'read-only',
      'MS_UPDATE.cs:2671-3047 StockRefresh; Purc_Stk Ac_Stock.cs:141-143; StockRefresh deletes LOT_DETL first (MS_UPDATE.cs:2865) and PrKr_Lot (Ac_Stock.cs:625) builds lots only for lines with a lot number: the check lists a voucher whose stock and lot rows differ from what the desktop would write, says what it covers, and writes nothing',
      async (ctx) => {
        const date = `${startYear}-06-10`;
        const cleanup = async () => {
          for (const table of ['MAIN_STOCK', 'PR_DETL', 'LOT_DETL'])
            await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='ZS1'`);
          await exec(ctx, `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='ZS1'`);
        };
        await cleanup();
        try {
          const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-stock-check'));
          // The run's one company is shared: modules that run earlier (purchase, purchase-return) leave purchase
          // vouchers of their own, some of which the check rightly lists (a tag's columns changed in the database,
          // for one). The case owns book ZS1 alone, so it counts what its voucher adds to the area and finds that
          // voucher by its key, whatever else the area lists.
          const before = await page.request.get(`/api${previewPath('data-refresh-stock')}`);
          assert.equal(before.status(), 200, await before.text());
          const baseline = (await before.json()).detail.stock.areas.find(
            (a) => a.area === 'purchase',
          ).summary;
          await exec(
            ctx,
            `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","DATA_TYPE")
             VALUES ($1,'01','01','ZS1','Stock check book','ZPR','PURCHASE','I','Y','A')`,
          );
          await exec(
            ctx,
            `INSERT INTO "PR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","WITH_STOCK","ITM_PCS","ITM_GWT","ITM_NWT")
             VALUES ($1,'01','01',$2,'ZS1','ZS001',1,$3::date,'G','N','Y',1,2,1.9)`,
            YEAR,
            date,
          );
          await exec(
            ctx,
            `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","IT_CODE","TAG_NO","TR_TYPE","ITM_SIGN","ITM_NWT")
             VALUES ($1,'01','01',$2,'ZS1','ZS001',1,1,$3::date,'G','N','P','+',9)`,
            YEAR,
            date,
          );
          // A lot row the line has no lot number for: a desktop Stock Refresh deletes it and does not build it again.
          await exec(
            ctx,
            `INSERT INTO "LOT_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","LOT_NO")
             VALUES ($1,'01','01',$2,'ZS1','ZS001',1,'L9')`,
            YEAR,
          );
          const fits = await atDesktopSize(page);
          await openScreen(page);
          const fingerprint = await tenantFingerprint(ctx);
          const [response] = await Promise.all([
            page.waitForResponse((value) => isApi(value, previewPath('data-refresh-stock'))),
            page.getByRole('button', { name: 'Stock', exact: true }).click(),
          ]);
          assert.equal(response.request().method(), 'GET', 'a check is read, not posted');
          assert.equal(response.status(), 200, await response.text());
          const preview = await response.json();
          assert.equal(preview.applyAvailable, false);
          const purchase = preview.detail.stock.areas.find((a) => a.area === 'purchase');
          assert.equal(
            purchase.summary.differs,
            baseline.differs + 1,
            'the case voucher alone is added',
          );
          assert.equal(purchase.summary.total, baseline.total + 1);
          // The preview lists the first page; the area's own list (what the screen pages through) has every voucher.
          const differing = [];
          for (let offset = 0; offset < purchase.summary.differs; offset += 100) {
            const listed = await page.request.get(
              `/api/utilities/data-refresh/stock/purchase/vouchers?status=differs&limit=100&offset=${offset}`,
            );
            assert.equal(listed.status(), 200, await listed.text());
            differing.push(...(await listed.json()).vouchers);
          }
          assert.equal(differing.length, purchase.summary.differs);
          const found = differing.find((v) => v.coBook === 'ZS1');
          assert.deepEqual(
            differing.filter((v) => v.coBook === 'ZS1').map((v) => [v.coBook, v.vchNo, v.status]),
            [['ZS1', 'ZS001', 'differs']],
          );
          assert.deepEqual(found.onlyStored, ['LOT_DETL 1']);
          // The result says what it covers: every step of the Lite voucher types, and the corrections made first.
          assert.deepEqual(preview.detail.stock.coverage.builders, {
            total: 74,
            checked: 24,
            notLite: 50,
          });
          await page.getByRole('heading', { name: 'Stock check by area', exact: true }).waitFor();
          const row = page.locator('tr[data-area="purchase"]');
          assert.equal(
            (await row.locator('td[data-status="differs"]').innerText()).trim(),
            String(baseline.differs + 1),
          );
          await row.getByRole('button', { name: 'Show the Purchase vouchers' }).click();
          const voucher = page.locator('tr[data-voucher="ZS1/ZS001"]');
          // Twenty vouchers a page, in book order: page on as the operator would until the case's voucher shows.
          await page
            .getByRole('table', { name: 'Purchase vouchers that need attention' })
            .waitFor();
          for (let turns = 0; !(await voucher.count()) && turns < 20; turns++) {
            const next = page.getByRole('button', { name: 'Next vouchers', exact: true });
            assert.ok((await next.count()) && (await next.isEnabled()), 'ZS1/ZS001 is listed');
            await Promise.all([
              page.waitForResponse((value) =>
                apiPath(value).startsWith('/api/utilities/data-refresh/stock/purchase/vouchers'),
              ),
              next.click(),
            ]);
          }
          await voucher.waitFor();
          assert.match(await voucher.innerText(), /Differs/);
          assert.match(await voucher.innerText(), /net weight/);
          assert.match(await voucher.innerText(), /1 lot row\(s\) extra/);
          const coverage = page.locator('[data-testid="stock-coverage"]');
          await coverage
            .getByRole('heading', { name: 'What this check covers', exact: true })
            .waitFor();
          assert.match(
            await coverage.innerText(),
            /every step of the desktop.s Stock Refresh for the vouchers the Lite edition makes \(24 of its 74 steps\)/,
          );
          await coverage
            .getByText(/50 steps for voucher types the Lite edition does not make are not checked/)
            .click();
          await coverage.getByText(/^Karigar issue$/).waitFor();
          await coverage.getByText(/corrections the desktop makes first/).click();
          await coverage.getByText(/Table code of sale lines \(1\): 1 made here first/).waitFor();
          await fits();
          // The screen shows plain words, never a source file or a table name.
          const text = await page.locator('main[aria-busy]').innerText();
          assert.doesNotMatch(
            text,
            /MS_UPDATE|Ac_Stock|\.cs:\d|MAIN_STOCK|PR_DETL|LOT_DETL|DM_DATA|builder/,
          );
          await page.getByText(/Preview only:/).waitFor();
          assert.equal(
            await page.getByRole('button', { name: 'Apply Stock', exact: true }).count(),
            0,
          );
          // Looking at the check wrote nothing: not a business row, not a run record.
          assert.deepEqual(changedTables(fingerprint, await tenantFingerprint(ctx)), []);
          return {
            observation:
              'Stock listed the purchase voucher ZS1/ZS001 as differing in net weight and by one extra lot row, said it reads 24 of the 74 steps, the ones of the Lite voucher types, and named the 50 others, listed the corrections it makes first, offered no Apply, and wrote no row at all',
            expected: { area: 'purchase', differs: 1, checked: 24, of: 74, extraLotRows: 1 },
          };
        } finally {
          await cleanup();
        }
      },
    ),
    C(
      'stock.repair-by-area',
      'T18',
      'read-only',
      'MS_UPDATE.cs:2671-3047 StockRefresh, Sale_Stk Ac_Stock.cs:114: the Stock action offers a repair one area at a time that previews the vouchers whose stock differs from the rows the desktop builds; Apply of an area stays off until a real-year replay of it shows no difference (owner decision D11), and the preview changes no stock row',
      async (ctx) => {
        const date = `${startYear}-06-10`;
        const cleanup = async () => {
          for (const table of ['MAIN_STOCK', 'SL_DETL'])
            await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='ZS2'`);
          await exec(ctx, `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='ZS2'`);
        };
        await cleanup();
        try {
          await exec(
            ctx,
            `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","DATA_TYPE")
             VALUES ($1,'01','01','ZS2','Stock repair book','ZSL','SALES','O','Y','A')`,
          );
          await exec(
            ctx,
            `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","TBL_CODE","ITM_PCS","ITM_GWT","ITM_NWT")
             VALUES ($1,'01','01',$2,'ZS2','ZS201',1,$3::date,'G','N','001',1,2,1.9)`,
            YEAR,
            date,
          );
          // The stock row a sale of net 1.9 should have, stored with a net weight of 9.
          await exec(
            ctx,
            `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE","IT_CODE","TAG_NO","TR_TYPE","ITM_SIGN","ITM_NWT")
             VALUES ($1,'01','01',$2,'ZS2','ZS201',3,1,$3::date,'G','N','S','-',9)`,
            YEAR,
            date,
          );
          const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-stock-repair'));
          const fits = await atDesktopSize(page);
          await openScreen(page);
          await page.getByRole('button', { name: 'Stock', exact: true }).click();
          await page.getByRole('heading', { name: 'Stock repair by area', exact: true }).waitFor();
          const stockBefore = await ctx.owner.$queryRawUnsafe(
            `SELECT to_jsonb(t)::text r FROM "MAIN_STOCK" t WHERE tenant_id=$1 AND "CO_BOOK"='ZS2' ORDER BY row_id`,
            ctx.tenantId,
          );
          await page.getByLabel('Area', { exact: true }).selectOption({ label: 'Sales' });
          const [response] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/data-refresh-stock-sales/preview'),
            ),
            page.getByRole('button', { name: 'Check vouchers', exact: true }).click(),
          ]);
          assert.equal(response.status(), 200, await response.text());
          const preview = await response.json();
          assert.equal(preview.applyAvailable, false);
          assert.match(preview.blockedReason, /real year/);
          const found = preview.detail.vouchers.find((v) => v.coBook === 'ZS2');
          assert.ok(found, 'the sale with the wrong stock row is listed');
          assert.equal(found.status, 'differs');
          await page.getByRole('heading', { name: 'Sales check', exact: true }).waitFor();
          const voucher = page.locator('tr[data-voucher="ZS2/ZS201"]');
          await voucher.waitFor();
          assert.match(await voucher.innerText(), /net weight/);
          await page.getByText(/Apply not available until verified: Sales stock repair/).waitFor();
          assert.equal(
            await page.getByRole('button', { name: 'Apply Sales repair', exact: true }).count(),
            0,
          );
          await fits();
          const stockAfter = await ctx.owner.$queryRawUnsafe(
            `SELECT to_jsonb(t)::text r FROM "MAIN_STOCK" t WHERE tenant_id=$1 AND "CO_BOOK"='ZS2' ORDER BY row_id`,
            ctx.tenantId,
          );
          assert.deepEqual(stockAfter, stockBefore, 'the preview changed no stock row');
          return {
            observation:
              'Stock repair by area listed sale ZS2/ZS201 as differing in net weight, said the Sales repair is off until a real year checks clean, offered no Apply, fitted 1366x768 and changed no stock row',
            expected: { area: 'sales', status: 'differs', applyAvailable: false },
          };
        } finally {
          await cleanup();
        }
      },
    ),
    C(
      'stock.repair-by-area-verified',
      'T18',
      'read-only',
      'MS_UPDATE.cs:2671-3047 StockRefresh, Purc_Stk Ac_Stock.cs:141-143: an area whose real-year replay showed no difference (owner decision D11; Windows lab, wholesale, purchase and sales-order, WIN2-VERIFY-2 R1 / WIN2-VERIFY-3 R2) offers its repair: the Purchase check answers with apply available and the screen shows no "not available until verified" notice',
      async (ctx) => {
        const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-stock-verified'));
        const fits = await atDesktopSize(page);
        await openScreen(page);
        await page.getByRole('button', { name: 'Stock', exact: true }).click();
        await page.getByRole('heading', { name: 'Stock repair by area', exact: true }).waitFor();
        await page.getByLabel('Area', { exact: true }).selectOption({ label: 'Purchase' });
        const [response] = await Promise.all([
          page.waitForResponse((value) =>
            isApi(value, '/utilities/data-refresh/data-refresh-stock-purchase/preview'),
          ),
          page.getByRole('button', { name: 'Check vouchers', exact: true }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        const preview = await response.json();
        assert.equal(preview.applyAvailable, true);
        assert.equal(preview.blockedReason ?? null, null);
        await page.getByRole('heading', { name: 'Purchase check', exact: true }).waitFor();
        assert.equal(
          await page.getByText(/Apply not available until verified: Purchase stock repair/).count(),
          0,
        );
        await fits();
        return {
          observation:
            'Stock repair by area, Purchase: the check answered with apply available and no blocked reason, and the screen showed no "not available until verified" notice',
          expected: { area: 'purchase', applyAvailable: true },
        };
      },
    ),
    C(
      'old-field.checked-against-data',
      'T18',
      'read-only',
      'MS_UPDATE.cs:9412-32332 btnFildUpdate2_Click: the 427 statements that change or add business rows are read against the company data; MS_UPDATE.cs:17205 back-fills an empty RATE_CUT_ISU.HM_FINE with 0',
      async (ctx) => {
        const cleanup = () =>
          exec(ctx, `DELETE FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='ZOF'`);
        await cleanup();
        try {
          await exec(
            ctx,
            `INSERT INTO "RATE_CUT_ISU"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","HM_FINE")
             VALUES ($1,'01','01',$2,'ZOF','ZOF01',1,NULL)`,
            YEAR,
          );
          const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-old-field'));
          const fits = await atDesktopSize(page);
          await openScreen(page);
          const before = await tenantFingerprint(ctx);
          const [response] = await Promise.all([
            page.waitForResponse((value) => isApi(value, previewPath('data-refresh-old-field'))),
            page.getByRole('button', { name: 'Old Field', exact: true }).click(),
          ]);
          assert.equal(response.request().method(), 'GET', 'a check is read, not posted');
          assert.equal(response.status(), 200, await response.text());
          const preview = await response.json();
          assert.deepEqual(preview.diffs, []);
          assert.equal(preview.applyAvailable, false);
          const detail = preview.detail.oldField;
          assert.equal(detail.statements, 427);
          assert.equal(detail.counts.unread, 0, 'every statement was read against the data');
          assert.ok(detail.counts.changes >= 1);
          await page
            .getByRole('heading', { name: 'Old Field checked against your data' })
            .waitFor();
          await page
            .getByText(/427 of them change or add business records, and each was checked/)
            .first()
            .waitFor();
          await page
            .getByText(/^Records of your data would change\. They are listed below/)
            .waitFor();
          const outcome = page.locator('tr[data-outcome="changes"]');
          assert.match(await outcome.innerText(), /would change records of your data/);
          await page
            .locator('[data-testid="old-field-findings"] li')
            .filter({
              hasText: /^Wholesale lines: \d+ row\(s\), empty values the desktop fills in$/,
            })
            .waitFor();
          await fits();
          await page.getByText(/Preview only:/).waitFor();
          assert.equal(
            await page.getByRole('button', { name: 'Apply Old Field', exact: true }).count(),
            0,
          );
          const text = await page.locator('main[aria-busy]').innerText();
          assert.doesNotMatch(
            text,
            /MS_UPDATE|classification-pending|milestone|btnFildUpdate|RATE_CUT_ISU|HM_FINE/,
          );
          assert.deepEqual(changedTables(before, await tenantFingerprint(ctx)), []);
          return {
            observation:
              'Old Field read the 427 statements that change business records against the company data, listed the wholesale line with an empty value the desktop fills in, in plain words, offered no Apply, and wrote no row at all',
            expected: { statements: 427, unread: 0 },
          };
        } finally {
          await cleanup();
        }
      },
    ),
    C(
      'history.undo-account-repair',
      'T07',
      'mutation',
      'Undo of an applied Account repair (G48): the rows MS_UPDATE.cs:2334-2398 replaced are put back exactly; Contra_Ledr Ac_Ledr.cs:840-848',
      async (ctx) => {
        let proof;
        const result = await accountFamilyLifecycle(
          ctx,
          'contra',
          async ({ page, vchNo, coBook, writer, repaired, checksum, operation }) => {
            assert.deepEqual(repaired, writer);
            const damagedRows = (
              await ctx.rows(
                `SELECT "DR_AMT"::float d FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "DR_AMT"<>0`,
                coBook,
                vchNo,
              )
            ).map((r) => r.d);
            const fits = await atDesktopSize(page);
            const undoButton = page.getByRole('button', {
              name: /^Undo the Account: contra repair/,
            });
            await undoButton.first().waitFor();
            await undoButton.first().click();
            await page.getByRole('heading', { name: 'Undo the Account: contra repair' }).waitFor();
            assert.equal(
              await page.getByRole('button', { name: 'Undo this repair' }).isDisabled(),
              true,
            );
            await fits();
            await page.locator('#undo-reason').fill('put the postings back as they were');
            await page.locator('#undo-confirmation').fill(`undo ${operation} 01`);
            await page.locator('#undo-backup').fill(checksum);
            await page.locator('#undo-password').fill(process.env.FEATURE_E2E_PASSWORD ?? '');
            const [undoResponse] = await Promise.all([
              page.waitForResponse((value) =>
                /\/utilities\/data-refresh\/runs\/\d+\/undo$/.test(apiPath(value)),
              ),
              page.getByRole('button', { name: 'Undo this repair' }).click(),
            ]);
            assert.equal(undoResponse.status(), 200, await undoResponse.text());
            await page.getByText(/repair was undone/).waitFor();
            const restored = (
              await ctx.rows(
                `SELECT "DR_AMT"::float d FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "DR_AMT"<>0`,
                coBook,
                vchNo,
              )
            ).map((r) => r.d);
            assert.notDeepEqual(restored, damagedRows, 'the undo changed the repaired amount');
            assert.equal(restored.length, damagedRows.length);
            // The state before the repair: the amounts the writer posted, each raised by the damage of 1.
            const byValue = (x, y) => x - y;
            const writerAmounts = writer.AC_DATA.map((row) => Number(row.r.DR_AMT)).filter(
              (n) => n !== 0,
            );
            assert.deepEqual(
              restored.map(Number).sort(byValue),
              writerAmounts.map((n) => n + 1).sort(byValue),
              `restored ${JSON.stringify(restored)} damaged ${JSON.stringify(damagedRows)} writer ${JSON.stringify(writerAmounts)}`,
            );
            const historyPanel = page.locator('section[aria-labelledby="history-heading"]');
            await historyPanel.getByText('Undone', { exact: true }).first().waitFor();
            const history = await historyPanel.innerText();
            assert.match(history, /Undone/);
            assert.equal(await undoButton.count(), 0, 'an undone run offers no second undo');
            proof = { restored, damagedRows };
          },
        );
        return {
          observation: `Contra ${result.vchNo}: the repair was undone from the history; the repaired rows were replaced by the rows it had replaced, and the run shows Undone`,
          expected: proof.restored,
          database: proof,
          downstream: 'a second undo is not offered',
        };
      },
    ),
    C(
      'old-field.clearing-dates-fill-and-undo',
      'T07',
      'mutation',
      'Old Field gives every cash and bank line with no clearing date its voucher date (MS_UPDATE.cs:21551, UPDATE CASH_DATA SET CLR_DATE = VCH_DATE WHERE CLR_DATE Is NULL; Account does the same at :2336). The desktop has no button for it, so the web offers it under Old Field, with undo',
      async (ctx) => {
        const date = `${startYear}-06-10`;
        const clearing = () =>
          ctx.rows(
            `SELECT "VCH_DATE"::date::text vch,"CLR_DATE"::date::text clr FROM "CASH_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"='ZC1' AND "VCH_NO"='ZC001'`,
          );
        const cleanup = () =>
          exec(ctx, `DELETE FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='ZC1'`);
        await cleanup();
        try {
          await exec(
            ctx,
            `INSERT INTO "CASH_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","CLR_DATE","REC_AMT")
             VALUES ($1,'01','01',$2,'ZC1','ZC001',1,$3::date,NULL,1)`,
            YEAR,
            date,
          );
          const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-clearing-dates'));
          const fits = await atDesktopSize(page);
          await openScreen(page);
          // The six desktop buttons stay six; the follow-up sits in its own group.
          assert.equal(
            await page
              .getByRole('group', { name: 'Data refresh operations' })
              .getByRole('button')
              .count(),
            6,
          );
          const [preview] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/data-refresh-clearing-date/preview'),
            ),
            page
              .getByRole('group', { name: 'Old Field follow-up' })
              .getByRole('button', { name: 'Clearing Dates', exact: true })
              .click(),
          ]);
          assert.equal(preview.status(), 200, await preview.text());
          await page
            .getByText(/cash and bank voucher line\(s\) have no clearing date/)
            .first()
            .waitFor();
          await fits();
          const [applied] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/data-refresh-clearing-date/apply'),
            ),
            page.getByRole('button', { name: 'Apply Clearing Dates', exact: true }).click(),
          ]);
          assert.equal(applied.status(), 200, await applied.text());
          const filled = await clearing();
          assert.deepEqual(filled, [{ vch: date, clr: date }]);
          await page
            .getByRole('button', { name: /^Undo the Clearing Dates repair/ })
            .first()
            .click();
          const [undone] = await Promise.all([
            page.waitForResponse((value) =>
              /\/utilities\/data-refresh\/runs\/\d+\/undo$/.test(apiPath(value)),
            ),
            page.getByRole('button', { name: 'Undo this repair' }).click(),
          ]);
          assert.equal(undone.status(), 200, await undone.text());
          await page.getByText(/Clearing Dates repair was undone/).waitFor();
          const restored = await clearing();
          assert.deepEqual(restored, [{ vch: date, clr: null }]);
          const [run] = await ctx.rows(
            `SELECT state FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id='data-refresh-clearing-date'
               ORDER BY row_id DESC LIMIT 1`,
          );
          assert.equal(run?.state, 'undone');
          return {
            observation:
              'A cash line with no clearing date was given its voucher date by Clearing Dates, and the undo put the empty date back',
            expected: { filled: date, undone: null },
            database: { afterApply: filled, afterUndo: restored, run: run.state },
            downstream:
              'CASH_DATA.CLR_DATE filled then restored to NULL; the repair run is recorded as undone',
          };
        } finally {
          await cleanup();
        }
      },
    ),
    C(
      'history.undo-field-update',
      'T07',
      'mutation',
      'Undo of an applied Field Update (G48): AC_MAST.AC_MAIN_GR (MS_UPDATE.cs:7214) and DEFAULTER_AC (MS_UPDATE.cs:8608) go back to the values the apply replaced',
      async (ctx) => {
        const accounts = () =>
          ctx.rows(
            `SELECT row_id::text id,"AC_CODE" code,"LC_CODE" lc,"AC_GR" gr,"AC_MAIN_GR" mg,"DEFAULTER_AC" df
               FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY row_id`,
          );
        const original = await accounts();
        const target = original
          .filter((row) => row.lc === '01')
          .sort((x, y) => (x.code < y.code ? -1 : 1))[0];
        assert.ok(target, 'an account in the session location');
        try {
          await exec(
            ctx,
            `INSERT INTO "AC_GROUP"(tenant_id,"CO_CODE","AC_GR","AC_MAIN_GR") VALUES ($1,'01','DRU','M2')`,
          );
          await exec(
            ctx,
            `UPDATE "AC_MAST" SET "AC_GR"='DRU',"AC_MAIN_GR"='Z',"DEFAULTER_AC"=NULL
              WHERE tenant_id=$1 AND row_id=$2::bigint`,
            target.id,
          );
          const before = await accounts();
          const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-field-undo'));
          const fits = await atDesktopSize(page);
          await openScreen(page);
          const [previewResponse] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/data-refresh-field-update/preview'),
            ),
            page.getByRole('button', { name: 'Field Update', exact: true }).click(),
          ]);
          assert.equal(previewResponse.status(), 200, await previewResponse.text());
          const [applyResponse] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/data-refresh-field-update/apply'),
            ),
            page.getByRole('button', { name: 'Apply Field Update', exact: true }).click(),
          ]);
          assert.equal(applyResponse.status(), 200, await applyResponse.text());
          const repaired = (await accounts()).find((row) => row.id === target.id);
          // Main group M2, not the M1 of the other case: an identical preview of an earlier run would be answered as a replay.
          assert.deepEqual([repaired.mg, repaired.df], ['M2', 'N'], JSON.stringify(repaired));

          // The applied run offers Undo; a Field Update asks for no password or backup.
          const undoButton = page.getByRole('button', { name: /^Undo the Field Update repair/ });
          await undoButton.first().click();
          await page.getByRole('heading', { name: 'Undo the Field Update repair' }).waitFor();
          assert.equal(await page.locator('#undo-password').count(), 0);
          assert.equal(
            await page.getByRole('button', { name: 'Undo this repair' }).isEnabled(),
            true,
          );
          await fits();
          const [undoResponse] = await Promise.all([
            page.waitForResponse((value) =>
              /\/utilities\/data-refresh\/runs\/\d+\/undo$/.test(apiPath(value)),
            ),
            page.getByRole('button', { name: 'Undo this repair' }).click(),
          ]);
          assert.equal(undoResponse.status(), 200, await undoResponse.text());
          await page.getByText(/Field Update repair was undone/).waitFor();
          // Every account is back as it was before the apply, the seeded ones included.
          const restored = await accounts();
          assert.deepEqual(
            restored.filter((row, i) => JSON.stringify(row) !== JSON.stringify(before[i])),
            [],
            'accounts that differ from before the apply',
          );
          const history = page.locator('section[aria-labelledby="history-heading"]');
          await history.getByText('Undone', { exact: true }).first().waitFor();
          return {
            observation: `${target.code}: main group Z and a blank defaulter flag were repaired to M2 and N, then the undo put Z and the blank flag back; no other account changed`,
            expected: {
              repaired: ['M2', 'N'],
              restored: [before.find((r) => r.id === target.id).mg, null],
            },
            database: { before: before.find((r) => r.id === target.id), repaired },
            downstream: 'History shows the run as Undone',
          };
        } finally {
          for (const row of original)
            await exec(
              ctx,
              `UPDATE "AC_MAST" SET "LC_CODE"=$3,"AC_GR"=$4,"AC_MAIN_GR"=$5,"DEFAULTER_AC"=$6
                WHERE tenant_id=$1 AND row_id=$2::bigint`,
              row.id,
              row.lc,
              row.gr,
              row.mg,
              row.df,
            );
          await exec(
            ctx,
            `DELETE FROM "AC_GROUP" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_GR"='DRU'`,
          );
        }
      },
    ),
    C(
      'journey.image-semantic-migration',
      'T18',
      'mutation',
      'MS_UPDATE.cs:8825-9038 (J23): the desktop action is schema work only (side database, TAG_IMAGE_DATA, flag columns); the web schema is migration-owned, so the action changes no business row and runs no DDL',
      async (ctx) => {
        const columns = () =>
          ctx.rows(
            `SELECT column_name FROM information_schema.columns
              WHERE table_schema='public' AND table_name='TAG_IMAGE_DATA' AND $1::text IS NOT NULL ORDER BY ordinal_position`,
          );
        await exec(ctx, `DELETE FROM "TAG_IMAGE_DATA" WHERE tenant_id=$1 AND "TAG_NO"='DRF-IMG'`);
        await exec(
          ctx,
          `INSERT INTO "TAG_IMAGE_DATA"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IMAGE_TYPE") VALUES ($1,'01','01','DRF-IMG',1,'T')`,
        );
        try {
          const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-image'));
          await openScreen(page);
          const schema = await columns();
          const before = await tenantFingerprint(ctx);
          const [response] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/data-refresh-image-data/preview'),
            ),
            page.getByRole('button', { name: 'Image Data', exact: true }).click(),
          ]);
          assert.equal(response.status(), 200, await response.text());
          const preview = await response.json();
          assert.equal(preview.clean, true);
          await page.getByText('No records need adjustment.', { exact: true }).waitFor();
          // A direct apply of the reviewed hash is accepted, writes no business row and returns the audited run.
          const apply = await page.request.post(
            '/api/utilities/data-refresh/data-refresh-image-data/apply',
            { data: { previewHash: preview.previewHash } },
          );
          assert.equal(apply.status(), 200, await apply.text());
          assert.deepEqual((await apply.json()).applied, []);
          const after = await tenantFingerprint(ctx);
          assert.deepEqual(changedTables(before, after), ['data_repair_run']);
          assert.deepEqual(await columns(), schema, 'no runtime DDL: the table keeps its columns');
          const kept = await ctx.rows(
            `SELECT "TAG_NO","VCH_SRNO"::int sr,"IMAGE_TYPE" FROM "TAG_IMAGE_DATA" WHERE tenant_id=$1 AND "TAG_NO"='DRF-IMG'`,
          );
          assert.equal(kept.length, 1);
          return {
            observation:
              'Image Data verified the committed image table, reported nothing to adjust and changed no business row or column',
            expected: { clean: true, changedTables: ['data_repair_run'] },
            database: { kept, schema },
            downstream: { auditOnly: changedTables(before, after) },
          };
        } finally {
          await exec(ctx, `DELETE FROM "TAG_IMAGE_DATA" WHERE tenant_id=$1 AND "TAG_NO"='DRF-IMG'`);
        }
      },
    ),
    C(
      'account.contra-check-and-repair',
      'T07',
      'mutation',
      'Owner decision 2026-11-27 (docs/handbook/web/data-refresh.md): Account is check-and-repair per family; MS_UPDATE.cs:2334-2669 with Contra_Ledr Ac_Ledr.cs:840-848 and Contra_Rojmel Ac_Rojmel.cs:336-340',
      async (ctx) => {
        const result = await accountFamilyLifecycle(ctx, 'contra');
        return {
          observation: `Contra ${result.vchNo}: the check showed the damaged DR_AMT, the apply restored the writer's rows, the second check did not list it`,
          expected: result.first.diffs,
          database: { writer: result.writer, repaired: result.repaired },
          downstream: { secondCheck: result.second.detail.summary },
        };
      },
    ),
    C(
      'account.cash-bank-check-and-repair',
      'T07',
      'mutation',
      'Owner decision 2026-11-27 (docs/handbook/web/data-refresh.md): Account is check-and-repair per family; MS_UPDATE.cs:2470-2476 with Cash_Ledr Ac_Ledr.cs:565-583 and Cash_Rojmel Ac_Rojmel.cs:179-193',
      async (ctx) => {
        const result = await accountFamilyLifecycle(ctx, 'cash-bank');
        return {
          observation: `Cash/Bank payment PAY/${result.vchNo}: the check showed the damaged DR_AMT, Apply rewrote the voucher from its stored entry and the second check matched`,
          expected: result.first.diffs,
          database: { writer: result.writer, repaired: result.repaired },
          downstream: { secondCheck: result.second.detail.summary },
        };
      },
    ),
    C(
      'account.purchase-check-and-repair',
      'T07',
      'mutation',
      'G46: Purc_Ledr Ac_Ledr.cs:377-476; Purc_Rojmel Ac_Rojmel.cs:115-177; Purc_GST Ac_Tax.cs:111-132; Purchase apply enabled after the real-year replay of 28 Nov 2026 (45 match, 6 unverified, 0 differ)',
      async (ctx) => {
        const result = await accountFamilyLifecycle(ctx, 'purchase');
        return {
          observation: `Purchase PR/${result.vchNo}: the check showed the damaged DR_AMT, Apply restored the writer's rows and the second check matched`,
          expected: result.first.diffs,
          database: { writer: result.writer, repaired: result.repaired },
          downstream: { secondCheck: result.second.detail.summary },
        };
      },
    ),
    C(
      'account.sales-check-and-repair',
      'T07',
      'mutation',
      'G46, D10: Sales_Ledr Ac_Ledr.cs:61-172; Sales_Rojmel Ac_Rojmel.cs:61-113; Sales_GST Ac_Tax.cs:92-98; Sales apply enabled after the real-year replay of 28 Nov 2026 (189 sales post the same money)',
      async (ctx) => {
        const result = await accountFamilyLifecycle(ctx, 'sales');
        return {
          observation: `Sales SL/${result.vchNo}: the check showed the damaged DR_AMT, Apply restored the writer's rows and the second check matched`,
          expected: result.first.diffs,
          database: { writer: result.writer, repaired: result.repaired },
          downstream: { secondCheck: result.second.detail.summary },
        };
      },
    ),
    C(
      'account.purchase-return-preview-only',
      'T07',
      'mutation',
      'G45: Purc_Rtn_Ledr Ac_Ledr.cs:481-564; Purc_Rtn_Rojmel Ac_Rojmel.cs:763-796; Purc_Rtn_GST Ac_Tax.cs:229-250; check only until a real-year replay (D11)',
      async (ctx) => {
        const result = await accountFamilyLifecycle(ctx, 'purchase-return');
        return {
          observation: `Purchase Return PRT/${result.vchNo}: the check showed the damaged DR_AMT; Apply was unavailable and a direct apply was refused`,
          expected: result.first.diffs,
          database: { writer: result.writer, unchangedDamaged: result.repaired },
          downstream: { preview: result.second.detail.summary },
        };
      },
    ),
    C(
      'account.party-opening-preview-only',
      'T07',
      'mutation',
      "G45: AcOp_Ledr (MS_UPDATE.cs:2452, Ac_Ledr.cs:9-26) re-posts each party's opening legs from OP_DATA; the web checks one row per party and data type (book 000 voucher 00000 for every party), finds a damaged leg and stays preview only (D11)",
      async (ctx) => {
        const code = 'DRFOP';
        const operation = 'data-refresh-account-party-opening';
        const cols = (
          await ctx.rows(
            `SELECT column_name c FROM information_schema.columns
              WHERE table_schema='public' AND table_name='AC_MAST' AND $1::text IS NOT NULL
                AND column_name NOT IN ('row_id','tenant_id','AC_CODE','AC_NAME')`,
          )
        )
          .map((r) => `"${r.c}"`)
          .join(',');
        await exec(
          ctx,
          `INSERT INTO "AC_MAST"(tenant_id,"AC_CODE","AC_NAME",${cols})
           SELECT tenant_id,$2,'DRF OPENING PARTY',${cols} FROM "AC_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$3 LIMIT 1`,
          code,
          PARTIES.local.code,
        );
        try {
          const { page } = await ctx.session(as(USERS.admin.user, operation));
          await openScreen(page);
          const saved = await page.evaluate(async (acCode) => {
            const response = await fetch('/api/ac-opbl', {
              method: 'POST',
              credentials: 'include',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ acCode, amount: 1234.5, sign: 'D', gold: 2.5, goldSign: 'C' }),
            });
            return { status: response.status, body: await response.text() };
          }, code);
          assert.equal(saved.status, 200, saved.body);
          // AcOp_Ledr: leg 02 (OP_SIGN D, DR_AMT) and leg 03 (gold Cr, '+'), keyed ...00000 + AC_CODE + DATA_TYPE + type.
          const legs = await ctx.rows(
            `SELECT right("LEDR_KEY",2) t,"DR_AMT"::float dr,"FINE_WT"::float fine,"SIGN" sign,"BOOK_NAME" bn
               FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='000' AND "AC_CODE"=$2 ORDER BY "LEDR_KEY"`,
            code,
          );
          assert.deepEqual(
            legs.map((l) => [l.t, l.dr, l.fine, l.sign, l.bn]),
            [
              ['02', 1234.5, 0, '', 'TR_AC_OPBL'],
              ['03', 0, 2.5, '+', 'TR_AC_OPBL'],
            ],
          );
          await exec(
            ctx,
            `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "CO_BOOK"='000' AND "AC_CODE"=$2 AND "DR_AMT"<>0`,
            code,
          );
          const damaged = await ctx.rows(
            `SELECT to_jsonb(t) - 'row_id' r FROM "AC_DATA" t WHERE tenant_id=$1 AND "CO_BOOK"='000' AND "AC_CODE"=$2 ORDER BY "LEDR_KEY"`,
            code,
          );
          const [accountResponse] = await Promise.all([
            page.waitForResponse((value) =>
              isApi(value, '/utilities/data-refresh/data-refresh-account/preview'),
            ),
            page.getByRole('button', { name: 'Account', exact: true }).click(),
          ]);
          assert.equal(accountResponse.status(), 200, await accountResponse.text());
          await page.locator('#account-family').selectOption('party-opening');
          const first = await checkFamily(page, 'party-opening');
          const mine = first.detail.vouchers.find((v) => v.vchNo === `${code}/A`);
          assert.equal(mine?.status, 'differs', JSON.stringify(first.detail.vouchers));
          assert.deepEqual(
            mine.tables.map((t) => [
              t.table,
              t.onlyStored.length,
              t.onlyExpected.length,
              t.changed.length,
            ]),
            [['AC_DATA', 0, 0, 1]],
          );
          await page
            .locator(`tr[data-voucher="000/${code}/A"]`)
            .getByText('Ledger: 0 missing, 0 extra, 1 changed (DR_AMT)')
            .waitFor();
          await page.getByText(/Apply not available until verified/).waitFor();
          const refused = await page.request.post(
            `/api/utilities/data-refresh/${operation}/apply`,
            {
              data: { previewHash: first.previewHash },
            },
          );
          assert.equal(refused.status(), 400);
          assert.equal((await refused.json()).code, 'preview-only');
          const after = await ctx.rows(
            `SELECT to_jsonb(t) - 'row_id' r FROM "AC_DATA" t WHERE tenant_id=$1 AND "CO_BOOK"='000' AND "AC_CODE"=$2 ORDER BY "LEDR_KEY"`,
            code,
          );
          assert.deepEqual(after, damaged);
          return {
            observation: `party ${code}: legs 02/03 posted; the damaged DR_AMT showed as 000/${code}/A differs; apply refused (preview only)`,
            expected: { status: 'differs', changed: 'DR_AMT', apply: 'preview-only' },
            database: { legs, damaged: after },
            downstream: { summary: first.detail.summary },
          };
        } finally {
          await ctx.owner.$transaction(async (tx) => {
            await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
            for (const table of ['AC_DATA', 'OP_DATA', 'OP_DETL', 'AC_MAST'])
              await tx.$executeRawUnsafe(
                `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$2`,
                ctx.tenantId,
                code,
              );
            await tx.$executeRawUnsafe(
              `DELETE FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id=$2`,
              ctx.tenantId,
              operation,
            );
          });
        }
      },
    ),
    C(
      'account.sales-return-preview-only',
      'T07',
      'mutation',
      'G45: SaleReturn_Ledr Ac_Ledr.cs:1321-1396; SaleReturn_RojMel Ac_Rojmel.cs:584-616; Sales_Rtn_GST Ac_Tax.cs:179-204; check only until a real-year replay (D11)',
      async (ctx) => {
        const result = await withoutCashLimit(ctx, () =>
          accountFamilyLifecycle(ctx, 'sales-return'),
        );
        return {
          observation: `Sales Return SRT/${result.vchNo}: the check showed the damaged DR_AMT; Apply was unavailable and a direct apply was refused`,
          expected: result.first.diffs,
          database: { writer: result.writer, unchangedDamaged: result.repaired },
          downstream: { preview: result.second.detail.summary },
        };
      },
    ),
    C(
      'layout.desktop-arrangement-exit-and-escape',
      'T01',
      'read-only',
      'U162: C6-refresh-open-desk.png (Approval Adj alone on top, Account and Stock side by side, a separator, Field Update, Image Data, Old Field stacked); TabIndex Account 1153, Stock 1154, Field Update 1155, Approval Adj 1161, Image Data 1162, Old Field 1169 (MS_UPDATE.cs:1377-1612); MS_UPDATE_KeyDown Esc closes the form (:2302-2305)',
      async (ctx) => {
        const { page } = await ctx.session();
        const fits = await atDesktopSize(page);
        await openScreen(page);
        const box = async (name) => {
          const b = await page.getByRole('button', { name, exact: true }).boundingBox();
          assert.ok(b, `${name} is on screen`);
          return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
        };
        const at = {};
        for (const name of captions) at[name] = await box(name);
        // Approval Adj above Account and Stock, centred over them; Account left of Stock on one line.
        assert.ok(at['Approval Adj'].y < at.Account.y, 'Approval Adj sits above Account');
        assert.equal(at.Account.y, at.Stock.y, 'Account and Stock share a line');
        assert.ok(at.Account.x < at.Stock.x, 'Account is left of Stock');
        assert.ok(
          Math.abs(at['Approval Adj'].x - (at.Account.x + at.Stock.x) / 2) <= 2,
          'Approval Adj is centred over Account and Stock',
        );
        // The separator, then the three stacked in one column.
        const rule = await page.getByTestId('data-refresh-buttons').locator('hr').boundingBox();
        assert.ok(
          rule && rule.y > at.Account.y && rule.y < at['Field Update'].y,
          'separator between',
        );
        assert.ok(at['Field Update'].y < at['Image Data'].y, 'Image Data under Field Update');
        assert.ok(at['Image Data'].y < at['Old Field'].y, 'Old Field under Image Data');
        assert.equal(at['Field Update'].x, at['Image Data'].x);
        assert.equal(at['Image Data'].x, at['Old Field'].x);
        // Tab walks the desktop's TabIndex order, not the screen order.
        await page.getByRole('button', { name: 'Account', exact: true }).focus();
        const order = ['Account'];
        for (let i = 0; i < 5; i++) {
          await page.keyboard.press('Tab');
          order.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ''));
        }
        assert.deepEqual(order, captions);
        await fits();
        // Exit and Esc close the form, back to where it was opened from.
        await page.getByRole('button', { name: 'Exit', exact: true }).click();
        await page.waitForURL((url) => !url.pathname.includes('data-refresh'));
        await openScreen(page);
        await page.getByRole('button', { name: 'Stock', exact: true }).focus();
        await page.keyboard.press('Escape');
        await page.waitForURL((url) => !url.pathname.includes('data-refresh'));
        return {
          observation: `buttons at ${JSON.stringify(at)}; Tab ${order.join(' > ')}; Exit and Esc left the screen`,
          expected: {
            tab: captions,
            rows: [
              'Approval Adj',
              'Account | Stock',
              '---',
              'Field Update',
              'Image Data',
              'Old Field',
            ],
          },
        };
      },
    ),
    C(
      'layout.u291-menu-open-focus-esc-exit-in-window',
      'T01',
      'read-only',
      'U291 (Win(2) round 6, V13-05): the desktop form opens with the focus inside it (bottom bar Save, PnlBotam TabIndex 5 / BtnSave 22, MS_UPDATE.cs:1260, :1311; Q-refresh-1-desk.png) and Esc closes it (MS_UPDATE_KeyDown :2302-2305); the bar sits at the foot of the window. Opened from the side menu at 1366x768: the focus is in the form, not on the menu link; Exit is inside the window; Esc with nothing pressed leaves the screen',
      async (ctx) => {
        const { page } = await ctx.session();
        const fits = await atDesktopSize(page);
        await openScreen(page);
        const focus = await page.evaluate(() => {
          const form = document.querySelector('[data-testid="data-refresh-form"]');
          const active = document.activeElement;
          return {
            inForm: Boolean(form && active && form.contains(active)),
            onMenuLink: active?.tagName === 'A',
          };
        });
        const exit = await page.getByRole('button', { name: 'Exit', exact: true }).boundingBox();
        const exitInWindow = Boolean(exit && exit.y >= 0 && exit.y + exit.height <= 768);
        await ctx.shot(page, 'u291-menu-open');
        await fits();
        await page.keyboard.press('Escape');
        const left = await page
          .waitForURL((url) => !url.pathname.includes('data-refresh'), { timeout: 5000 })
          .then(() => true)
          .catch(() => false);
        const observation = `focus in form ${focus.inForm}; on menu link ${focus.onMenuLink}; Exit in window ${exitInWindow} (y ${exit ? Math.round(exit.y) : 'none'}); Esc left the screen ${left}`;
        const expected = `focus in form true; on menu link false; Exit in window true (y ${exit ? Math.round(exit.y) : 'none'}); Esc left the screen true`;
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
    C(
      'account.sales-order-preview-only',
      'T07',
      'mutation',
      'WP-D2: Order_Ledr Ac_Ledr.cs:28-58; Order_Rojmel Ac_Rojmel.cs:9-26 (MS_UPDATE.cs:2454-2456); Sales Order apply stays disabled until a real-year replay checks it (D11)',
      async (ctx) => {
        // TR_SALE_ORD.cs:8967-8974 refuses an order once the party's cash passes CO_SET.CASH_LIMIT (blank = 200,000,
        // settingsBehavior.ts), and the shard's earlier modules take more than that from the fixture party. The case
        // checks the postings, not the limit, so it runs with the limit off (0, MS_OPNCOMP.cs:713) and puts it back.
        await exec(ctx, `UPDATE "CO_SET" SET "CASH_LIMIT"=0 WHERE tenant_id=$1 AND "CO_CODE"='01'`);
        let result;
        try {
          result = await accountFamilyLifecycle(ctx, 'sales-order');
        } finally {
          await exec(
            ctx,
            `UPDATE "CO_SET" SET "CASH_LIMIT"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          );
        }
        return {
          observation: `Sales Order SOR/${result.vchNo}: preview detected the damaged cash leg; Apply was unavailable and direct apply refused`,
          expected: result.first.diffs,
          database: { writer: result.writer, unchangedDamaged: result.repaired },
          downstream: { preview: result.second.detail.summary },
        };
      },
    ),
  ],
};
