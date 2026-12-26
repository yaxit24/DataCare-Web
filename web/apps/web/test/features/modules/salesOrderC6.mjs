// Package C6: the Sales Order form's number box, totals grid, row strip and row details as TR_SALE_ORD has them.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { ITEMS, PARTIES } from '../fixtures/catalogue.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
/** A PNG of random colours, which no packing makes smaller: a stand-in for a camera's photograph. */
function noisePng(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0]);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  const pixels = randomBytes((width * 3 + 1) * height);
  for (let row = 0; row < height; row++) pixels[row * (width * 3 + 1)] = 0;
  return Buffer.concat([
    PNG.subarray(0, 8),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const UPI_CHANGED = 'Please First Save Voucher... Because Upi Entery is Change In Upi Form...';

export function salesOrderC6Cases(h) {
  const { C, BOOK, LINE_W } = h;
  const at = (page) =>
    page.evaluate(
      () => document.activeElement?.getAttribute('aria-label') || document.activeElement?.id || '',
    );
  const lands = async (page, want) => {
    for (let i = 0; i < 50 && (await at(page)) !== want; i++) await page.waitForTimeout(100);
    assert.equal(await at(page), want, `the cursor is in ${await at(page)}, not in ${want}`);
  };
  /** Enter, then the cell the cursor lands on. */
  const enter = async (page, want) => {
    await page.keyboard.press('Enter');
    await lands(page, want);
  };
  const box = (page, label) => page.getByLabel(label, { exact: true });
  /** The program's messages, each answered with OK. */
  const listen = (page) => {
    const said = [];
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => {
      if (dialog.type() !== 'beforeunload') said.push(dialog.message());
      void dialog.accept();
    });
    return said;
  };
  const run = (ctx, sql, ...values) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...values);
  const number = async (response) => String((await response.json()).vchNo).padStart(5, '0');
  const remove = async (page, vchNo) => {
    await h.loadOrder(page, vchNo);
    const [deleted] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'DELETE'),
      page.getByRole('button', { name: 'Delete', exact: true }).click(),
    ]);
    assert.equal(deleted.status(), 200, await deleted.text());
  };
  return [
    C(
      'c6.totals-walk',
      'T07',
      'mutation',
      'SOR-159, SOR-089, SOR-097, SOR-103, SOR-164, TR_SALE_ORD.cs:10943-11289, :10868-10878, :3808-3827, :4151-4160, :8890: Enter goes down the totals grid, an amount asks for its account first, F1 on the UPI amount opens the UPI rows, an Old Gold amount opens the old metal rows, a blank code leaves them, and an unsaved UPI amount keeps Cancel and Exit shut',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const said = listen(page);
        await h.openOrder(page);
        await h.pickCustomer(page, PARTIES.local.code);
        await h.fillLine(page, 1, LINE_W);
        await box(page, 'Size item 1').focus();
        await page.keyboard.press('Escape');
        await lands(page, 'sales-order-tax-code');
        await enter(page, 'Upi / Cash Amt');
        await page.keyboard.type('1000');
        await enter(page, 'Cheque Amt');
        await page.keyboard.type('500');
        await enter(page, 'Bank A/c');
        await page.keyboard.type(PARTIES.bank.code);
        await enter(page, 'Cheque No');
        await page.keyboard.type('778899');
        await enter(page, 'Cheque Amt');
        await enter(page, 'Card Amt');
        await enter(page, 'Old Gold Amt');
        await page.keyboard.type('1');
        await enter(page, 'Old metal item line 1');
        await ctx.shot(page, 'sales-order-c6-totals');
        await enter(page, 'sales-header-schemeAmount');
        await box(page, 'Old Silver Amt').focus();
        await enter(page, 'sales-header-schemeAmount');
        await enter(page, 'Tot Adv Rate');
        await page.keyboard.type('6000');
        await enter(page, 'Fine');
        const fine = await box(page, 'Fine').inputValue();
        await enter(page, 'Employee');
        await page.locator('#sales-header-vchDesc').focus();
        await page.keyboard.press('Enter');
        const onSave = await page.evaluate(() => document.activeElement?.textContent?.trim());
        assert.deepEqual([fine, onSave], ['0.250', 'Save'], `${fine} ${onSave}`);

        await box(page, 'UPI Amt').press('F1');
        await lands(page, 'UPI AcCode line 1');
        await enter(page, 'Upi / Cash Amt'); // a blank AcCode closes the rows
        assert.equal(await box(page, 'UPI AcCode line 1').count(), 0);
        await box(page, 'UPI Amt').press('F1');
        await lands(page, 'UPI AcCode line 1');
        await page.keyboard.type(PARTIES.bank.code);
        await enter(page, 'UPI Type line 1');
        await page.keyboard.type('GPAY');
        await enter(page, 'UPI Id line 1');
        await page.keyboard.type(`C6${Date.now()}`);
        await enter(page, 'UPI Amt line 1');
        await page.keyboard.type('250');
        await enter(page, 'UPI AcCode line 2');
        await enter(page, 'Upi / Cash Amt');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await page.getByRole('button', { name: 'Exit', exact: true }).click();
        assert.deepEqual(said, [UPI_CHANGED, UPI_CHANGED], said.join(' | '));
        assert.match(page.url(), /sales-order/);
        const response = await h.save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = await number(response);
        // With a rate the advance is filed as the rate cut (:9124-9133).
        const [saved] = await ctx.rows(
          `SELECT "CASH_AMT"::float cash,"CHQ_AMT"::float chq,btrim("CHQ_NO") no,btrim("BANK_AC") bank,"UPI_AMT"::float upi,
                  "ADV_AMT"::float adv,"RCUT_AMT"::float cut FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        assert.deepEqual(
          saved,
          {
            ...{ cash: 1000, chq: 500, no: '778899', bank: PARTIES.bank.code },
            ...{ upi: 250, adv: 0, cut: 1750 },
          },
          JSON.stringify(saved),
        );
        // A saved order with its UPI amount unchanged closes with no message.
        await h.loadOrder(page, vchNo);
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await page
          .getByText(`Editing order #${vchNo}`, { exact: true })
          .waitFor({ state: 'detached' });
        assert.equal(said.length, 2);
        return {
          observation: `the walk reached every row; saved ${vchNo} ${JSON.stringify(saved)}`,
          expected: { cut: 1750, refused: UPI_CHANGED },
          database: { saved },
          downstream: { said },
        };
      },
    ),
    C(
      'c6.number-strip-and-details',
      'T04',
      'mutation',
      'SOR-005, SOR-247, TR_SALE_ORD.cs:8388, :9052-9071: the number is typed after a double click, and a number taken meanwhile gives the next with a message; SOR-031, SOR-032, :7802-7806, :10099, :11742-11751: the item name and one Remark box under the grid; SOR-104, SOR-055, :5444-5460, :7807-7831: only the columns the setup shows; SOR-042, :7500-7531: an unknown tag opens the help; SOR-084, :4690-4706: the stone captions',
      async (ctx) => {
        await run(
          ctx,
          `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","YES_NO")
           VALUES($1,'01','SALE_ORDER','Mrp','Mrp','N'),($1,'01','SALE_ORDER','Color','Shade','Y'),($1,'01','TAG_IDTL','DmName','Stone name','Y')`,
        );
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          const said = listen(page);
          await h.openOrder(page);
          const no = box(page, 'Order number');
          await page.waitForFunction(
            () => !!document.getElementById('sales-order-number')?.value.trim(),
          );
          const locked = await no.evaluate((el) => el.readOnly);
          const typed = String(Number(await no.inputValue()) + 2).padStart(5, '0');
          await fillVoucherNo(page, typed, 'Order number');
          await no.press('Enter');
          await lands(page, 'Order date');
          assert.deepEqual([locked, await no.inputValue()], [true, typed]);
          await h.pickCustomer(page, PARTIES.local.code);

          const tag = box(page, 'Tag item 1');
          await tag.fill('NOSUCHTAG');
          await tag.press('Enter');
          await page.getByRole('dialog').first().waitFor();
          await page.keyboard.press('Escape');
          await page.getByRole('dialog').first().waitFor({ state: 'detached' });
          await tag.fill('');
          await h.fillLine(page, 1, LINE_W);
          const [item] = await ctx.rows(
            `SELECT btrim("IT_NAME") name FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2 LIMIT 1`,
            LINE_W.item,
          );
          await page
            .getByTestId('sales-order-item-name')
            .getByText(`${item.name} : It Name`, { exact: true })
            .waitFor();
          await box(page, 'Size item 1').focus();
          await page.keyboard.type('14');
          await enter(page, 'Remark item 1');
          await page.keyboard.type('With a red box');
          await enter(page, 'Pieces item 1');
          const details = page.locator('#sales-order-stones-0');
          const labels = (await details.locator('.field label').allInnerTexts()).map((x) =>
            x.trim(),
          );
          assert.deepEqual(labels.slice(0, 8), [
            ...['Counter', 'Shade', 'Bag Wt', 'Ghat %', 'Ghat Wt', 'Touch', 'Wastage %'],
            'Labour %',
          ]);
          assert.ok(!labels.includes('MRP') && !labels.includes('HUID'), labels.join(', '));
          await details.getByText('Stone name', { exact: true }).waitFor();
          await ctx.shot(page, 'sales-order-c6-strip');

          // Another operator holds the same number: the second save gets the next one and says so.
          const second = await ctx.session();
          const secondSaid = listen(second.page);
          await h.openOrder(second.page);
          await fillVoucherNo(second.page, typed, 'Order number');
          await h.pickCustomer(second.page, PARTIES.local.code);
          await h.fillLine(second.page, 1, LINE_W);
          const first = await h.save(page);
          assert.equal(first.status(), 201, await first.text());
          assert.equal(await number(first), typed);
          const taken = await h.save(second.page);
          assert.equal(taken.status(), 201, await taken.text());
          const given = await number(taken);
          assert.equal(given, String(Number(typed) + 1).padStart(5, '0'));
          await second.page.getByText(`Sales order #${Number(given)} saved`).waitFor();
          assert.deepEqual(
            [said, secondSaid],
            [[], [`Current Voucher No has been changd New Voucher No is  '${given}'`]],
          );
          const [row] = await ctx.rows(
            `SELECT btrim("ITM_SIZE") size,btrim("ITM_REMARK") remark FROM "SL_ORD_DETL"
              WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
            typed,
          );
          assert.deepEqual(row, { size: '14', remark: 'With a red box' });
          await remove(second.page, given);
          await remove(second.page, typed);
          return {
            observation: `typed ${typed}, the second got ${given}; details ${labels.join(', ')}; row ${JSON.stringify(row)}`,
            expected: { typed, given },
            database: { row },
            downstream: { secondSaid },
          };
        } finally {
          await run(
            ctx,
            `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "BOOK_NAME" IN ('SALE_ORDER','TAG_IDTL')`,
          );
        }
      },
    ),
    C(
      'c6.picture-reissue-and-new-tag',
      'T07',
      'mutation',
      'SOR-269, TR_SALE_ORD.cs:11468-11541: a picture is chosen before the first save, once the row has a design number; SOR-073, :7297-7303: F1 in DelDate opens the design for issue again; SOR-052, :7490-7762: a saved row takes a tag; SOR-233: an order opened from a report goes back to it after the save',
      async (ctx) => {
        const { tag, serial } = await h.seedApprovalTag(ctx, 'C6T');
        await run(
          ctx,
          `UPDATE "BAR_DETL" SET "EMP_ISU"='N' WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          tag,
        );
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const said = listen(page);
        await h.openOrder(page);
        await h.pickCustomer(page, PARTIES.local.code);
        await h.fillLine(page, 1, LINE_W);
        const file = page.getByTestId('sales-order-new-image-file');
        await file.click();
        assert.deepEqual(said.splice(0), ['Please Insert Design No and Try..']);
        await box(page, 'Design item 1').fill('C6-DESIGN');
        await file.setInputFiles({ name: 'ring.png', mimeType: 'image/png', buffer: PNG });
        await page.getByTestId('sales-order-new-image-name').waitFor();
        // A photograph over the 4 MB limit is made smaller, not refused.
        const photo = noisePng(2400, 900);
        assert.ok(photo.length > 4 * 1024 * 1024);
        await file.setInputFiles({ name: 'camera.png', mimeType: 'image/png', buffer: photo });
        await page.getByText('camera.jpg is stored when the order is saved').waitFor();
        const stored = page.waitForResponse(
          (r) => r.request().method() === 'POST' && /\/image$/.test(new URL(r.url()).pathname),
        );
        const response = await h.save(page);
        assert.equal(response.status(), 201, await response.text());
        const vchNo = await number(response);
        const picture = await stored;
        assert.ok(picture.ok(), await picture.text());
        const image = async () => (await (await page.request.get(picture.url())).json()).image;
        const kept = await image();
        assert.equal(kept.state, 'present');
        assert.equal(kept.mimeType, 'image/jpeg');

        const detail = async () =>
          (
            await ctx.rows(
              `SELECT "SR_NO"::int sr,btrim("TAG_NO") tag,"VCH_SRNO"::float srno,"DESIGN_ISU" isu,btrim("IT_CODE") item
                 FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
              vchNo,
            )
          )[0];
        await run(
          ctx,
          `UPDATE "SL_ORD_DETL" SET "DESIGN_ISU"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
          vchNo,
        );
        await page.goto('/reports/order-report');
        await page.goto(`/txn/sales-order?coBook=${BOOK}&vchNo=${vchNo}`);
        await page.getByText(`Editing order #${vchNo}`, { exact: true }).waitFor();
        const date = box(page, 'Delivery date item 1');
        const [reissued] = await Promise.all([
          page.waitForResponse((r) => r.url().includes('/design-issue')),
          date.press('F1'),
        ]);
        assert.equal(reissued.status(), 200, await reissued.text());
        for (let i = 0; i < 50 && said.length < 2; i++) await page.waitForTimeout(100);
        assert.deepEqual(said.splice(0), [
          'This Design Re Isu For Ghat...?',
          'Design Re Isu Is UPdate...',
        ]);
        assert.equal((await detail()).isu, 'N');

        const cell = box(page, 'Tag item 1');
        await cell.fill(tag);
        await cell.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
        await cell.press('Enter');
        await page.waitForFunction(
          () => document.querySelector('input[aria-label="Gross weight item 1"]')?.value === '10.5',
        );
        await ctx.shot(page, 'sales-order-c6-new-tag');
        const edited = await h.save(page, 'Update');
        assert.equal(edited.status(), 200, await edited.text());
        await page.waitForURL('**/reports/order-report');
        const row = await detail();
        assert.deepEqual(
          { sr: row.sr, tag: row.tag, srno: row.srno, item: row.item },
          { sr: 1, tag, srno: serial, item: ITEMS.gold.code },
        );
        return {
          observation: `order ${vchNo}: the picture was stored, the design is open again, the row holds ${tag}`,
          expected: { tag, picture: 'present' },
          database: { row },
          downstream: { report: page.url() },
        };
      },
    ),
    C(
      'c6.tag-on-two-pieces',
      'T05',
      'read-only',
      'SOR-044, TR_SALE_ORD.cs:7548-7577: a typed tag number that is on two pieces in stock opens the help over those two; the chosen piece fills the row',
      async (ctx) => {
        const pieces = [await h.seedApprovalTag(ctx, 'OTA'), await h.seedApprovalTag(ctx, 'OTB')];
        const serials = pieces.map((piece) => piece.serial);
        const { tag } = pieces[0];
        for (const table of ['BAR_DETL', 'MAIN_STOCK'])
          await run(
            ctx,
            `UPDATE "${table}" SET "TAG_NO"=$2,"ITM_GWT"=12,"ITM_NWT"=11 WHERE tenant_id=$1 AND "VCH_SRNO"::bigint=$3::bigint`,
            ...[tag, serials[1]],
          );
        await run(
          ctx,
          `UPDATE "BAR_DETL" SET "EMP_ISU"='N' WHERE tenant_id=$1 AND "TAG_NO"=$2`,
          tag,
        );
        try {
          const { page } = await ctx.session();
          await h.openOrder(page);
          await h.pickCustomer(page, PARTIES.local.code);
          await box(page, 'Tag item 1').fill(tag);
          await box(page, 'Tag item 1').press('Enter');
          const help = page.getByTestId('lookup-help');
          await help.waitFor();
          const listed = (await help.innerText()).split(tag).length - 1;
          assert.equal(listed, 2);
          assert.equal(await box(page, 'Item code 1').inputValue(), '');
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('Enter');
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="Gross weight item 1"]')?.value === '12',
          );
          return {
            observation: `${listed} pieces listed for ${tag}; the 12 g piece fills the row`,
            expected: { listed: 2, gross: 12 },
            database: { serials },
            downstream: {},
          };
        } finally {
          for (const table of ['BAR_DETL', 'MAIN_STOCK'])
            await run(
              ctx,
              `DELETE FROM "${table}" WHERE tenant_id=$1 AND "VCH_SRNO"::bigint = ANY($2::bigint[])`,
              serials,
            );
        }
      },
    ),
  ];
}
