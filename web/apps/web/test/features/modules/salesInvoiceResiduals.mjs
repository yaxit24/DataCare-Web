import { inUae } from './uaeCompany.mjs';
import { openSettlement } from './salesFold.mjs';
import { newRow } from './gridRows.mjs';
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { PARTIES } from '../fixtures/catalogue.mjs';
import {
  APPROVAL_IMPORT_PROMPT,
  ISSUE_BOOK as APPROVAL_BOOK,
  YEAR as APPROVAL_YEAR,
  approvalRows,
  billApprovalInSales,
  createIssue as createApprovalIssue,
  saleApprovalRows,
  seedApprovalTag,
  tagState,
} from './approvalHelpers.mjs';

/**
 * WP-26 (N243, G255): Sales Invoice residual cases (orchestration/work/WP-26/cases.md). Expected values are worked by
 * hand from TR_SALE.cs (comments beside them). Line A: metal Math.Round(10.000 x 6,123.45, 0) = 61,234 (Sale line
 * precision, PR #241) + labour 2,375 -> net 63,609; GST 3% = 1,908.27; total 65,517.27.
 *
 * `h` carries the screen helpers of salesInvoice.mjs (openSales, pickParty, fillLine, save, loadVoucher, field, cell,
 * createOneLine, C, BOOK, LINE_A).
 */
