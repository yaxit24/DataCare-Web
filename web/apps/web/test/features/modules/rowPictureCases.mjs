// WP-FX13: what a voucher shows of the row the cursor is on: the picture of the tag with its zoom, its remark and the name
// beside the employee code (TR_WH_SALE.cs:10728-10734, :14077-14169, :14471-14488, :14709-14742; TR_SALE_RTN.cs:15276-15345).
import assert from 'node:assert/strict';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

/** Give a stock tag a picture for the run. */
export async function withTagPicture(ctx, tag, run) {
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","IMAGE_TYPE",
       "MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES","MAIN_USER")
     SELECT tenant_id,'01','01','TAG',"TAG_NO","VCH_SRNO"::bigint,'T','image/png',$3,$4,'e2e'
       FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
    ctx.tenantId,
    tag,
    PNG.length,
    PNG,
  );
  try {
    return await run();
  } finally {
    await ctx.owner.$executeRawUnsafe(
      `DELETE FROM "ENTITY_IMAGE" WHERE tenant_id=$1 AND "ENTITY_TYPE"='TAG' AND "ENTITY_KEY"=$2`,
      ctx.tenantId,
      tag,
    );
  }
}

/** The picture is drawn; a double click enlarges it and the next one closes it again. */
export async function checkPicture(page, testId, tag) {
  const picture = page.getByTestId(testId).getByRole('img', { name: `Tag ${tag}`, exact: true });
  await picture.waitFor();
  const width = () => page.getByTestId(testId).evaluate((el) => el.style.width);
  const widths = [await width()];
  for (let i = 0; i < 2; i++) {
    await picture.dblclick();
    widths.push(await width());
  }
  assert.deepEqual(widths, ['190px', '100%', '190px']);
  return widths;
}

export const wholesaleRowCase = ({ C, open, seedTag }) =>
  C(
    'row.picture-remark-and-employee-name',
    'T04',
    'read-only',
    "WHS-034, WHS-039, WHS-040, WHS-125: the employee's name stands beside the code (TR_WH_SALE.cs:14709-14742); the label over the grid shows the remark of the row's tag (:10728-10734, :13925-13929); its picture shows with a zoom (:14077-14169, :14471-14488); the grid has no Tax% (zero width, :8160-8162)",
    async (ctx) => {
      const { tag } = await seedTag(ctx);
      await ctx.owner.$executeRawUnsafe(
        `UPDATE "BAR_DETL" SET "ITM_REMARK"='E2E OLD POLISH' WHERE tenant_id=$1 AND "TAG_NO"=$2`,
        ctx.tenantId,
        tag,
      );
      const [employee] = await ctx.rows(
        `SELECT btrim("EMP_CODE") code,btrim("EMP_NAME") name FROM "EMP_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("EMP_NAME")<>'' ORDER BY 1 LIMIT 1`,
      );
      return withTagPicture(ctx, tag, async () => {
        const { page } = await open(ctx);
        const box = page.getByLabel('Employee', { exact: true });
        await box.fill(employee.code);
        await box.press('Escape');
        await page.getByTestId('employee-name').filter({ hasText: employee.name }).waitFor();
        const cell = page.getByLabel('TagNo Issue line 1', { exact: true });
        await cell.fill(tag);
        await cell.locator('xpath=..').getByText(tag, { exact: true }).first().waitFor();
        await cell.press('Enter');
        await page.getByLabel('GrWt Issue line 1', { exact: true }).focus();
        const label = page.getByTestId('wholesale-sale-row-item');
        await label.filter({ hasText: 'Tag Remark : E2E OLD POLISH' }).waitFor();
        const zoom = await checkPicture(page, 'wholesale-sale-row-picture', tag);
        await page.getByTestId('wholesale-sale-issue-grid-mode').click();
        const heads = await page.locator('table thead th').allTextContents();
        assert.ok(heads.includes('Lbr%'), 'every column is shown');
        assert.ok(!heads.includes('Tax%'), 'no Tax% column');
        return {
          observation: `${employee.name}; ${await label.innerText()}; picture ${zoom.join(' > ')}`,
          expected: { employee: employee.name, label: 'Tag Remark : E2E OLD POLISH' },
        };
      });
    },
  );
