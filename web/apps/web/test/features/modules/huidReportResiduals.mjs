import assert from 'node:assert/strict';
import { USERS } from '../fixtures/catalogue.mjs';
import { huidUser, seedHuid, cleanHuid, waitForDefaultDates } from './huidSeed.mjs';

const C = (suffix, group, source, run) => ({
  id: `huid-report.${suffix}`,
  group,
  kind: 'read-only',
  applicable: true,
  source,
  requiredEvidence: ['browser', 'expected'],
  run: async (ctx) => {
    await seedHuid(ctx);
    try {
      return await run(ctx);
    } finally {
      await cleanHuid(ctx);
    }
  },
});
const open = async (page) => {
  await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/reports/huid/defaults'),
    page.goto('/reports/huid'),
  ]);
  await page.getByRole('heading', { name: 'HuId Report', exact: true }).waitFor();
  await waitForDefaultDates(page);
};
const view = async (page) => {
  await page.getByLabel('From', { exact: true }).fill('05/04/2026');
  await page.getByLabel('To', { exact: true }).fill('30/06/2026');
  const [res] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/reports/huid'),
    page.getByRole('button', { name: 'In Tag', exact: true }).click(),
  ]);
  assert.equal(res.status(), 200);
  await page.getByTestId('huid-totals').waitFor();
  return res.json();
};
export const huidResidualCases = [
  C(
    'entry.cancel-keeps-combos-and-full-lists',
    'T17',
    'WP-A1 (U140): CLEAR_DATA (NextDm RP_HUID.cs:1626-1647) blanks only the form TextBoxes (Tag No, Ac Code; :1306-1327) and sets the dates to today; the Item Type, Product, Group and HuId combos and the search box keep their values. The Product and Group combos list every PRODUCT_MAST / GROUP_MAST row (:1574, :1597), no row limit.',
    async (ctx) => {
      const { page } = await ctx.session();
      const lists = [];
      page.on('request', (r) => {
        const u = new URL(r.url());
        if (u.pathname === '/api/lookup/products' || u.pathname === '/api/lookup/groups')
          lists.push(u.pathname + u.search);
      });
      await open(page);
      await page.waitForFunction(() => document.querySelector('#huid-item-type')?.value !== '');
      await page.getByLabel('Item Type', { exact: true }).selectOption('S');
      const product = page.getByLabel('Product', { exact: true });
      await product.fill('ZZ PRODUCT');
      await page.getByLabel('Tag No', { exact: true }).fill('TG-001');
      await page.getByLabel('Search', { exact: true }).fill('HU00');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(
        await page.getByLabel('Tag No', { exact: true }).inputValue(),
        '',
        'Tag No cleared',
      );
      assert.equal(
        await page.getByLabel('Item Type', { exact: true }).inputValue(),
        'S',
        'Item Type kept',
      );
      assert.equal(await product.inputValue(), 'ZZ PRODUCT', 'Product kept');
      assert.equal(
        await page.getByLabel('Search', { exact: true }).inputValue(),
        'HU00',
        'Search kept',
      );
      assert.ok(
        lists.some((l) => l.startsWith('/api/lookup/products') && l.includes('help=Y')) &&
          lists.some((l) => l.startsWith('/api/lookup/groups') && l.includes('help=Y')),
        `the combos read every row: ${lists.join(', ')}`,
      );
      assert.ok(!lists.some((l) => l.includes('limit=50')), 'no 50-row cap');
      return {
        observation:
          'Cancel cleared Tag No and kept Item Type, Product and Search; lists read with help=Y',
        expected: 'desktop CLEAR_DATA; full combo lists',
      };
    },
  ),
  C(
    'entry.default-item-type-silver-when-not-gold',
    'T01',
    'MS_OPNCOMP.cs:481-484; RP_HUID.cs:1562-1570: blank/G selects Gold, other metal selects Silver',
    async (ctx) => {
      const [old] = await ctx.rows(
        `SELECT "METAL_TYPE" metal FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      try {
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_MAST" SET "METAL_TYPE"='S' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          ctx.tenantId,
        );
        const { page } = await ctx.session();
        await open(page);
        await page.waitForFunction(() => document.querySelector('#huid-item-type')?.value === 'S');
        assert.equal(await page.getByLabel('Item Type', { exact: true }).inputValue(), 'S');
        const data = await view(page);
        assert.ok(data.rows.length > 0);
        assert.ok(data.rows.every((r) => r.itCode === 'SVC'));
        return {
          observation: 'Silver selected from company metal; only silver rows listed',
          expected: 'Silver',
        };
      } finally {
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_MAST" SET "METAL_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          ctx.tenantId,
          old.metal,
        );
      }
    },
  ),
  C(
    'total.weights-rounding-to-precision',
    'T03',
    'RP_HUID.cs:2070-2096 footer sums; BAR_DETL weights DECIMAL(14,3)',
    async (ctx) => {
      await ctx.owner.$executeRawUnsafe(
        `UPDATE "BAR_DETL" SET "ITM_GWT"=1.2345,"ITM_NWT"=1.1114,"HM_ID_WT"=0.1255
      WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='09' AND "TAG_NO"='TG-001'`,
        ctx.tenantId,
      );
      const { page } = await ctx.session();
      await open(page);
      await page.getByLabel('Tag No', { exact: true }).fill('TG-001');
      const data = await view(page);
      assert.deepEqual(
        [data.totals.grwt, data.totals.netWt, data.totals.huWt],
        ['1.235', '1.111', '0.126'],
      );
      const footer = page.getByTestId('huid-totals');
      assert.equal((await footer.locator('[data-col="grwt"]').innerText()).trim(), '1.235');
      return {
        observation: 'Stored three-decimal weights and footer agree: 1.235 / 1.111 / 0.126',
        expected: ['1.235', '1.111', '0.126'],
      };
    },
  ),
  C(
    'rights.list-right',
    'T11',
    'RP_HUID.cs:1406-1417 reads edit/delete/print only; web report View is enforced by RBAC',
    async (ctx) => {
      const user = USERS.clerk.user;
      const old = await ctx.rows(
        `SELECT "FRM_VIEW" v,"FRM_EDIT" e,"FRM_DELETE" d,"FRM_PRINT" p,"MAIN_MENU" m
      FROM "USER_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='09' AND "USER_NAME"=$2 AND "SUB_MENU"='HuId Report'`,
        user,
      );
      const remove = () =>
        ctx.owner.$executeRawUnsafe(
          `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='09' AND "USER_NAME"=$2 AND "SUB_MENU"='HuId Report'`,
          ctx.tenantId,
          user,
        );
      const grant = (v, e = 'N', d = 'N', p = 'N', m = 'Reports') =>
        ctx.owner.$executeRawUnsafe(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT") VALUES ($1,'01','09',$2,$3,'HuId Report',$4,$5,$6,$7)`,
          ctx.tenantId,
          user,
          m,
          v,
          e,
          d,
          p,
        );
      try {
        await remove();
        await grant('Y');
        const { page } = await ctx.session(huidUser(user));
        // WP-P9: the right shows the menu too (its key was spelled apart from the server's, so only administrators saw it).
        await page.goto('/dashboard');
        const menu = page.locator('nav a[href="/reports/huid"]');
        await menu.waitFor();
        assert.equal((await menu.innerText()).trim(), 'HuId Report');
        await open(page);
        assert.equal((await view(page)).rows.length, 10);
        await remove();
        await grant('N');
        const res = await page.request.get(
          '/api/reports/huid?view=in&from=2026-04-05&to=2026-06-30',
        );
        assert.equal(res.status(), 403);
        // This user has no other right at the location, so the session answer, not another menu, says the page is drawn.
        await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/me' && r.ok()),
          page.goto('/dashboard'),
        ]);
        await page.locator('main.content').waitFor();
        await page.waitForLoadState('networkidle');
        assert.equal(await menu.count(), 0);
        return {
          observation: 'View Y shows the menu and lists 10 rows; View N hides it and refuses read',
          expected: 'menu and 200, then no menu and 403',
        };
      } finally {
        await remove();
        for (const r of old) await grant(r.v, r.e, r.d, r.p, r.m);
      }
    },
  ),
  C(
    'labels.title-desktop-text',
    'T16',
    'MDI_FORM.cs:7264,9032; RP_HUID.cs:1408-1409 runtime menu caption',
    async (ctx) => {
      const { page } = await ctx.session();
      await open(page);
      assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), 'HuId Report');
      return { observation: 'HuId Report', expected: 'HuId Report' };
    },
  ),
  C('labels.hallmark-options', 'T16', 'RP_HUID.cs:1570-1573', async (ctx) => {
    const { page } = await ctx.session();
    await open(page);
    const options = await page
      .getByLabel('HuId Type', { exact: true })
      .locator('option')
      .allTextContents();
    assert.deepEqual(options, ['All', 'With HuId', 'Whout HuId']);
    return { observation: options.join(', '), expected: ['All', 'With HuId', 'Whout HuId'] };
  }),
  C(
    'output.headers-desktop-aliases',
    'T16',
    'RP_HUID.cs:1761 SELECT aliases split into words as the desktop grid prints them (U271, C7-huid-stocktag-year-desk.png), :2038-2046 hidden columns',
    async (ctx) => {
      const { page } = await ctx.session();
      await open(page);
      await view(page);
      const headers = await page.locator('[role="grid"] thead th').allTextContents();
      const expected = [
        'Vch Typ',
        'Vch No',
        'Vch Date',
        'Tag No',
        'It Code',
        'Counter',
        'Qty',
        'Pcs',
        'Grwt',
        'Net Wt',
        'Hu Id',
        'Hu Wt',
        'Hu Id2',
        'Hu Wt2',
        'Hu Id3',
        'Hu Wt3',
        'Hu Id4',
        'Hu Wt4',
        'Kr Name',
        'It Remark',
        'Tag Id',
      ];
      assert.deepEqual(
        headers.map((v) => v.trim()),
        expected,
      );
      return { observation: headers.join(', '), expected };
    },
  ),
  C(
    'output.pcs-qty-whole-numbers',
    'T16',
    'RP_HUID.cs:2068-2078 Summary.Add(Qty/Pcs, "{0}"): Pcs 1 and the footer a whole number, not 1.000',
    async (ctx) => {
      const { page } = await ctx.session();
      await open(page);
      const data = await view(page);
      assert.ok(data.rows.length > 0);
      const cells = await page.evaluate(() => {
        const text = (el) => el.textContent.trim();
        return {
          pcs: [
            ...document.querySelectorAll(
              '[role="grid"] [role="row"]:not([data-testid="huid-totals"]) [data-col="pcs"]',
            ),
          ].map(text),
          qty: [
            ...document.querySelectorAll(
              '[role="grid"] [role="row"]:not([data-testid="huid-totals"]) [data-col="qty"]',
            ),
          ].map(text),
          total: text(document.querySelector('[data-testid="huid-totals"] [data-col="pcs"]')),
          totalQty: text(document.querySelector('[data-testid="huid-totals"] [data-col="qty"]')),
          grwt: text(
            document.querySelector(
              '[role="grid"] [role="row"]:not([data-testid="huid-totals"]) [data-col="grwt"]',
            ),
          ),
        };
      });
      const whole = /^-?\d+$/;
      assert.ok(
        cells.pcs.every((v) => whole.test(v)),
        `Pcs cells ${cells.pcs.join(',')}`,
      );
      assert.ok(cells.qty.every((v) => whole.test(v)));
      assert.match(cells.total, whole, `Pcs total ${cells.total}`);
      assert.match(cells.totalQty, whole);
      assert.match(cells.grwt, /^-?\d+\.\d{3}$/, 'weights keep their three decimals');
      return {
        observation: `Pcs ${cells.pcs.join(',')} total ${cells.total}`,
        expected: 'whole numbers',
      };
    },
  ),
  C(
    'invalid.blank-or-bad-date',
    'T06',
    'DC_Main.cs:1641-1672 SetDate; RP_HUID date handlers',
    async (ctx) => {
      const { page } = await ctx.session();
      await open(page);
      const from = page.getByLabel('From', { exact: true });
      await from.fill('32/04/2026');
      await from.press('Enter');
      const dialog = page.getByRole('alertdialog');
      await dialog.waitFor();
      assert.match(await dialog.innerText(), /Date Not Valid/);
      await dialog.getByRole('button', { name: 'OK', exact: true }).click();
      assert.equal(await from.evaluate((el) => document.activeElement === el), true);
      return {
        observation: 'Invalid day refused; focus returns to From',
        expected: 'Date Not Valid...',
      };
    },
  ),
  C(
    'drill.disabled-when-stock-merge-y',
    'T05',
    'RP_HUID.cs:2254-2257 returns before looking up a book',
    async (ctx) => {
      const [old] = await ctx.rows(
        `SELECT "CO_STK_MERGE" merge FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      assert.ok(old, 'fixture company has CO_SET');
      try {
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET" SET "CO_STK_MERGE"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          ctx.tenantId,
        );
        const { page } = await ctx.session();
        await open(page);
        await view(page);
        const row = page.locator('[role="grid"] tbody tr').first();
        // The screen's own request (it carries the session context headers a bare request lacks).
        const [res] = await Promise.all([
          page.waitForResponse((r) => new URL(r.url()).pathname === '/api/reports/huid/zoom'),
          row.dblclick(),
        ]);
        assert.equal(res.status(), 404, await res.text());
        await page.waitForTimeout(500);
        assert.equal(new URL(page.url()).pathname, '/reports/huid');
        return {
          observation: 'Merged-stock zoom refused; report remains open',
          expected: 'no voucher navigation',
        };
      } finally {
        await ctx.owner.$executeRawUnsafe(
          `UPDATE "CO_SET" SET "CO_STK_MERGE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          ctx.tenantId,
          old.merge,
        );
      }
    },
  ),
  C(
    'keys.tab-order-huid-type-ac-code-last',
    'T17',
    'U159: RP_HUID.cs:1048-1300 TabIndex From 0, To 1, tSerchAll 2, cboItemTyp 3, cboProduct 4, cboGroup 5, tTagNo 6, BtnStock 7, BtnIn 8, BtnOut 9, then cboHuId 134 and tAcCode 1180',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      await open(page);
      const order = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            'form[aria-label="HuId Report"] input, form[aria-label="HuId Report"] select, form[aria-label="HuId Report"] button',
          ),
        ]
          .filter((el) => !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null)
          .map(
            (el) =>
              el.getAttribute('aria-label') ||
              (el.tagName === 'BUTTON' ? el.textContent.trim() : el.id),
          ),
      );
      const at = (name) => order.indexOf(name);
      const wanted = [
        'From',
        'To',
        'Search',
        'huid-item-type',
        'Product',
        'Group',
        'Tag No',
        'Stock Tag',
        'In Tag',
        'Out Tag',
        'huid-hallmark',
        'Ac Code',
      ];
      const positions = wanted.map(at);
      assert.ok(
        positions.every((p) => p >= 0),
        `every control is reachable: ${JSON.stringify(order)}`,
      );
      assert.deepEqual(
        [...positions].sort((a, b) => a - b),
        positions,
        `tab order ${JSON.stringify(order)}`,
      );
      return {
        observation: `tab order ${wanted.join(' → ')}`,
        expected: { order: wanted },
      };
    },
  ),
  C(
    'keys.tab-order-ties-blocked',
    'T17',
    'RP_HUID.cs:984-1048 the numbers 0 and 2 of Print and Excel are inside the bottom panel (TabIndex 13), so they tie with nothing; :1088 and :1120 the grid and Stock Tag share 7, and Windows takes the control added first (:1321 the grid, :1324 Stock Tag); :1736-1738 the arrow keys go to the grid',
    async (ctx) => {
      const { page } = await ctx.session();
      await open(page);
      await view(page);
      await page.getByLabel('Ac Code', { exact: true }).focus();
      const walked = [];
      for (let i = 0; i < 12 && walked.at(-1) !== 'Exit'; i++) {
        await page.keyboard.press('Tab');
        walked.push(
          await page.evaluate(() => {
            const el = document.activeElement;
            return el.closest('[role="grid"]')
              ? 'grid'
              : el.getAttribute('aria-label') || el.textContent.trim();
          }),
        );
      }
      assert.deepEqual(
        walked.filter((name, i) => name !== walked[i - 1]),
        ['grid', 'Print', 'Excel', 'Cancel', 'Exit'],
        'the grid once, then the bottom panel in its own order',
      );
      await page.getByLabel('Tag No', { exact: true }).focus();
      await page.keyboard.press('ArrowDown');
      assert.equal(
        await page.evaluate(() => Boolean(document.activeElement.closest('[role="grid"]'))),
        true,
        'the arrow key goes from a box to the grid',
      );
      return {
        observation: `After Ac Code: ${walked.join(' → ')}; Down from Tag No goes to the grid`,
        expected: { bottomPanel: ['Print', 'Excel', 'Cancel', 'Exit'] },
      };
    },
  ),
];
