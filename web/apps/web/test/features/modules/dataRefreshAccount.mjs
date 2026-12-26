/**
 * Data Refresh, Account: the party openings, posted again one party at a time, and the steps the desktop's Account button
 * runs beside the postings (books without a data type, voucher remarks).
 */
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';

export const accountCases = ({ C, exec, as, openScreen, checkFamily, isApi, apiPath, YEAR }) => [
  C(
    'refusal.older-build-cash-day-book',
    'T06',
    'refusal',
    'B269 (owner decision): on a year whose cash day book has the party and the cash account the other way round (Ac_Rojmel.cs:181, :187 write them the current way), Cash/Bank shows the differences, says why it is not applied and offers no Apply; the server refuses a direct apply too',
    async (ctx) => {
      const operation = 'data-refresh-account-cash-bank';
      // The desktop writes cash payments to a CASH PAY book. The catalogue's PAY is the web's own generic PAYMENT book, which
      // no desktop build wrote, so the case makes it a CASH PAY book while it runs.
      const [{ main }] = await ctx.rows(
        `SELECT "MAIN_BOOK" main FROM "BOOK_DATA"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='PAY'`,
      );
      const setMainBook = (value) =>
        exec(
          ctx,
          `UPDATE "BOOK_DATA" SET "MAIN_BOOK"=$2
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='PAY'`,
          value,
        );
      const { page } = await ctx.session(as(USERS.admin.user, operation));
      await openScreen(page);
      let vchNo = '';
      const dayBook = () =>
        ctx.rows(
          `SELECT "LEDR_KEY" k,"AC_CODE" ac,"LD_CODE" ld FROM "ROJ_MEL_DATA"
            WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CO_BOOK"='PAY' AND "VCH_NO"=$3 ORDER BY 1`,
          YEAR,
          vchNo,
        );
      const checksum = `${'f'.repeat(48)}${String(Date.now()).slice(-16).padStart(16, '0')}`;
      try {
        await setMainBook('CASH PAY');
        const created = await page.request.post('/api/payments', {
          data: {
            coBook: 'PAY',
            vchDate: businessToday(),
            partyAc: PARTIES.local.code,
            partyName: PARTIES.local.name,
            amount: 91.5,
            mode: 'cash',
            itDesc: 'DRF older build',
          },
        });
        assert.equal(created.status(), 201, await created.text());
        vchNo = String((await created.json()).vchNo).padStart(5, '0');
        await exec(
          ctx,
          `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
           VALUES ($1,'01',$2,1,now(),1,0,$3)`,
          checksum,
          USERS.admin.user,
        );
        await exec(
          ctx,
          `UPDATE "ROJ_MEL_DATA" SET "AC_CODE"="LD_CODE","LD_CODE"="AC_CODE"
            WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CO_BOOK"='PAY' AND "VCH_NO"=$3`,
          YEAR,
          vchNo,
        );
        const older = await dayBook();
        assert.ok(older.length > 0);
        await Promise.all([
          page.waitForResponse((value) =>
            isApi(value, '/utilities/data-refresh/data-refresh-account/preview'),
          ),
          page.getByRole('button', { name: 'Account', exact: true }).click(),
        ]);
        await page.locator('#account-family').selectOption('cash-bank');
        const preview = await checkFamily(page, 'cash-bank');
        assert.equal(preview.applyAvailable, false);
        await page.locator(`tr[data-voucher="PAY/${vchNo}"]`).waitFor();
        await page.getByText(/an older version of the desktop program wrote this year's/).waitFor();
        assert.equal(
          await page.getByRole('button', { name: 'Apply Cash/Bank repair', exact: true }).count(),
          0,
        );
        const refused = await page.request.post(`/api/utilities/data-refresh/${operation}/apply`, {
          // Full authority, so the only thing left to refuse it is the year's own data.
          data: {
            previewHash: preview.previewHash,
            confirmation: preview.requiresConfirmation,
            reason: 'older build year',
            operatorPassword: process.env.FEATURE_E2E_PASSWORD ?? '',
            backupReference: checksum,
          },
        });
        const answer = await refused.json();
        assert.equal(refused.status(), 400, JSON.stringify(answer));
        assert.equal(answer.code, 'refused-for-this-data');
        assert.deepEqual(await dayBook(), older, 'nothing is changed');
        return {
          observation: `PAY/${vchNo} listed; ${preview.blockedReason}`,
          expected: 'shown, not applied',
          database: { older },
        };
      } finally {
        await setMainBook(main);
        await ctx.owner.$transaction(async (tx) => {
          await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
          await tx.$executeRawUnsafe(
            `DELETE FROM "company_backup_run" WHERE tenant_id=$1 AND checksum=$2`,
            ctx.tenantId,
            checksum,
          );
        });
        for (const table of ['CASH_DATA', 'AC_DATA', 'ROJ_MEL_DATA', 'TEMP_BOOK_DATA'])
          await exec(
            ctx,
            `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='PAY' AND "VCH_NO"=$2`,
            vchNo,
          );
      }
    },
  ),
  C(
    'account.party-opening-check-and-repair',
    'T07',
    'mutation',
    "G45: AcOp_Ledr (MS_UPDATE.cs:2452, Ac_Ledr.cs:9-26) re-posts each party's opening legs from OP_DATA; the web checks one row per party and data type (book 000 voucher 00000 for every party), finds a damaged leg, posts that opening again and leaves the others (108 of 108 real openings match, D11)",
    async (ctx) => {
      const code = 'DRFOP';
      const operation = 'data-refresh-account-party-opening';
      const checksum = `${'e'.repeat(48)}${String(Date.now()).slice(-16).padStart(16, '0')}`;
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
        const stored = () =>
          ctx.rows(
            `SELECT to_jsonb(t) - 'row_id' r FROM "AC_DATA" t
              WHERE tenant_id=$1 AND "CO_BOOK"='000' AND "AC_CODE"=$2 ORDER BY "LEDR_KEY"`,
            code,
          );
        const writer = await stored();
        await exec(
          ctx,
          `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
           VALUES ($1,'01',$2,1,now(),1,0,$3)`,
          checksum,
          USERS.admin.user,
        );
        await exec(
          ctx,
          `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "CO_BOOK"='000' AND "AC_CODE"=$2 AND "DR_AMT"<>0`,
          code,
        );
        const damaged = await stored();
        assert.notDeepEqual(damaged, writer);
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
        await page.locator('#account-reason').fill('repair the damaged opening leg of a party');
        await page.locator('#account-confirmation').fill(first.requiresConfirmation);
        await page.locator('#account-backup').fill(checksum);
        await page.locator('#account-password').fill(process.env.FEATURE_E2E_PASSWORD ?? '');
        const [response] = await Promise.all([
          page.waitForResponse((value) =>
            isApi(value, `/utilities/data-refresh/${operation}/apply`),
          ),
          page.getByRole('button', { name: 'Apply Party Opening repair', exact: true }).click(),
        ]);
        assert.equal(response.status(), 200, await response.text());
        assert.deepEqual((await response.json()).applied, first.diffs);
        const after = await stored();
        assert.deepEqual(after, writer, 'the repair posts the legs of the Party Opening writer');
        const second = await checkFamily(page, 'party-opening');
        assert.equal(
          second.detail.vouchers.some((v) => v.vchNo === `${code}/A`),
          false,
        );
        return {
          observation: `party ${code}: legs 02/03 posted; the damaged DR_AMT showed as 000/${code}/A differs; the repair posted the opening again`,
          expected: { status: 'differs', changed: 'DR_AMT', repaired: writer },
          database: { legs, damaged, after },
          downstream: { summary: second.detail.summary },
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
    'account.remarks-and-book-types',
    'T07',
    'mutation',
    'The Account button also gives books without a data type the type A (MS_UPDATE.cs:2347-2348) and writes the remark of every voucher again (MS_UPDATE.cs:2354-2379, Ac_Tax.Vch_Remark Ac_Tax.cs:534-760: CASH_DATA mode 3, one row per described line). The web does each with a button of its own and an undo',
    async (ctx) => {
      const book = 'ZR1';
      const remark = () =>
        ctx.rows(
          `SELECT "SR_NO"::int sr,"VCH_REMARK" remark,"AC_CODE" ac,"MAIN_BOOK" main FROM "REMARK_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 ORDER BY 1`,
          book,
        );
      const type = async () =>
        (
          await ctx.rows(
            `SELECT "DATA_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
            book,
          )
        )[0]?.t;
      const cleanup = async () => {
        for (const table of ['CASH_DATA', 'REMARK_DATA', 'BOOK_DATA'])
          await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`, book);
      };
      await cleanup();
      try {
        await exec(
          ctx,
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","CUR_USE","BOOK_TBL_NAME","DATA_TYPE")
           VALUES ($1,'01','01',$2,'DRF REMARK BOOK','CASH PAY','Y','CASH_DATA','')`,
          book,
        );
        await exec(
          ctx,
          `INSERT INTO "CASH_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","CLR_DATE","AC_CODE","IT_DESC")
           SELECT $1::text,'01','01',$3::text,$2::text,'00001',n,"OP_DATE"::date,"OP_DATE"::date,$4::text,CASE n WHEN 1 THEN 'DRF narration' ELSE '' END
             FROM "YEAR_MAST", generate_series(1,2) n WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "CO_YEAR"=$3::text`,
          book,
          YEAR,
          PARTIES.local.code,
        );
        const { page } = await ctx.session(as(USERS.admin.user, 'data-refresh-remarks'));
        await openScreen(page);
        const run = async (caption, id) => {
          await Promise.all([
            page.waitForResponse((value) => isApi(value, `/utilities/data-refresh/${id}/preview`)),
            page
              .getByRole('group', { name: 'Account and Old Field follow-ups' })
              .getByRole('button', { name: caption, exact: true })
              .click(),
          ]);
          const [applied] = await Promise.all([
            page.waitForResponse((value) => isApi(value, `/utilities/data-refresh/${id}/apply`)),
            page.getByRole('button', { name: `Apply ${caption}`, exact: true }).click(),
          ]);
          assert.equal(
            applied.status(),
            200,
            `${caption}: ${applied.status()} ${await applied.text()}`,
          );
        };
        const undo = async (caption) => {
          await page
            .getByRole('button', { name: new RegExp(`^Undo the ${caption} repair`) })
            .first()
            .click();
          const [undone] = await Promise.all([
            page.waitForResponse((value) =>
              /\/utilities\/data-refresh\/runs\/\d+\/undo$/.test(apiPath(value)),
            ),
            page.getByRole('button', { name: 'Undo this repair' }).click(),
          ]);
          assert.equal(
            undone.status(),
            200,
            `${caption}: ${undone.status()} ${await undone.text()}`,
          );
          await page.getByText(new RegExp(`${caption} repair was undone`)).waitFor();
        };
        await run('Remarks', 'data-refresh-remarks');
        const written = await remark();
        assert.deepEqual(written, [
          { sr: 1, remark: 'DRF narration', ac: PARTIES.local.code, main: 'CASH PAY' },
        ]);
        await undo('Remarks');
        assert.deepEqual(await remark(), []);
        await run('Book Types', 'data-refresh-book-type');
        const typed = await type();
        assert.equal(typed, 'A');
        await undo('Book Types');
        assert.equal(await type(), '');
        const runs = await ctx.rows(
          `SELECT DISTINCT ON (operation_id) operation_id op, state FROM "data_repair_run"
            WHERE tenant_id=$1 AND operation_id IN ('data-refresh-remarks','data-refresh-book-type')
            ORDER BY operation_id, row_id DESC`,
        );
        assert.deepEqual(runs, [
          { op: 'data-refresh-book-type', state: 'undone' },
          { op: 'data-refresh-remarks', state: 'undone' },
        ]);
        return {
          observation:
            'Remarks wrote the narration of the voucher that had none in the ledger, Book Types gave the book the type A, and each undo put the earlier state back',
          expected: { remark: 'DRF narration', type: 'A' },
          database: { written, typed },
          downstream: { runs },
        };
      } finally {
        await cleanup();
      }
    },
  ),
];
