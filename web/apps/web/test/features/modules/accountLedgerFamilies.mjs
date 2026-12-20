import assert from 'node:assert/strict';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { businessToday } from '../fixtures/businessClock.mjs';
import { C, notApplicable, zoomFromLedger } from './accountLedgerShared.mjs';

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
  const saved = JSON.parse(answer.body);
  // Wholesale Return and Other Commission answer `voucherNo`, the others `vchNo`.
  return String(saved.vchNo ?? saved.voucherNo).padStart(5, '0');
}

/** A book the e2e company does not provision: add it (and its slots) for the case, remove it with its rows after. */
async function withBook(ctx, book, fn) {
  const { code, name, sname, main, inout, table, slots = [], slotsFrom } = book;
  const clean = async () => {
    // DHRN_DATA / *_DETL hold the vouchers' movement and detail rows; left behind, the book's next number repeats and
    // collides with them (DHRN_DATA_pkey) when a later case saves a voucher in the same book.
    for (const t of [
      table,
      table.replace(/_DATA$/, '_DETL'),
      'DHRN_DATA',
      'AC_DATA',
      'ROJ_MEL_DATA',
      'TEMP_BOOK_DATA',
      'BOOK_DETL',
      'BOOK_DATA',
    ])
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
  // A book whose slots the e2e company already keeps (a sibling book of the same family) copies them.
  if (slotsFrom)
    await exec(
      ctx,
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","BOOK_NAME","MAIN_BOOK","BOOK_INOUT")
       SELECT tenant_id,"CO_CODE","LC_CODE",'${code}',"SR_NO","AC_CODE",'${name}','${main}','${inout}'
         FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${slotsFrom}'`,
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
const family = ({
  id,
  main,
  source,
  book,
  path,
  account,
  make,
  withProvisioned,
  loaded = 'hash',
}) =>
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
        .getByRole('button', {
          name: loaded === 'hash' ? new RegExp(`Update #?0*${Number(vchNo)}\\b`) : /^Update$/,
        })
        .first()
        .waitFor({ timeout: 15_000 });
      assert.equal(await page.locator('.msg.err').count(), 0, 'the screen loaded without an error');
      await ctx.shot(page, `zoom-${id}-1366x768`);
      return {
        observation: `Ledger row ${main} ${book} ${vchNo} opened ${url.pathname}${url.search}; the book box shows ${book} and the voucher is loaded (Update #${vchNo})`,
        expected: { path, book, vchNo },
      };
    };
    // One or several books the e2e company does not provision, nested in the order given.
    return [withProvisioned ?? []]
      .flat()
      .reduceRight((inner, b) => () => withBook(ctx, b, inner), run)();
  });