export function salesInvoiceResidualCases(h) {
  // WP-T3 (B14): a saved UPI id is refused on every later voucher (TR_SALE.cs:7069-7078), so each row gets its own.
  let upiSeq = 0;
  const upiRun = Date.now().toString(36).slice(-6).toUpperCase();
  const upiId = (tag) => `${tag}-${upiRun}-${++upiSeq}`;
  const { C, BOOK, LINE_A } = h;
  const one = async (ctx, sql, ...params) =>
    ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const sl = async (ctx, vchNo) =>
    (
      await ctx.rows(
        `SELECT * FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
        vchNo,
      )
    )[0];
  const child = (ctx, table, vchNo) =>
    ctx.rows(
      `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
  const plain = (row) =>
    JSON.parse(JSON.stringify(row, (_k, v) => (typeof v === 'bigint' ? String(v) : v)));
  const dialogs = (page) => {
    const seen = [];
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => {
      seen.push(dialog.message());
      void dialog.accept();
    });
    return seen;
  };
  const reopen = async (page, vchNo) => {
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await h.loadVoucher(page, vchNo);
  };
  /**
   * The in-bill exchange grid is offered on a non-T book only (TR_SALE.cs:18843-18847); the seeded SL book is T, so
   * the exchange cases run with SL as an estimate (M) book and restore T after.
   */
  const onExchangeBook = async (ctx, fn) => {
    const setType = (t) =>
      one(
        ctx,
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='${t}' WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}'`,
      );
    await setType('M');
    try {
      return await fn();
    } finally {
      await setType('T');
    }
  };
  const newBill = async (ctx) => {
    const { page } = await ctx.session();
    await h.openSales(page);
    await h.pickParty(page, PARTIES.local.code);
    await h.fillLine(page, 0, LINE_A);
    return page;
  };
  const saved = async (page, label) => {
    const response = await h.save(page, label);
    assert.ok([200, 201].includes(response.status()), await response.text());
    return String((await response.json()).vchNo ?? '').padStart(5, '0');
  };
  const addUpi = async (page, i, row) => {
    // The first row from its button, the next ones with Enter on the amount (TR_SALE.cs:7011-7029).
    if (i === 1) await page.getByRole('button', { name: '+ UPI row', exact: true }).click();
    else await page.getByLabel(`UPI Amt line ${i - 1}`, { exact: true }).press('Enter');
    await page.getByLabel(`UPI AcCode line ${i}`, { exact: true }).fill(row.ac);
    await page.getByLabel(`UPI Type line ${i}`, { exact: true }).fill(row.type);
    await page.getByLabel(`UPI Id line ${i}`, { exact: true }).fill(row.id);
    await page.getByLabel(`UPI Amt line ${i}`, { exact: true }).fill(row.amount);
  };
  /** A cell of the exchange grid by its desktop heading (MSG_OLD_CLEAR, TR_SALE.cs:7336-7412). */
  const exchangeCell = (page, i, title) =>
    page.getByLabel(`Exchange ${i + 1} ${title}`, { exact: true });
  const setBank = async (page) => {
    await openSettlement(page);
    await h.field(page, 'Cheque Bank A/c').fill(PARTIES.bank.code);
  };
  return [
    C(
      'source.approval-no-import',
      'T04',
      'mutation',
      'TR_SALE.cs:5449-5450 "A" Approval Help; :20565 open APR ISU vouchers; :20008 open lines; :20050 "All Approval Tag In This Voucher Import?"; :15451-15455 ISU_NO/ISU_SRNO; :16112-16114 closure; Ac_Stock.cs:118-121 stock back from approval',
      async (ctx) => {
        const source = await seedApprovalTag(ctx, 'SAI');
        const issue = await createApprovalIssue(ctx, source.tag, 'sales apr no import');
        const sale = await billApprovalInSales(issue.page, issue);
        assert.equal(sale.prompt, APPROVAL_IMPORT_PROMPT);
        const rows = await saleApprovalRows(ctx, sale.vchNo);
        // The approval party, Apr No, year and book go on the header; the line keeps the source key (OLD_SRNO 1).
        assert.deepEqual(rows.header, {
          ac: PARTIES.local.code,
          no: issue.voucherNo,
          yr: APPROVAL_YEAR,
          book: APPROVAL_BOOK,
        });
        assert.deepEqual(rows.lines, [
          { tag: source.tag, no: issue.voucherNo, book: APPROVAL_BOOK, sr: 1 },
        ]);
        // Sale OUT (SR_NO 3) and the approval stock-back IN (SR_NO 5).
        assert.deepEqual(rows.stock, [
          { sr: 3, tr: 'S', sign: '-', tag: source.tag },
          { sr: 5, tr: 'I', sign: '+', tag: source.tag },
        ]);
        const approval = await approvalRows(ctx, APPROVAL_BOOK, issue.voucherNo);
        assert.equal(approval[0].received, 'Y');
        const tag = await tagState(ctx, source.tag);
        assert.equal(tag.apr, 'N');
        assert.equal(tag.balance, 0, 'opening +1, approval -1, back +1, sale -1');
        const offered = await issue.page.evaluate(async () =>
          (await fetch('/api/sales/approval-help', { credentials: 'include' })).json(),
        );
        assert(
          !offered.some((r) => r.vchNo === issue.voucherNo && r.book === APPROVAL_BOOK),
          'a billed approval leaves the help',
        );
        await ctx.shot(issue.page, 'sales-approval-import');
        return {
          observation: `approval ${issue.voucherNo} imported into sale ${sale.vchNo} after "${sale.prompt}"`,
          expected: 'party, Apr No and line from the approval; ISU_REC Y; tag sold once',
          database: { ...rows, approval, tag },
          downstream: { helpStillOffers: false },
        };
      },
    ),
    C(
      'refusal.negative-weight',
      'T06',
      'refusal',
      'Decision D3: no desktop text refuses a negative weight (TR_SALE.cs:14879 drops only NUL and apostrophe), so the save is accepted',
      async (ctx) => {
        const { page } = await ctx.session();
        await h.openSales(page);
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, { ...LINE_A, gross: '-10', net: '-10' });
        const vchNo = await saved(page);
        const [line] = await ctx.rows(
          `SELECT "ITM_NWT"::float nwt FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(line.nwt, -10);
        return {
          observation: `saved ${vchNo} with net weight ${line.nwt}`,
          expected: 'saved, ITM_NWT -10.000 (D3 accept)',
          database: { line },
        };
      },
    ),

    C(
      'config.setting-change',
      'T15',
      'mutation',
      'D4: a line takes SL_AMT_TYPE when entered (TR_SALE.cs:9161), reopen shows the stored RATE_WITH (:14570), a new line takes the current setting',
      async (ctx) => {
        await one(
          ctx,
          `UPDATE "CO_SET" SET "SL_AMT_TYPE"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        try {
          const page = await newBill(ctx); // the screen opened under N
          await one(
            ctx,
            `UPDATE "CO_SET" SET "SL_AMT_TYPE"='F' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          );
          const vchNo = await saved(page);
          const first = await ctx.rows(
            `SELECT "RATE_WITH" rw, "NET_AMT"::float net FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.deepEqual(first, [{ rw: 'N', net: 63609 }]); // Sale line precision 0 (PR #241)
          await page.reload(); // the company reopened: the screen now reads F
          await h.openSales(page);
          await h.loadVoucher(page, vchNo);
          await newRow(page);
          await h.fillLine(page, 1, { ...LINE_A, making: undefined });
          await saved(page, 'Save');
          const after = await ctx.rows(
            `SELECT "SR_NO"::int sr, "RATE_WITH" rw FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
            vchNo,
          );
          assert.deepEqual(
            after.map((r) => r.rw),
            ['N', 'F'],
          );
          return {
            observation: `line 1 ${after[0].rw}, new line 2 ${after[1].rw}`,
            expected: 'stored N kept on reopen; new line F',
            database: { first, after },
            downstream: { lineNet: first[0].net },
          };
        } finally {
          await one(
            ctx,
            `UPDATE "CO_SET" SET "SL_AMT_TYPE"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          );
        }
      },
    ),

    C(
      'field.header-account-overrides-route',
      'T02',
      'mutation',
      'TR_SALE.cs:15264, :15267, :15347, :15203 written; :14365, :14398, :14404, :14252 shown on reopen; the tax code is the one picked by name (:18681-18683, B100)',
      (ctx) =>
        inUae(ctx, async () => {
          const page = await newBill(ctx);
          await page.getByLabel('Memb Ac', { exact: true }).fill('M1');
          await page.getByLabel('Without Comm Bill', { exact: true }).check();
          await page.getByText('Posting accounts and flags', { exact: true }).click();
          await h.field(page, 'Rate Unfix').fill('Y');
          const tax = page.getByRole('combobox', { name: 'Tax', exact: true });
          await tax.selectOption({ label: 'GST 5%' });
          const vchNo = await saved(page);
          const row = await sl(ctx, vchNo);
          assert.deepEqual(
            [row.MEMB_COM_AC_CODE, row.WHOUT_COMM_BILL, row.RATE_UNFIX, row.TAX_CODE],
            ['M1', 'Y', 'Y', '11'],
          );
          await reopen(page, vchNo);
          await page.getByText('Posting accounts and flags', { exact: true }).click();
          const shown = [
            await page.getByLabel('Memb Ac', { exact: true }).inputValue(),
            await page.getByLabel('Without Comm Bill', { exact: true }).isChecked(),
            await h.field(page, 'Rate Unfix').inputValue(),
            await tax.inputValue(),
          ];
          assert.deepEqual(shown, ['M1', true, 'Y', '11']);
          return {
            observation: `stored ${JSON.stringify([row.MEMB_COM_AC_CODE, row.WHOUT_COMM_BILL, row.RATE_UNFIX, row.TAX_CODE])}; reopened ${JSON.stringify(shown)}`,
            expected: ['M1', 'Y', 'Y', '11'],
            database: { row: plain(row) },
            downstream: { shown },
          };
        }),
    ),

    C(
      'reopen.desktop-saved-header-columns',
      'T08',
      'mutation',
      'Lossless reopen (study gap 1, D8): an unchanged save writes every SL_DATA column back except VCH_TIME',
      async (ctx) => {
        // Rate unfixed is entered on the screen, as the desktop stores it: a RATE_UNFIX bill carries no metal amount
        // (sales.ts rate-unfix path), so planting 'Y' on a fixed-rate bill would make the reopen a real change.
        const { page, vchNo } = await inUae(ctx, async () => {
          const page = await newBill(ctx);
          await page.getByText('Posting accounts and flags', { exact: true }).click();
          await h.field(page, 'Rate Unfix').fill('Y');
          return { page, vchNo: await saved(page) };
        });
        await one(
          ctx,
          `UPDATE "SL_DATA" SET "MEMB_COM_AC_CODE"='M1',"WHOUT_COMM_BILL"='Y',"DATA_TRFR"='Y',
             "USER_UPDATE"='Y',"USER_DELETE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        const { VCH_TIME: _a, row_id: _b, ...before } = plain(await sl(ctx, vchNo));
        // No UAE company any more: the box is not drawn (TR_SALE.cs:13741-13744) and the bill keeps its mark.
        await page.reload();
        await reopen(page, vchNo);
        await page.getByText('Posting accounts and flags', { exact: true }).click();
        await h.field(page, 'Cash Ac').waitFor();
        assert.equal(await h.field(page, 'Rate Unfix').count(), 0);
        await saved(page, 'Save');
        const { VCH_TIME: _c, row_id: _d, ...after } = plain(await sl(ctx, vchNo));
        assert.deepEqual(after, before);
        return {
          observation: `voucher ${vchNo}: SL_DATA identical after the unchanged save (RATE_UNFIX ${after.RATE_UNFIX}, DATA_TRFR ${after.DATA_TRFR})`,
          expected: 'every column identical except VCH_TIME',
          database: { before, after },
          downstream: { identical: true },
        };
      },
    ),

    C(
      'tender.upi-total-is-sum-of-rows',
      'T03',
      'read-only',
      'TR_SALE.cs:6862-6867: UPI total = rows with an account and an amount (1,000.00 + 2,500.50 = 3,500.50; a blank account row is ignored)',
      async (ctx) => {
        const page = await newBill(ctx);
        await addUpi(page, 1, { ac: 'U1', type: 'PHONEPE', id: upiId('a'), amount: '1000' });
        await addUpi(page, 2, { ac: 'U2', type: 'GPAY', id: upiId('c'), amount: '2500.50' });
        await addUpi(page, 3, { ac: '', type: '', id: '', amount: '99' });
        const upi = await h.field(page, 'UPI ₹').inputValue();
        assert.equal(Number(upi), 3500.5);
        return { observation: `UPI ₹ ${upi}`, expected: 3500.5 };
      },
    ),

    C(
      'field.upi-row-route',
      'T02',
      'mutation',
      'TR_SALE.cs:15869 UPI_DATA.UPI_AMT, :15253 SL_DATA.UPI_AMT, reopen :14291; register UPI',
      async (ctx) => {
        const page = await newBill(ctx);
        await addUpi(page, 1, {
          ac: PARTIES.bank.code,
          type: 'PHONEPE',
          id: upiId('a'),
          amount: '1000',
        });
        await addUpi(page, 2, {
          ac: PARTIES.bank.code,
          type: 'GPAY',
          id: upiId('c'),
          amount: '2500.50',
        });
        await setBank(page);
        const vchNo = await saved(page);
        await reopen(page, vchNo);
        await page.getByLabel('UPI Amt line 1', { exact: true }).fill('1200');
        await saved(page, 'Save');
        const rows = await child(ctx, 'UPI_DATA', vchNo);
        const head = await sl(ctx, vchNo);
        assert.deepEqual(
          rows.map((r) => Number(r.UPI_AMT)),
          [1200, 2500.5],
        );
        assert.equal(Number(head.UPI_AMT), 3700.5); // 1,200.00 + 2,500.50
        await reopen(page, vchNo);
        assert.equal(
          Number(await page.getByLabel('UPI Amt line 1', { exact: true }).inputValue()),
          1200,
        );
        return {
          observation: `UPI_DATA ${rows.map((r) => r.UPI_AMT).join(', ')}; UPI_AMT ${head.UPI_AMT}`,
          expected: { rows: [1200, 2500.5], header: 3700.5 },
          database: { rows: rows.map(plain), upi: head.UPI_AMT },
          downstream: { reopened: 1200 },
        };
      },
    ),

    C(
      'children.upi-row-delete-takes-effect-on-save',
      'T05',
      'mutation',
      'TR_SALE.cs:6907-6921: Ctrl+D asks, clears the row, says "Please Save This Voucher Then Effect...."; the database changes at Save',
      async (ctx) => {
        const page = await newBill(ctx);
        await addUpi(page, 1, {
          ac: PARTIES.bank.code,
          type: 'PHONEPE',
          id: upiId('a'),
          amount: '1000',
        });
        await addUpi(page, 2, {
          ac: PARTIES.bank.code,
          type: 'GPAY',
          id: upiId('c'),
          amount: '2500.50',
        });
        await setBank(page);
        const vchNo = await saved(page);
        await reopen(page, vchNo);
        const seen = dialogs(page);
        await page.getByLabel('UPI Amt line 2', { exact: true }).press('Control+d');
        await page.getByText('Please Save This Voucher Then Effect....', { exact: true }).waitFor();
        assert.deepEqual(seen, ['This Row Record will Removed permantley ?']);
        assert.equal(Number(await h.field(page, 'UPI ₹').inputValue()), 1000);
        assert.equal((await child(ctx, 'UPI_DATA', vchNo)).length, 2, 'not written before Save');
        await saved(page, 'Save');
        const rows = await child(ctx, 'UPI_DATA', vchNo);
        assert.deepEqual(
          rows.map((r) => [Number(r.SR_NO), Number(r.UPI_AMT)]),
          [[1, 1000]],
        );
        return {
          observation: `before save 2 rows; after save ${rows.length} row`,
          expected: '2 rows until Save, then 1 row 1,000.00',
          database: { rows: rows.map(plain) },
          downstream: { message: true },
        };
      },
    ),

    C(
      'keyboard.upi-f1-adds-type',
      'T17',
      'read-only',
      'TR_SALE.cs:6901-6903: F1 on the UPI type column starts "add type"; on column 1 nothing happens',
      async (ctx) => {
        const page = await newBill(ctx);
        await page.getByRole('button', { name: '+ UPI row', exact: true }).click();
        await page.getByLabel('UPI AcCode line 1', { exact: true }).press('F1');
        assert.equal(await page.getByText('UPI (add type)').count(), 0);
        await page.getByLabel('UPI Type line 1', { exact: true }).press('F1');
        await page.getByText('UPI (add type)').waitFor();
        return {
          observation: 'F1 on column 3 starts add type; column 1 does not',
          expected: 'add type on column 3 only',
        };
      },
    ),

    C(
      'field.credit-note-route',
      'T02',
      'mutation',
      'TR_SALE.cs:6529-6582 the open sales returns of the party fill the row; :15230 CRNT_ADJ_AMT, :15906/:15911 CRNT_DATA with the note key; :19390 the note joins the bill outstanding',
      async (ctx) => {
        // An open sales return of the party (RTN_BILL_OS 4,000.00) and one of another party, which the help leaves out.
        for (const [no, party] of [
          ['09801', PARTIES.local.code],
          ['09802', PARTIES.interState.code],
        ])
          await one(
            ctx,
            `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","HD_VCH_NO","VCH_DATE","AC_CODE","AC_NAME","RTN_BILL_OS")
             VALUES ($1,'01','01','2024-2025','SRT',$2,$2,$3::date,$4,'NOTE PARTY',4000)`,
            no,
            businessToday(),
            party,
          );
        try {
          const page = await newBill(ctx);
          await page.getByRole('button', { name: '+ Credit note', exact: true }).click();
          await page.getByLabel('Credit Note No line 1', { exact: true }).fill('9801');
          await page.getByLabel('Credit Note No line 1', { exact: true }).press('Tab');
          const amount = page.getByLabel('Credit Note Amt line 1', { exact: true });
          await page.waitForFunction((el) => el.value === '4000', await amount.elementHandle());
          const offered = await page.evaluate(
            async (acCode) =>
              (
                await (
                  await fetch(`/api/sales/credit-notes?coBook=SL&acCode=${acCode}&q=`, {
                    credentials: 'include',
                  })
                ).json()
              ).map((n) => n.vchNo),
            PARTIES.local.code,
          );
          assert.deepEqual(offered, ['09801'], 'the notes of the bill party only');
          const vchNo = await saved(page);
          const head = await sl(ctx, vchNo);
          const rows = await child(ctx, 'CRNT_DATA', vchNo);
          // credit sale (the fixture party is near its cash limit): BILL_OS = 65,517.27 - 4,000.00 = 61,517.27 (:19390)
          assert.deepEqual([Number(head.CRNT_ADJ_AMT), Number(head.BILL_OS)], [4000, 61517.27]);
          assert.deepEqual(
            rows.map((r) => [
              r.CRNT_NO,
              r.CRNT_YRCD,
              r.CRNT_DBCD,
              r.CRNT_HD_VCH_NO,
              Number(r.CRNT_AMT),
            ]),
            [['09801', '2024-2025', 'SRT', '09801', 4000]],
          );
          await reopen(page, vchNo);
          assert.equal(
            await page.getByLabel('Credit Note No line 1', { exact: true }).inputValue(),
            '09801',
          );
          // Used in full: the help of a new bill offers it no more, the bill's own list still does.
          const left = async (vch) =>
            page.evaluate(
              async ([acCode, no]) =>
                (
                  await (
                    await fetch(
                      `/api/sales/credit-notes?coBook=SL&acCode=${acCode}&vchNo=${no}&q=`,
                      {
                        credentials: 'include',
                      },
                    )
                  ).json()
                ).map((n) => n.vchNo),
              [PARTIES.local.code, vch],
            );
          assert.deepEqual([await left(''), await left(vchNo)], [[], ['09801']]);
          return {
            observation: `CRNT_ADJ_AMT ${head.CRNT_ADJ_AMT}, BILL_OS ${head.BILL_OS}, rows ${rows.length}`,
            expected: { crnt: 4000, billOs: 61517.27 },
            database: { head: plain(head), rows: rows.map(plain) },
            downstream: { reopened: '09801' },
          };
        } finally {
          // The planted returns go again, so book SRT's numbering is what the later Sales Return cases expect.
          await one(
            ctx,
            `DELETE FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO" IN ('09801','09802')`,
          );
        }
      },
    ),

    C(
      'field.order-advance-route',
      'T02',
      'mutation',
      'D2: SL_ORD_ADJ ORD_SIGN "-", ORD_AMT, PAID_AMT 0, ENTRY_TYPE S (TR_SALE.cs:15715-15718); ADV_AMT :15229; reopen :14283',
      async (ctx) => {
        await one(
          ctx,
          `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","HD_VCH_NO","VCH_DATE","AC_CODE","ADV_AMT")
           SELECT $1::text,'01','01','2024-2025','SOR','09071','09071',$3::date,$2::text,5000
            WHERE NOT EXISTS (SELECT 1 FROM "SL_ORD_DATA" WHERE tenant_id=$1::text AND "VCH_NO"='09071')`,
          PARTIES.local.code,
          businessToday(),
        );
        // The case owns its order: the SOR header it planted is removed again, so book SOR's numbering
        // (max VCH_NO + 1) and its pending-order lists are as the Sales Order suite expects.
        try {
          const page = await newBill(ctx);
          await page.getByRole('button', { name: '+ Order', exact: true }).click();
          await page.getByLabel('Order No line 1', { exact: true }).fill('09071');
          await page.getByLabel('Order Amt line 1', { exact: true }).fill('5000');
          const vchNo = await saved(page);
          const head = await sl(ctx, vchNo);
          const rows = await child(ctx, 'SL_ORD_ADJ', vchNo);
          assert.deepEqual(
            rows.map((r) => [r.ORD_SIGN, Number(r.ORD_AMT), Number(r.PAID_AMT), r.ENTRY_TYPE]),
            [['-', 5000, 0, 'S']],
          );
          assert.equal(Number(head.ADV_AMT), 5000);
          await reopen(page, vchNo);
          assert.equal(
            Number(await page.getByLabel('Order Amt line 1', { exact: true }).inputValue()),
            5000,
          );
          return {
            observation: `ADV_AMT ${head.ADV_AMT}; SL_ORD_ADJ ${JSON.stringify(rows.map((r) => [r.ORD_SIGN, r.ORD_AMT]))}`,
            expected: { adv: 5000, sign: '-' },
            database: { rows: rows.map(plain) },
            downstream: { reopened: 5000 },
          };
        } finally {
          await one(
            ctx,
            `DELETE FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SOR' AND "VCH_NO"='09071'`,
          );
        }
      },
    ),

    C(
      'refusal.duplicate-order',
      'T06',
      'refusal',
      'TR_SALE.cs:7324-7326: the same book and order number on a second row gives "Duplicate Order No" and clears the cell',
      async (ctx) => {
        const page = await newBill(ctx);
        for (const i of [1, 2]) {
          if (i === 1) await page.getByRole('button', { name: '+ Order', exact: true }).click();
          else await page.getByLabel('Order Amt line 1', { exact: true }).press('Enter');
          await page.getByLabel(`Order No line ${i}`, { exact: true }).fill('09071');
        }
        await page.getByText('Duplicate Order No', { exact: true }).waitFor();
        assert.equal(await page.getByLabel('Order No line 2', { exact: true }).inputValue(), '');
        return {
          observation: 'second row refused and cleared',
          expected: 'Duplicate Order No',
          database: { unchanged: true },
        };
      },
    ),

    C(
      'refusal.oldmetal-rate-type',
      'T06',
      'refusal',
      'TR_SALE.cs:7667-7669: a rate type other than N or F (case-sensitive) shows "Please Slelect Rate type = N - Net Wise Or F - Fine Wise"',
      async (ctx) =>
        onExchangeBook(ctx, async () => {
          const page = await newBill(ctx);
          await page.getByRole('button', { name: '+ Add exchange', exact: true }).click();
          const seen = dialogs(page);
          const type = exchangeCell(page, 0, 'RTyp');
          await type.fill('X');
          await type.blur();
          // SAL-457, TR_SALE.cs:14703-14714 (KeyPreview): a typed 'n' is the capital the cell accepts.
          await type.fill('n');
          await type.blur();
          assert.equal(await type.inputValue(), 'N');
          await type.fill('F');
          await type.blur();
          assert.deepEqual(seen, ['Please Slelect Rate type = N - Net Wise Or F - Fine Wise']);
          return {
            observation: `messages ${seen.length}`,
            expected: 'X refused, n typed as N, F accepted',
            database: { unchanged: true },
          };
        }),
    ),

    C(
      'oldmetal.amount-net-wise',
      'T03',
      'read-only',
      'TR_SALE.cs:7959: N rate type, amount = Round(12.500 x 6,000, 0) = 75,000.00; F rate type :7963 Round(11.450 x 6,000, 0) = 68,700.00',
      async (ctx) =>
        onExchangeBook(ctx, async () => {
          const page = await newBill(ctx);
          await page.getByRole('button', { name: '+ Add exchange', exact: true }).click();
          await exchangeCell(page, 0, 'ItCode').fill('OLDG');
          await exchangeCell(page, 0, 'NetWt').fill('12.5');
          await exchangeCell(page, 0, 'Touch').fill('91.6');
          await exchangeCell(page, 0, 'Rate').fill('6000');
          await exchangeCell(page, 0, 'RTyp').fill('N');
          const netWise = Number(await exchangeCell(page, 0, 'NetAmt').inputValue());
          await exchangeCell(page, 0, 'RTyp').fill('F');
          const fineWise = Number(await exchangeCell(page, 0, 'NetAmt').inputValue());
          assert.deepEqual([netWise, fineWise], [75000, 68700]);
          return {
            observation: `N ${netWise}, F ${fineWise}`,
            expected: { netWise: 75000, fineWise: 68700 },
          };
        }),
    ),

    C(
      'oldmetal.touch-from-amount-gold',
      'T03',
      'read-only',
      "TR_SALE.cs:7970, :7981-7991: OG, N, net 10.000, amount 54,000.00, today's gold 60,000 / 10 = 6,000.00 -> rate 5,400.00, touch 90.00",
      async (ctx) =>
        onExchangeBook(ctx, async () => {
          await one(
            ctx,
            `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","GR_CODE","VCH_DATE","SR_NO","FINE_GL_RATE","FINE_SL_RATE")
           VALUES ($1,'01','01','',$2::date,1,60000,80000)`,
            businessToday(),
          );
          try {
            const page = await newBill(ctx);
            await page.getByRole('button', { name: '+ Add exchange', exact: true }).click();
            await exchangeCell(page, 0, 'ItCode').fill('OG');
            await exchangeCell(page, 0, 'NetWt').fill('10');
            await exchangeCell(page, 0, 'RTyp').fill('N');
            const amount = exchangeCell(page, 0, 'NetAmt');
            await amount.fill('54000');
            await amount.blur();
            const rate = Number(await exchangeCell(page, 0, 'Rate').inputValue());
            const touch = Number(await exchangeCell(page, 0, 'Touch').inputValue());
            assert.deepEqual([rate, touch], [5400, 90]);
            return {
              observation: `rate ${rate}, touch ${touch}`,
              expected: { rate: 5400, touch: 90 },
            };
          } finally {
            await one(
              ctx,
              `DELETE FROM "RATE_MAST" WHERE tenant_id=$1 AND "GR_CODE"='' AND "FINE_GL_RATE"=60000`,
            );
          }
        }),
    ),

    C(
      'entry.print-file-list-and-default',
      'T01',
      'read-only',
      'TR_SALE.cs:13933: PRINT_MAST files of the company for the book, ordered, blank first, PRINT_SET_A Y selected',
      async (ctx) => {
        const [book] = await ctx.rows(
          `SELECT "MAIN_BOOK" m, coalesce("BOOK_TYPE",'') t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${BOOK}' LIMIT 1`,
        );
        await one(ctx, `DELETE FROM "PRINT_MAST" WHERE tenant_id=$1`);
        await one(
          ctx,
          `INSERT INTO "PRINT_MAST"(tenant_id,"CO_CODE","PRINT_TYPE","BOOK_TYPE","PRINT_FILE","PRINT_SET_A")
           VALUES ($1,'01',$2,$3,'SalesBillA4','N'),($1,'01',$2,$3,'SalesBillGst','Y'),($1,'02',$2,$3,'OtherCo','Y'),
                  ($1,'01',$2,'ZZ','OtherType','N')`,
          book.m,
          book.t,
        );
        try {
          const { page } = await ctx.session();
          await h.openSales(page);
          const select = page.getByLabel('Print file', { exact: true });
          for (let i = 0; i < 40 && (await select.inputValue()) !== 'SalesBillGst'; i++)
            await page.waitForTimeout(100);
          const offered = await select.locator('option').allTextContents();
          assert.deepEqual(offered, ['', 'SalesBillA4', 'SalesBillGst']);
          assert.equal(await select.inputValue(), 'SalesBillGst');
          // "Set" makes SalesBillA4 the default (TR_SALE.cs:20618-20625).
          await select.selectOption('SalesBillA4');
          await page.getByRole('button', { name: 'Set', exact: true }).click();
          await page.getByText('Print Report Default Set', { exact: true }).waitFor();
          const flags = await ctx.rows(
            `SELECT "PRINT_FILE" f, "PRINT_SET_A" s FROM "PRINT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "PRINT_FILE"`,
          );
          assert.deepEqual(
            flags.map((r) => [r.f, r.s]),
            [
              ['OtherType', 'N'],
              ['SalesBillA4', 'Y'],
              ['SalesBillGst', 'N'],
            ],
          );
          return {
            observation: `offered ${JSON.stringify(offered)}; Set -> ${JSON.stringify(flags)}`,
            expected: 'blank, SalesBillA4, SalesBillGst',
          };
        } finally {
          await one(ctx, `DELETE FROM "PRINT_MAST" WHERE tenant_id=$1`);
        }
      },
    ),

    C(
      'print.template-chosen-file',
      'T16',
      'output',
      'TR_SALE.cs:16482-16495, D6: HUID box first, then the chosen file; a file without a web template prints the default',
      async (ctx) => {
        const page = await newBill(ctx);
        const vchNo = await saved(page);
        const template = async (query) => {
          const response = await page.request.get(
            `/api/sales/${vchNo}/print?coBook=${BOOK}&format=html&copy=O&${query}`,
          );
          assert.equal(response.status(), 200, await response.text());
          return response.headers()['x-print-template'];
        };
        const seen = {
          a4: await template('file=SalesBillA4'),
          gst: await template('file=SalesBillGst'),
          unknown: await template('file=NoSuchCrystal'),
          huid: await template('file=SalesBillA4&huid=1'),
        };
        assert.equal(seen.a4, 'tax-invoice; file=SalesBillA4');
        assert.equal(seen.gst, 'tax-invoice; file=SalesBillGst');
        assert.equal(seen.unknown, 'tax-invoice; file=NoSuchCrystal; default');
        assert.equal(seen.huid, 'huid; file=RtlHuidPrint');
        return {
          observation: JSON.stringify(seen),
          expected: 'named templates; unknown -> default; HUID wins',
          output: seen,
        };
      },
    ),
  ];
}
