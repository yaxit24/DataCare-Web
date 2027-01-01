import { openSettlement } from './salesFold.mjs';
import { assertInSight, printMenu } from './printMenu.mjs';
import assert from 'node:assert/strict';
import { businessToday } from '../fixtures/businessClock.mjs';
import { ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { as, seedApprovalTag, YEAR } from './approvalHelpers.mjs';
import { deleteSale } from './inventoryFlows.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

/**
 * The Sales rows of docs/parity/functions/sales.md closed by WP-FX14: loose pieces and order helps (SAL-060, 082 to 103),
 * the Voucher No box (SAL-404 to 421), balances (SAL-433, 434), PAN (SAL-451), capitals (SAL-457), the totals' keys
 * (SAL-482 to 488), Esc (SAL-655 to 658) and the stone grid (SAL-113 to 115). Figures by hand from NextDm TR_SALE.cs.
 * Line A: net 63,609; with 3% tax 1,908.27 the bill is 65,517.27.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceFx14Cases(h) {
  const { C, BOOK, LINE_A } = h;
  const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
  const box = (page, name) => page.getByLabel(name, { exact: true });
  const value = (page, name) => box(page, name).inputValue();
  const becomes = async (page, read, want) => {
    let got = await read();
    for (let i = 0; i < 50 && got !== want; i++) {
      await page.waitForTimeout(100);
      got = await read();
    }
    assert.equal(got, want);
  };
  /** The caption (or name) of the box the cursor is in. */
  const focused = (page) =>
    page.evaluate(() => {
      const at = document.activeElement;
      const caption = at?.closest('.field')?.querySelector('label')?.textContent;
      return at?.getAttribute('aria-label') ?? caption ?? at?.textContent?.trim() ?? '';
    });
  const open = async (ctx, party = PARTIES.local.code) => {
    const { page } = await ctx.session();
    await page.setViewportSize({ width: 1366, height: 768 });
    await h.openSales(page);
    if (party) await h.pickParty(page, party);
    return page;
  };
  const saved = async (page) => {
    const response = await h.save(page);
    assert.equal(response.status(), 201, await response.text());
    return String((await response.json()).vchNo).padStart(5, '0');
  };
  const dialogs = (page) => {
    const seen = [];
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => {
      seen.push(dialog.message());
      void dialog.accept();
    });
    return seen;
  };
  /** The bills of these cases go again, so the modules after this one find the loose gold stock they count on. */
  const remove = async (page, vchNo) => {
    dialogs(page);
    await deleteSale(page, vchNo);
  };
  const path = (page) => new URL(page.url()).pathname;

  return [
    C(
      'fx14.loose-piece',
      'T05',
      'mutation',
      'SAL-060, TR_SALE.cs:12234-12342: N in TagNo fills the one loose piece in stock and lists several (TagNo, ItName, ItCode, DesignNo, GrWt, NetWt, Mrp); :15546-15600: the bill line keeps the serial and the piece leaves the list',
      async (ctx) => {
        // Two pieces returned loose: a tag of the fixture renamed to 'N', as TR_SALE_RTN.cs:13895-13979 writes it.
        const pieces = [await seedApprovalTag(ctx, 'LSA'), await seedApprovalTag(ctx, 'LSB')];
        const serials = pieces.map((p) => p.serial);
        for (const table of ['BAR_DETL', 'MAIN_STOCK'])
          await exec(
            ctx,
            `UPDATE "${table}" SET "TAG_NO"='N' WHERE tenant_id=$1 AND "VCH_SRNO"::bigint = ANY($2::bigint[])`,
            serials,
          );
        const page = await open(ctx);
        try {
          await box(page, 'Tag line 1').fill('N');
          await box(page, 'Tag line 1').press('Enter');
          const help = page.getByRole('dialog', { name: 'Loose pieces' });
          await help.waitFor();
          const listed = (await help.innerText()).split(ITEMS.gold.code).length - 1;
          assert.ok(listed >= 2, `${listed} loose pieces listed`);
          await ctx.shot(page, 'sales-loose-pieces');
          await page.keyboard.press('Enter');
          await becomes(page, () => value(page, 'Item line 1'), ITEMS.gold.code);
          assert.equal(await value(page, 'Gross line 1'), '10.5');
          await box(page, 'Rate line 1').fill('6000');
          const vchNo = await saved(page);
          const [line] = await ctx.rows(
            `SELECT "TAG_NO" tag,"VCH_SRNO"::int serial FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            vchNo,
          );
          assert.equal(line.tag, 'N');
          assert.ok(serials.includes(line.serial), `serial ${line.serial}`);
          const left = await page.evaluate(() =>
            fetch('/api/sales/loose-pieces?itType=G').then((r) => r.json()),
          );
          assert.ok(
            !left.some((r) => Number(r.vchSrno) === line.serial),
            'sold piece still listed',
          );
          await remove(page, vchNo);
          return {
            observation: `${listed} pieces listed; saved ${JSON.stringify(line)}`,
            expected: { tag: 'N', serial: serials },
            database: { line },
            downstream: { left: left.length },
          };
        } finally {
          for (const table of ['BAR_DETL', 'MAIN_STOCK'])
            await exec(
              ctx,
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "VCH_SRNO"::bigint = ANY($2::bigint[])`,
              serials,
            );
        }
      },
    ),

    C(
      'fx14.tag-on-two-pieces',
      'T05',
      'read-only',
      'SAL-059, TR_SALE.cs:12311-12342: a typed tag number that is on two pieces in stock opens the help over those two; the chosen piece fills the row',
      async (ctx) => {
        const pieces = [await seedApprovalTag(ctx, 'TWA'), await seedApprovalTag(ctx, 'TWB')];
        const serials = pieces.map((p) => p.serial);
        const tag = pieces[0].tag;
        for (const table of ['BAR_DETL', 'MAIN_STOCK'])
          await exec(
            ctx,
            `UPDATE "${table}" SET "TAG_NO"=$2,"ITM_GWT"=12,"ITM_NWT"=11 WHERE tenant_id=$1 AND "VCH_SRNO"::bigint=$3::bigint`,
            ...[tag, serials[1]],
          );
        const page = await open(ctx);
        try {
          await box(page, 'Tag line 1').fill(tag);
          await box(page, 'Tag line 1').press('Enter');
          const help = page.getByTestId('lookup-help');
          await help.waitFor();
          const listed = (await help.innerText()).split(tag).length - 1;
          assert.equal(listed, 2);
          assert.equal(await value(page, 'Item line 1'), '');
          await ctx.shot(page, 'sales-tag-on-two-pieces');
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('Enter');
          await becomes(page, () => value(page, 'Gross line 1'), '12');
          assert.equal(await value(page, 'Tag line 1'), tag);
          return {
            observation: `${listed} pieces listed for ${tag}; the 12 g piece fills the row`,
            expected: { listed: 2, gross: 12 },
            database: { serials },
            downstream: {},
          };
        } finally {
          for (const table of ['BAR_DETL', 'MAIN_STOCK'])
            await exec(
              ctx,
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "VCH_SRNO"::bigint = ANY($2::bigint[])`,
              serials,
            );
        }
      },
    ),

    C(
      'fx14.order-helps',
      'T05',
      'read-only',
      'SAL-102/103, TR_SALE.cs:12069-12107: F1 in Rate lists the party orders; RATE_FIX Y brings the rate, the labour rate comes always; SAL-082, :11891-11909: F1 in TagNo lists the order tags; SAL-097 to 100, :13043-13063, :16575-16589: the item name and its stock beside Print Name',
      async (ctx) => {
        const source = await seedApprovalTag(ctx, 'ORT');
        const day = businessToday();
        await exec(
          ctx,
          `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","HD_VCH_NO","VCH_DATE","AC_CODE","AC_NAME","ADV_AMT","ORD_ADJ_AMT")
           VALUES ($1,'01','01',$2,'SOR','09914','09914',$3::date,$4,$5,0,0)`,
          ...[YEAR, day, PARTIES.local.code, PARTIES.local.name],
        );
        await exec(
          ctx,
          `INSERT INTO "SL_ORD_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","VCH_DATE","IT_CODE","IT_TYPE",
             "ITM_REMARK","ITM_GWT","ITM_RATE","LBR_RATE","RATE_FIX","TAG_SALE","TAG_STK_LESS")
           VALUES ($1,'01','01',$2,'SOR','09914',1,1,$3::date,$4,'G','RING',10.5,6123.45,237.5,'Y','N','N')`,
          ...[YEAR, day, ITEMS.gold.code],
        );
        await exec(
          ctx,
          `UPDATE "BAR_DETL" SET "ORD_NO"='09914',"ORD_YRCD"=$2,"ORD_DBCD"='SOR',"ORD_SRNO"=1,"ORD_AC"=$3
            WHERE tenant_id=$1 AND "TAG_NO"=$4`,
          ...[YEAR, PARTIES.local.code, source.tag],
        );
        try {
          const page = await open(ctx);
          await h.fillLine(page, 0, { ...LINE_A, rate: '1' });
          await page.getByTestId('sales-item-label').filter({ hasText: ITEMS.gold.name }).waitFor();
          // :13043-13053: the untagged MAIN_STOCK rows of the item, or the bare label without one.
          const [own] = await ctx.rows(
            `SELECT count(*)::int n,sum(s*coalesce("ITM_PCS",0))::int pcs,sum(s*"ITM_GWT")::numeric(18,2)::text g,sum(s*"ITM_NWT")::numeric(18,2)::text w
               FROM (SELECT *,CASE WHEN "ITM_SIGN"='+' THEN 1 ELSE -1 END s FROM "MAIN_STOCK") m
              WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "IT_CODE"=$3 AND "TAG_NO"='N'`,
            ...[YEAR, ITEMS.gold.code],
          );
          const stock = await page.getByTestId('sales-item-stock').innerText();
          assert.equal(stock, own.n ? `P= ${own.pcs} G= ${own.g} N= ${own.w}` : 'Itm Stk :');
          await box(page, 'Rate line 1').press('F1');
          const rates = page.getByRole('dialog', { name: 'Order rates' });
          await rates.waitFor();
          await rates.locator('input').first().fill('09914');
          await rates.getByText('09914', { exact: true }).first().waitFor();
          await page.keyboard.press('Enter');
          await becomes(page, () => value(page, 'Rate line 1'), '6123.45');
          await box(page, 'Tag line 1').press('F1');
          const tags = page.getByRole('dialog', { name: 'Order tags' });
          await tags.getByText(source.tag, { exact: true }).first().waitFor();
          await ctx.shot(page, 'sales-order-tags');
          await tags.locator('input').first().fill('09914');
          await page.keyboard.press('Enter');
          await becomes(page, () => value(page, 'Tag line 1'), source.tag);
          await becomes(page, () => value(page, 'Gross line 1'), '10.5');
          return {
            observation: `rate 6123.45 from order 09914; tag ${source.tag} from the order; stock label ${stock}`,
            expected: { rate: '6123.45', gross: '10.5' },
          };
        } finally {
          for (const table of ['SL_ORD_DETL', 'SL_ORD_DATA'])
            await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "VCH_NO"='09914'`);
          for (const table of ['BAR_DETL', 'MAIN_STOCK'])
            await exec(
              ctx,
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
              source.tag,
            );
        }
      },
    ),

    C(
      'fx14.voucher-no-box',
      'T17',
      'mutation',
      "SAL-404, TR_SALE.cs:4814, :16834: Voucher No is read-only until a double click; SAL-409, :16525-16559: F1 lists the book's bills; SAL-413, :16870-16898: Ctrl+V those with another party name; SAL-411, :16937-16994: the < and > buttons; SAL-414, :17721-17724: a double click on Book shows HD_VCH_NO; SAL-421: the stored time",
      async (ctx) => {
        const page = await open(ctx);
        await h.fillLine(page, 0, LINE_A);
        const earlier = await saved(page);
        await h.pickParty(page, PARTIES.local.code);
        await h.fillLine(page, 0, LINE_A);
        const vchNo = await saved(page);
        const number = box(page, 'Voucher No');
        const readOnly = () => number.evaluate((el) => el.readOnly);
        assert.equal(await readOnly(), true);
        await number.dblclick();
        assert.equal(await readOnly(), false);
        await fillVoucherNo(page, vchNo);
        await number.press('Enter');
        const loaded = page.getByTestId('sales-loaded').filter({ hasText: `Loaded #${vchNo}` });
        await loaded.waitFor();
        assert.equal(await readOnly(), true);
        const [stored] = await ctx.rows(
          `SELECT to_char("VCH_TIME",'HH24:MI:SS') t,"HD_VCH_NO" hd FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        await becomes(page, () => page.getByTestId('sales-time').innerText(), stored.t);
        await page.locator('.field > label', { hasText: /^Book$/ }).dblclick();
        assert.equal(await value(page, 'Hidden voucher no'), String(stored.hd ?? ''));
        // The bill's own name is the master's: Ctrl+V does not list it until it differs.
        const list = async (key, name) => {
          await number.focus();
          await page.keyboard.press(key);
          const help = page.getByRole('dialog', { name });
          await help.waitFor();
          const text = await help.innerText();
          await page.keyboard.press('Escape');
          await help.waitFor({ state: 'detached' });
          return text;
        };
        assert.ok((await list('F1', 'Sales bills')).includes(vchNo));
        const NAMES = 'Bills with another party name';
        assert.ok(!(await list('Control+v', NAMES)).includes(vchNo));
        await exec(
          ctx,
          `UPDATE "SL_DATA" SET "AC_NAME"='ANOTHER NAME' WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.ok((await list('Control+v', NAMES)).includes(vchNo));
        const before = page.getByTestId('sales-loaded').filter({ hasText: `Loaded #${earlier}` });
        await page.getByRole('button', { name: '◀', exact: true }).click();
        await before.waitFor();
        await page.getByRole('button', { name: '▶', exact: true }).click();
        await loaded.waitFor();
        await remove(page, vchNo);
        await remove(page, earlier);
        return {
          observation: `read-only, opened by a double click; lists checked; time ${stored.t}; < opened ${earlier}, > ${vchNo}`,
          expected: { readOnly: true, differs: 'only after the name differs' },
          database: { stored },
          downstream: { previous: earlier, next: vchNo },
        };
      },
    ),

    C(
      'fx14.totals-keys',
      'T17',
      'read-only',
      'SAL-482, TR_SALE.cs:18425-18947: Enter from Discount to the tax, Cheque, Card, order, old metal, scheme, Cash, Cash Paid, Kasar, Employee, Bank Name, Cr Days, Vch Desc, Save; SAL-484, :18351-18374: the arrows; SAL-655/657, :16215-16239: Esc in the grid to Discount, in the totals to Employee; SAL-485, :18315: F1 on Discount; SAL-488, :17914-17952: lengths',
      async (ctx) => {
        const page = await open(ctx);
        await h.fillLine(page, 0, LINE_A);
        await box(page, 'Net Wt line 1').press('Escape');
        await becomes(page, () => focused(page), 'Discount ₹');
        const walk = ['Discount ₹'];
        for (let i = 0; i < 16; i++) {
          const from = walk[walk.length - 1];
          await page.keyboard.press('Enter');
          await becomes(page, async () => (await focused(page)) !== from, true);
          walk.push(await focused(page));
          if (walk[walk.length - 1] === 'Save') break;
        }
        assert.deepEqual(walk, [
          ...['Discount ₹', 'Tax', 'Cheque ₹', 'Card ₹', 'Order Amt', 'Old Gold ₹', 'Old Silver ₹'],
          ...['Scheme Amount', 'Cash ₹', 'Cash Paid', 'Kasar ₹', 'Employee', 'Bank Name', 'CrDay'],
          ...['Vch Desc', 'Save'],
        ]);
        await ctx.shot(page, 'sales-settlement-panel');
        const cash = page.getByTestId('sales-cash');
        await cash.focus();
        await page.keyboard.press('ArrowDown');
        const down = await focused(page);
        await page.keyboard.press('ArrowUp');
        const up = await focused(page);
        await page.keyboard.press('ArrowUp');
        const scheme = await focused(page);
        assert.deepEqual([down, up, scheme], ['Cash Paid', 'Cash ₹', 'Scheme Amount']);
        await page.keyboard.press('Escape');
        await becomes(page, () => focused(page), 'Employee');
        const seen = dialogs(page);
        await page.locator('[data-totals-label]').focus();
        await page.keyboard.press('F1');
        for (let i = 0; i < 50 && !seen.length; i++) await page.waitForTimeout(100);
        assert.match(seen[0] ?? '', /^This Function Not Working in Your Software Virson/);
        await h.field(page, 'UPI ₹').press('F1');
        await becomes(page, () => focused(page), 'UPI AcCode line 1');
        const lengths = {};
        for (const label of ['Bank Name', 'CrDay', 'Vch Desc', 'Cheque No', 'Cash ₹'])
          lengths[label] = await h.field(page, label).evaluate((el) => el.maxLength);
        assert.deepEqual(lengths, {
          ...{ 'Bank Name': 50, CrDay: 3, 'Vch Desc': 250, 'Cheque No': 10, 'Cash ₹': 12 },
        });
        return {
          observation: `${walk.join(' > ')}; Down ${down}, Up ${up}, Up ${scheme}`,
          expected: { esc: ['Discount ₹', 'Employee'], lengths },
        };
      },
    ),

    C(
      'fx14.balances-capitals-boxes',
      'T01',
      'read-only',
      'SAL-433/434, TR_SALE.cs:19178-19209: with a nil opening the closing is the Os Amt, 65,517.27 : Dr Amt, 60,000 cash leaves 5,517.27; SAL-457, :14703-14714: typed letters are capitals; SAL-438, :19239-19245: Customer Name is read-only for an account; SAL-460/461: no Hallmark chg or TDS box',
      async (ctx) => {
        const page = await open(ctx);
        const query = new URLSearchParams({
          ...{ coBook: BOOK, acCode: PARTIES.local.code, vchDate: businessToday(), vchNo: '' },
        });
        const opening = await page.evaluate(
          async (url) => (await fetch(url).then((r) => r.json())).amount,
          `/api/sales/opening-balance?${query}`,
        );
        assert.equal(typeof opening, 'number');
        await h.fillLine(page, 0, LINE_A);
        const closing = page.getByTestId('sales-closing-balance');
        const label = (amount) =>
          amount > 0
            ? `${amount.toFixed(2)} : Cr Amt`
            : amount < 0
              ? `${(-amount).toFixed(2)} : Dr Amt`
              : ': Amt';
        await becomes(page, () => closing.innerText(), label(opening - 65517.27));
        await page.getByTestId('sales-cash').fill('60000');
        await becomes(page, () => closing.innerText(), label(opening - 5517.27));
        const description = h.field(page, 'Vch Desc');
        await description.focus();
        await page.keyboard.type('gold ring for mrs. k');
        assert.equal(await description.inputValue(), 'GOLD RING FOR MRS. K');
        const nameLocked = await h.field(page, 'Customer Name').evaluate((el) => el.readOnly);
        assert.equal(nameLocked, true);
        for (const label of ['Hallmark chg ₹', 'TDS %'])
          assert.equal(await page.locator('label', { hasText: label }).count(), 0, label);
        return {
          observation: `opening ${opening}, closing ${await closing.innerText()}`,
          expected: { closing: label(opening - 5517.27) },
        };
      },
    ),

    C(
      'fx14.pan-box',
      'T02',
      'mutation',
      'SAL-451, TR_SALE.cs:14958-14962, :20367-20378: over the PAN limit the refusal opens the Pan No box with the cursor in it; Enter writes AC_MAST.AC_PANNO, says Pancard is Update..., and goes to Save',
      async (ctx) => {
        const [was] = await ctx.rows(
          `SELECT "AC_PANNO" pan FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
          PARTIES.local.code,
        );
        const [limit] = await ctx.rows(
          `SELECT "PAN_CARD_VAL"::text v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
        );
        const pan = (v) =>
          exec(
            ctx,
            `UPDATE "AC_MAST" SET "AC_PANNO"=$2 WHERE tenant_id=$1 AND "AC_CODE"=$3`,
            v,
            PARTIES.local.code,
          );
        const setLimit = (v) =>
          exec(
            ctx,
            `UPDATE "CO_SET" SET "PAN_CARD_VAL"=$2::numeric WHERE tenant_id=$1 AND "CO_CODE"='01'`,
            v,
          );
        await pan('');
        await setLimit('50000');
        try {
          const page = await open(ctx);
          const seen = dialogs(page);
          await h.fillLine(page, 0, LINE_A);
          const refused = await h.save(page);
          assert.equal(refused.status(), 400);
          await becomes(page, () => focused(page), 'Pan No');
          // B450: the box is not behind the action bar, and the form did not move up under the refusal to show it.
          await page.locator('[data-shell-message="pinned"]').waitFor();
          await ctx.shot(page, 'sales-pan-box');
          await assertInSight(page.locator('#sales-party-pan'));
          const title = await page
            .getByRole('heading', { name: 'Sales', exact: true })
            .boundingBox();
          const refusal = await page.locator('[data-shell-message="pinned"]').boundingBox();
          assert.ok(title.y >= refusal.y + refusal.height, 'the head of the form stays in sight');
          await page.keyboard.type('abcde1234f');
          await page.keyboard.press('Enter');
          await becomes(page, () => focused(page), 'Save');
          assert.deepEqual(seen, ['Pancard is Update...']);
          const [now] = await ctx.rows(
            `SELECT "AC_PANNO" pan FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
            PARTIES.local.code,
          );
          assert.equal(now.pan, 'ABCDE1234F');
          const vchNo = await saved(page);
          await remove(page, vchNo);
          return {
            observation: `refused, PAN typed, saved as ${vchNo}`,
            expected: { pan: 'ABCDE1234F' },
            database: { now },
            downstream: { saved: vchNo },
          };
        } finally {
          await pan(was?.pan ?? '');
          await setLimit(limit?.v ?? null);
        }
      },
    ),

    C(
      'fx14.escape-closes',
      'T17',
      'read-only',
      'SAL-658, TR_SALE.cs:16241-16243: Esc outside the grids closes the form while OldValTot = NewValTot, on a new bill and on an opened one; a changed bill stays',
      async (ctx) => {
        const page = await open(ctx);
        await h.fillLine(page, 0, LINE_A);
        const vchNo = await saved(page);
        const from = async () => {
          await page.goto('/dashboard');
          await h.openSales(page);
        };
        await from();
        // Description is a box on the screen in Lite and in the folded panel of the other editions.
        await openSettlement(page);
        await h.field(page, 'Vch Desc').focus();
        await page.keyboard.press('Escape');
        await page.waitForURL((url) => url.pathname !== '/txn/sales');
        await from();
        await h.loadVoucher(page, vchNo);
        await box(page, 'Rate line 1').fill('6000');
        await h.field(page, 'Employee').focus();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
        assert.equal(path(page), '/txn/sales', 'a changed bill stays');
        await h.loadVoucher(page, vchNo);
        // The bill was already the loaded one: its own rate is back once it is read again.
        await becomes(page, () => value(page, 'Rate line 1'), '6123.45');
        await h.field(page, 'Bank Name').focus();
        await page.keyboard.press('Escape');
        await page.waitForURL((url) => url.pathname !== '/txn/sales');
        await remove(page, vchNo);
        return {
          observation: 'closed on a new bill and an unchanged one; a changed one stayed',
          expected: { closes: 'only without a change' },
        };
      },
    ),

    C(
      'fx14.stone-grid-keys',
      'T17',
      'read-only',
      'SAL-113, TR_SALE.cs:8125-8150: Ctrl+D asks "This Row Record will Removed permantley ?" and says "Record is Deleted...."; SAL-114, :8156-8189: the arrows; SAL-115, :8379-8431: lengths; SAL-656, :16227-16233: Esc back to the item row, on the cell after GrWt (MSG.Col += 1), LsWt',
      async (ctx) => {
        const page = await open(ctx);
        const seen = dialogs(page);
        await h.fillLine(page, 0, LINE_A);
        await box(page, 'Gross line 1').press('Enter');
        const at = () =>
          page.evaluate(() => {
            const cell = document.activeElement?.closest('[data-stone-row]');
            return cell ? `${cell.dataset.stoneRow},${cell.dataset.stoneCell}` : '';
          });
        await becomes(page, at, '0,IT_CODE');
        const cell = (row, key) =>
          page.locator(`[data-stone-row="${row}"][data-stone-cell="${key}"] input`).first();
        await cell(0, 'IT_NAME').fill('RUBY');
        await cell(0, 'IT_PCS').fill('2');
        await cell(0, 'IT_PCS').press('ArrowDown');
        await becomes(page, at, '1,IT_PCS');
        await page.keyboard.press('ArrowUp');
        await becomes(page, at, '0,IT_PCS');
        const lengths = [];
        for (const key of ['IT_CODE', 'IT_NAME', 'IT_PCS', 'IT_RATE_TYPE'])
          lengths.push(await cell(0, key).evaluate((el) => el.maxLength));
        assert.deepEqual(lengths, [5, 50, 6, 1]);
        await cell(0, 'IT_PCS').press('Control+d');
        for (let i = 0; i < 50 && seen.length < 2; i++) await page.waitForTimeout(100);
        assert.deepEqual(seen, [
          'This Row Record will Removed permantley ?',
          'Record is Deleted....',
        ]);
        await becomes(page, () => cell(0, 'IT_NAME').inputValue(), '');
        await cell(0, 'IT_NAME').press('Escape');
        await becomes(page, () => focused(page), 'Ls Wt line 1');
        return {
          observation: `row removed after ${JSON.stringify(seen)}; lengths ${lengths}`,
          expected: { lengths: [5, 50, 6, 1], esc: 'Ls Wt line 1' },
        };
      },
    ),

    C(
      'fx14.report-bill-closes',
      'T17',
      'mutation',
      'SAL-624, TR_SALE.cs:16054-16058: a bill opened from a report (FormVchNo) is saved and the form closes, without a print; SAL-651, :16113-16202: the Sales bill list has no Delete',
      async (ctx) => {
        const page = await open(ctx);
        await h.fillLine(page, 0, LINE_A);
        const vchNo = await saved(page);
        await page.getByRole('button', { name: 'Close', exact: true }).click();
        await page.getByRole('button', { name: /Recent vouchers/ }).click();
        const list = page.locator('table', { has: page.locator('[data-voucher-load]') });
        await list.first().waitFor();
        assert.equal(await list.getByRole('button', { name: 'Delete' }).count(), 0);
        await page.goto('/reports/sales-register');
        await page.getByRole('button', { name: 'Run', exact: true }).waitFor();
        await page.goto(`/txn/sales?coBook=${BOOK}&vchNo=${vchNo}`);
        await page.getByTestId('sales-loaded').filter({ hasText: vchNo }).waitFor();
        await box(page, 'Rate line 1').fill('6000');
        const edited = await h.save(page, 'Save', { keepMenu: true });
        assert.equal(edited.status(), 200);
        await page.waitForURL('**/reports/sales-register');
        assert.equal(await printMenu(page).count(), 0);
        const [line] = await ctx.rows(
          `SELECT "ITM_RATE"::float rate FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.equal(line.rate, 6000);
        await remove(page, vchNo);
        return {
          observation: `saved ${JSON.stringify(line)} and back on the report`,
          expected: { path: '/reports/sales-register', rate: 6000 },
          database: { line },
          downstream: { path: '/reports/sales-register' },
        };
      },
    ),

    C(
      'fx14.number-taken',
      'T01',
      'mutation',
      "SAL-546, TR_SALE.cs:14966-14977: another user saved the number this bill shows: Current Voucher No has been changd New Voucher No is '...'",
      async (ctx) => {
        const first = await open(ctx);
        await h.fillLine(first, 0, LINE_A);
        const shown = await value(first, 'Voucher No');
        const { page: other } = await ctx.session(as(USERS.clerk.user));
        await h.openSales(other);
        await h.pickParty(other, PARTIES.local.code);
        await h.fillLine(other, 0, LINE_A);
        const theirs = await saved(other);
        assert.equal(theirs, shown);
        const seen = dialogs(first);
        const mine = await saved(first);
        assert.equal(Number(mine), Number(shown) + 1);
        for (let i = 0; i < 50 && !seen.length; i++) await first.waitForTimeout(100);
        assert.deepEqual(seen, [`Current Voucher No has been changd New Voucher No is '${mine}'`]);
        await remove(first, mine);
        await remove(first, theirs);
        return {
          observation: `both showed ${shown}; saved ${theirs} and ${mine}; ${seen[0]}`,
          expected: { mine: Number(shown) + 1 },
          database: { theirs, mine },
          downstream: { message: seen[0] },
        };
      },
    ),

    C(
      'fx14.picture-and-second-forms',
      'T17',
      'read-only',
      'SAL-101, TR_SALE.cs:16666-16767: the picture of the tag on the row; SAL-456, :16998-17013: a double click shows it large and another closes it; SAL-134, :6945-6951: F1 in the UPI account help opens the Account master; SAL-150, :6469-6506: F1 on a credit note number opens Sales Return',
      async (ctx) => {
        const source = await seedApprovalTag(ctx, 'PIC');
        const png =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
        await exec(
          ctx,
          `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","IMAGE_TYPE","MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES")
           VALUES ($1,'01','01','TAG',$2,$3,'T','image/png',length(decode($4,'base64')),decode($4,'base64'))`,
          ...[source.tag, source.serial, png],
        );
        try {
          const page = await open(ctx);
          await box(page, 'Tag line 1').fill(source.tag);
          await box(page, 'Tag line 1').press('Enter');
          await becomes(page, () => value(page, 'Item line 1'), ITEMS.gold.code);
          await box(page, 'Rate line 1').focus();
          const picture = page.getByTestId('sales-row-picture');
          await picture.waitFor();
          const large = page.getByTestId('sales-row-picture-large');
          await picture.dblclick();
          await large.waitFor();
          await large.dblclick();
          await large.waitFor({ state: 'detached' });
          const popupOf = async (act) => {
            const [popup] = await Promise.all([page.waitForEvent('popup'), act()]);
            await popup.waitForURL((url) => url.pathname !== 'blank');
            const at = new URL(popup.url()).pathname;
            await popup.close();
            return at;
          };
          await h.field(page, 'UPI ₹').press('F1');
          await becomes(page, () => focused(page), 'UPI AcCode line 1');
          await box(page, 'UPI AcCode line 1').fill('NOSUCH');
          await page.keyboard.press('Enter');
          await page.getByRole('dialog', { name: 'UPI account help' }).waitFor();
          const account = await popupOf(() => page.keyboard.press('F1'));
          await h.field(page, 'Current Adjustment').press('F1');
          await becomes(page, () => focused(page), 'Credit Note No line 1');
          const creditNote = await popupOf(() => page.keyboard.press('F1'));
          assert.deepEqual([account, creditNote], ['/masters/party', '/txn/sale-return']);
          // SAL-150, TR_SALE.cs:6493-6494, TR_SALE_RTN.cs:15140-15155: a bill with a party hands it over and the cursor
          // starts at the bill number.
          await h.pickParty(page, PARTIES.interState.code);
          await h.field(page, 'Current Adjustment').press('F1');
          await becomes(page, () => focused(page), 'Credit Note No line 1');
          const [handed] = await Promise.all([
            page.waitForEvent('popup'),
            page.keyboard.press('F1'),
          ]);
          await becomes(handed, () => focused(handed), 'Orig Bill No');
          const party = await handed.getByPlaceholder('search accounts… (F1)').first().inputValue();
          assert.equal(party, PARTIES.interState.code);
          await handed.close();
          return {
            observation: `picture shown and enlarged; opened ${account} and ${creditNote}`,
            expected: { opened: ['/masters/party', '/txn/sale-return'] },
          };
        } finally {
          await exec(
            ctx,
            `DELETE FROM "ENTITY_IMAGE" WHERE tenant_id=$1 AND "ENTITY_KEY"=$2`,
            source.tag,
          );
          for (const table of ['BAR_DETL', 'MAIN_STOCK'])
            await exec(
              ctx,
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
              source.tag,
            );
        }
      },
    ),
  ];
}