const party = PARTIES.local.code;
const today = () => businessToday();
const asset = { itCode: ITEMS.gold.code, netWt: 10, grossWt: 10, touch: 100 };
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

  // A Job-work Issue is a pure metal movement: issueMfg posts no AC_DATA leg (mfg.ts:840), so the Ledger Report has no
  // row of it to double click; the JDTR ISU target (ledgerZoom.ts) is covered by the unit table and the receipt case.
  notApplicable(
    'zoom.family-jadtar-issue',
    'T05',
    'RP_LEDR.cs:10987 JDTR ISU -> TR_JDT_REC: Job-work Issue posts no ledger leg (metal-only voucher), so it has no Ledger Report row',
    'The issue voucher writes MFG and stock rows only; a Ledger Detail row (AC_DATA) never exists for it',
  ),
  family({
    id: 'jadtar-receipt',
    main: 'JDTR REC',
    source:
      'RP_LEDR.cs:10987 JDTR REC -> TR_JDT_REC: the row opens Job-work Receive on the voucher in its book',
    book: 'JDR',
    path: '/txn/jobwork-receive',
    account: party,
    make: (page) =>
      save(page, '/api/mfg/jobwork-receive', {
        coBook: 'JDR',
        vchDate: today(),
        karigarAc: party,
        labourAmt: 100,
        lines: [karigarLine],
      }),
  }),
  family({
    id: 'interest-received',
    main: 'INTREST RECIVED',
    source:
      'RP_LEDR.cs:10851 INTREST RECIVED -> TR_DHRN_INTREC: the row opens Interest Receipt on the voucher in its book',
    book: 'DIR',
    path: '/txn/dhrn-interest',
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
      return save(page, '/api/dhrn/interest', {
        coBook: 'DIR',
        isuNo,
        isuBook: 'DHI',
        borrowerAc: party,
        interest: 500,
        intReceived: 500,
      });
    },
  }),
  family({
    id: 'loan-issue',
    main: 'LOAN ISSUE',
    source:
      'RP_LEDR.cs:10896 LOAN ISSUE -> TR_DHRN_REC: the row opens Loan Issue on the voucher in its book',
    book: 'LNI',
    path: '/txn/loan-issue',
    account: party,
    withProvisioned: [
      {
        code: 'LNR',
        name: 'Loan Received',
        sname: 'LNRC',
        main: 'LOAN REC',
        inout: 'I',
        table: 'DHRN_ISU_DATA',
        slots: ['DHRN', 'CASH', 'INTINC'],
      },
      {
        code: 'LNI',
        name: 'Loan Issue',
        sname: 'LNIS',
        main: 'LOAN ISSUE',
        inout: 'O',
        table: 'DHRN_REC_DATA',
        slots: ['DHRN', 'CASH', 'INTINC'],
      },
    ],
    make: async (page) => {
      const isuNo = await save(page, '/api/loan/received', {
        coBook: 'LNR',
        borrowerAc: party,
        principal: 3000,
        intPrc: 2,
        intMonths: 3,
        loanType: 'A',
        collateral: [],
      });
      return save(page, '/api/loan/issue', {
        coBook: 'LNI',
        isuNo,
        isuBook: 'LNR',
        borrowerAc: party,
        principalRepaid: 1000,
      });
    },
  }),
  family({
    id: 'other-expense',
    main: 'OTH EXP',
    source:
      'RP_LEDR.cs:10910 OTH EXP -> TR_OTH_PURC: the row opens Other Expenses on the voucher in its book',
    book: 'OEX',
    path: '/txn/other-purchase',
    account: party,
    loaded: 'plain',
    make: (page) =>
      save(page, '/api/other-purchase', {
        coBook: 'OEX',
        vchDate: today(),
        billDate: today(),
        partyCode: party,
        ledgerCode: 'OTHPURC',
        billNo: 'EXP-1',
        cashAmount: 500,
        cashAccount: 'CASH',
        lines: [
          { hsnCode: '', itemName: 'Courier', netAmount: 500, discountPercent: 0, taxType: 'F' },
        ],
      }),
  }),
  family({
    id: 'other-income',
    main: 'OTH INC',
    source:
      'RP_LEDR.cs:10917 OTH INC -> TR_OTH_PURC: the row opens Other Income on the voucher in its book',
    book: 'OIN',
    path: '/txn/other-income',
    account: party,
    loaded: 'plain',
    make: (page) =>
      save(page, '/api/other-income', {
        coBook: 'OIN',
        vchDate: today(),
        billDate: today(),
        partyCode: party,
        ledgerCode: 'INTINC',
        billNo: 'INC-1',
        cashAmount: 500,
        cashAccount: 'CASH',
        lines: [
          { hsnCode: '', itemName: 'Rent', netAmount: 500, discountPercent: 0, taxType: 'F' },
        ],
      }),
  }),
  family({
    id: 'other-commission',
    main: 'OTH COMM',
    source:
      'RP_LEDR.cs:10994 OTH COMM -> TR_OTH_COMM: the row opens Other Commission on the voucher in its book',
    book: 'OCM',
    path: '/txn/other-commission',
    account: party,
    loaded: 'plain',
    withProvisioned: {
      code: 'OCM',
      name: 'Other Commission',
      sname: 'OCOM',
      main: 'OTH COMM',
      inout: 'O',
      table: 'PAY_DATA',
      slots: ['CASH', 'INTINC', 'KASAR'],
    },
    make: (page) =>
      save(page, '/api/other-commission', {
        coBook: 'OCM',
        vchDate: today(),
        billDate: today(),
        partyCode: party,
        billNo: 'COM-1',
        cashAmount: 100,
        lines: [
          {
            itemCode: ITEMS.gold.code,
            remark: 'Commission',
            saleAmount: 1000,
            commissionPercent: 10,
            taxType: 'F',
          },
        ],
      }),
  }),
  family({
    id: 'wholesale-return',
    main: 'WH RTN',
    source:
      'RP_LEDR.cs:11084 WH RTN -> TR_WH_SALE_RTN: the row opens Wholesale Sale Return on the voucher in its book',
    book: 'WHR',
    path: '/txn/wholesale-sale-return',
    account: party,
    loaded: 'plain',
    withProvisioned: {
      code: 'WHR',
      name: 'Wholesale Return',
      sname: 'WHRT',
      main: 'WH RTN',
      inout: 'I',
      table: 'RATE_CUT_DATA',
      slotsFrom: 'WHS',
    },
    make: (page) =>
      save(page, '/api/sales/wholesale-sale-return', {
        coBook: 'WHR',
        vchDate: today(),
        partyCode: party,
        billNo: 'RTN-1',
        cashAmount: 0,
        lines: [
          {
            tagNo: 'N',
            itemCode: ITEMS.gold.code,
            pcs: 1,
            grossWt: 2,
            ghatPct: 0,
            touch: 91.6,
            rateType: 'P',
            rate: 6000,
            labourType: 'P',
            labourRate: 0,
            components: [],
          },
        ],
      }),
  }),
  family({
    id: 'tour-sales',
    main: 'TOUR SALES',
    source:
      'RP_LEDR.cs:11008 TOUR SALES -> TR_TOUR_SALE: the row opens Tour Sales on the voucher in its book',
    book: 'TSL',
    path: '/txn/tour-sales',
    account: party,
    loaded: 'plain',
    make: (page) =>
      save(page, '/api/tour-sales', {
        coBook: 'TSL',
        vchDate: today(),
        acCode: party,
        acName: PARTIES.local.name,
        itType: 'G',
        lines: [],
        receivedLines: [asset],
        fineRate: 6400,
        settleCrFine: 0,
        pay: { cash: 1000 },
      }),
  }),
];
