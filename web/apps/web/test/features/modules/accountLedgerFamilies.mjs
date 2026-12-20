import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { C, zoomFromLedger } from './accountLedgerShared.mjs';

/**
 * Ledger Report voucher zoom for the families whose screen read the address in WP-Z1 (G110): the Ledger Detail row of a
 * voucher saved through the family's API opens the family's own screen on the voucher, in its book (RP_LEDR.cs
 * DGV_VCH_DoubleClick dispatch :10795-11090). Each case saves the voucher with the screen's own request, zooms at
 * 1366x768 and reads the screen: the book box shows the voucher's book and the screen loaded the voucher with no error.
 */
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
const post = (page, url, body) =>
  page.evaluate(
    async ({ u, b }) => {
      const response = await fetch(u, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(b),
      });
      return { status: response.status, body: await response.text() };
    },
    { u: url, b: body },
  );

async function save(page, url, body) {
  const answer = await post(page, url, body);
  assert.equal(answer.status, 201, `${url}: ${answer.body}`);
  return String(JSON.parse(answer.body).vchNo).padStart(5, '0');
}

/** A book the e2e company does not provision: add it (and its slots) for the case, remove it with its rows after. */
async function withBook(ctx, book, fn) {
  const { code, name, sname, main, inout, table, slots } = book;
  const clean = async () => {
    for (const t of [table, 'AC_DATA', 'ROJ_MEL_DATA', 'TEMP_BOOK_DATA', 'BOOK_DETL', 'BOOK_DATA'])
      await exec(ctx, `DELETE FROM "${t}" WHERE tenant_id=$1 AND "CO_BOOK"='${code}'`).catch(
        () => {},
      );
  };
  await clean();
  await exec(
    ctx,
    `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
       "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","DATA_TYPE","MENU_NAME")
     VALUES ($1,'01','01','${code}','${name}','${sname}','${main}','${inout}','Y','${table}','A','${name}')`,
  );
  for (const [i, ac] of slots.entries())
    await exec(
      ctx,
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","BOOK_NAME","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,'01','01','${code}',${i + 1},'${ac}','${name}','${main}','${inout}')`,
    );
  try {
    return await fn();
  } finally {
    await clean();
  }
}

/** The common journey: `make(page)` saves the voucher and returns its number; the zoom must open `path` on it. */
const family = ({ id, main, source, book, path, account, make, withProvisioned }) =>
  C(`zoom.family-${id}`, 'T05', 'read-only', source, async (ctx) => {
    const run = async () => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto('/');
      const vchNo = await make(page);
      const url = await zoomFromLedger(ctx, page, { account, book, vchNo });
      assert.equal(url.pathname, path);
      assert.equal(url.searchParams.get('vchNo'), vchNo);
      assert.equal(url.searchParams.get('coBook'), book);
      await page.waitForFunction(
        (b) => document.querySelector('select[aria-label="Configured book"]')?.value === b,
        book,
        { timeout: 15_000 },
      );
      await page
        .getByRole('button', { name: new RegExp(`Update #?0*${Number(vchNo)}\\b`) })
        .first()
        .waitFor({ timeout: 15_000 });
      assert.equal(await page.locator('.msg.err').count(), 0, 'the screen loaded without an error');
      await ctx.shot(page, `zoom-${id}-1366x768`);
      return {
        observation: `Ledger row ${main} ${book} ${vchNo} opened ${url.pathname}${url.search}; the book box shows ${book} and the voucher is loaded (Update #${vchNo})`,
        expected: { path, book, vchNo },
      };
    };
    return withProvisioned ? withBook(ctx, withProvisioned, run) : run();
  });

const party = PARTIES.local.code;
const karigarLine = { itCode: ITEMS.gold.code, netWt: 2, grossWt: 2, touch: 91.6, pcs: 1 };

export const familyCases = () => [
  family({
    id: 'karigar-issue',
    main: 'KARIGAR ISSUE',
    source:
      'RP_LEDR.cs:10795 KARIGAR ISSUE -> TR_KR_ISU: the row opens Karigar Issue on the voucher in its book',
    book: 'KRI',
    path: '/txn/karigar-issue',
    account: party,
    make: (page) =>
      save(page, '/api/karigar/issue', { coBook: 'KRI', karigarAc: party, lines: [karigarLine] }),
  }),
  family({
    id: 'karigar-receipt',
    main: 'KARIGAR RECEIPT',
    source:
      'RP_LEDR.cs:10802 KARIGAR RECEIPT -> TR_PURC: the row opens Karigar Receive on the voucher in its book',
    book: 'KRR',
    path: '/txn/karigar-receive',
    account: party,
    make: (page) =>
      save(page, '/api/karigar/receive', { coBook: 'KRR', karigarAc: party, lines: [karigarLine] }),
  }),
  family({
    id: 'dhiran-issue',
    main: 'DHIRAN ISSUE',
    source:
      'RP_LEDR.cs:10837 DHIRAN ISSUE -> TR_DHRN_ISU: the row opens Pledge Issue on the voucher in its book',
    book: 'DHI',
    path: '/txn/dhrn-issue',
    account: party,
    make: (page) =>
      save(page, '/api/dhrn/issue', {
        coBook: 'DHI',
        borrowerAc: party,
        principal: 5000,
        intPrc: 2,
        intMonths: 6,
        loanType: 'A',
        collateral: [],
      }),
  }),
  family({
    id: 'dhiran-receipt',
    main: 'DHIRAN RECEIPT',
    source:
      'RP_LEDR.cs:10844 DHIRAN RECEIVED -> TR_DHRN_REC (the web company names the book DHIRAN RECEIPT): the row opens Pledge Receipt on the voucher',
    book: 'DHR',
    path: '/txn/dhrn-receipt',
    account: party,
    make: async (page) => {
      const isuNo = await save(page, '/api/dhrn/issue', {
        coBook: 'DHI',
        borrowerAc: party,
        principal: 4000,
        intPrc: 2,
        intMonths: 6,
        loanType: 'A',
        collateral: [],
      });
      return save(page, '/api/dhrn/receipt', {
        coBook: 'DHR',
        isuNo,
        borrowerAc: party,
        principalRepaid: 1000,
      });
    },
  }),
  family({
    id: 'card-adjust',
    main: 'CARD ADJUST',
    source:
      'RP_LEDR.cs:10966 CARD ADJUST -> TR_CARD_REC: the row opens Card Receipt on the voucher in its book',
    book: 'CRD',
    path: '/txn/card-receipt',
    account: party,
    make: (page) =>
      save(page, '/api/card-receipts', {
        coBook: 'CRD',
        partyAc: party,
        bankAc: PARTIES.bank.code,
        cardAmt: 1000,
      }),
  }),
  family({
    id: 'loan-received',
    main: 'LOAN REC',
    source:
      'RP_LEDR.cs:10882 LOAN REC -> TR_DHRN_ISU: the row opens Loan Received on the voucher in its book',
    book: 'LNR',
    path: '/txn/loan-received',
    account: party,
    withProvisioned: {
      code: 'LNR',
      name: 'Loan Received',
      sname: 'LNRC',
      main: 'LOAN REC',
      inout: 'I',
      table: 'DHRN_ISU_DATA',
      slots: ['DHRN', 'CASH', 'INTINC'],
    },
    make: (page) =>
      save(page, '/api/loan/received', {
        coBook: 'LNR',
        borrowerAc: party,
        principal: 3000,
        intPrc: 2,
        intMonths: 3,
        loanType: 'A',
        collateral: [],
      }),
  }),
];
