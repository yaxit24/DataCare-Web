import { gstReportRowCases } from './smallScreenRows.mjs';
import { gstPaperCases } from './gstPaperCases.mjs';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';
import { changedTables, tenantFingerprint, withReadFault } from '../faults.mjs';
import { salesScreen } from './salesInvoice.mjs';
import { salesReturnSetup } from './salesReturn.mjs';
import { printRowsOf } from '../printRows.mjs';
import { assertHeadRowKept, headRowOnPaper, postTaxedSale } from './printColour.mjs';

/**
 * Frozen browser matrix: Report → Gst Report (desktop RP_GST, non-UAE only).
 *
 * RP_GST is the business authority even where its B2CL rule diverges from the current
 * statutory definition. In particular, RP_GST.cs:2662-2676 classifies an unregistered
 * sale with TOT_AMT >= 250000 as B2CL without an inter-state predicate. This matrix
 * freezes that desktop result and records the statutory divergence; it does not silently
 * add an inter-state condition.
 *
 * The current web is a six-row launcher. Executable cases intentionally assert the
 * desktop screen/result contract and therefore expose current failures. They never seed
 * a report result or intercept a business response. Masters and sentinels remain the only
 * direct fixture data; T18 creates its source sale through the exported Sales screen helper.
 */

const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});

const C = (id, group, kind, source, run, extra = {}) => ({
  id: `gst-report.${id}`,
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

const SECTION_OPTIONS = [
  '',
  'B2B - Bill to Bill',
  'B2CL - B2C Large',
  'B2CS - B2C Small',
  'CDNR - Credit/Debit Note',
  'CDNUR - Credit/Debit Note Unregistered',
  'EXP - Export',
  'AT - Tax liability on Advances',
  'ATADJ - Advance Adjustments',
  'EXEMP - Intra-State Supp to Unreg persons',
  'HSN - Summary For HSN',
  'DOCS - Summary Of Issue Rec Bill',
];

const SECTION_COLUMNS = Object.freeze({
  B2B: [
    'GSTIN/UIN',
    'Receiver Name',
    'Invoice No',
    'Invoice Date',
    'Invoice Value',
    'Plase Of Supply',
    'R Charg',
    'App% Rate',
    'Invoice Type',
    'E-Com GSTIN',
    'Rate',
    'Taxable Value',
    'Cess Amt',
  ],
  B2CL: [
    'Invoice No',
    'Invoice Date',
    'Invoice Value',
    'Plase Of Supply',
    'App% Rate',
    'Rate',
    'Taxable Value',
    'Cess Amt',
    'E-Com GSTIN',
  ],
  B2CS: [
    'Type',
    'Plase Of Supply',
    'App% Rate',
    'Rate',
    'Taxable Value',
    'Cess Amt',
    'E-Com GSTIN',
  ],
  CDNR: [
    'GSTIN/UIN',
    'Receiver Name',
    'Invoice/Advanc RecNo',
    'Invoice/Advanc RecDate',
    'Refund VchNo',
    'Refund VchDate',
    'Dc Type',
    'Plase Of Supply',
    'Note Refund Val',
    'App% Rate',
    'Rate',
    'Taxable Value',
    'Cess Amt',
    'Pre Gst',
  ],
  CDNUR: [
    'UR Type',
    'Refund VchNo',
    'Refund VchDate',
    'Dc Type',
    'Invoice/Advanc RecNo',
    'Invoice/Advanc RecDate',
    'Plase Of Supply',
    'Note Refund Val',
    'App% Rate',
    'Rate',
    'Taxable Value',
    'Cess Amt',
    'Pre Gst',
  ],
  AT: ['Plase Of Supply', 'App% Rate', 'Rate', 'Gross Advance Rec', 'Cess Amt'],
  ATADJ: ['Plase Of Supply', 'App% Rate', 'Rate', 'Gross Advance Adj', 'Cess Amt'],
  HSN: [
    'HSN',
    'Descripition',
    'UQC',
    'Total Qty',
    'Total Value',
    'Taxable Value',
    'IGST Amount',
    'CGST Amount',
    'SGST Amount',
    'Total Cess',
  ],
});

const DESKTOP_FILTERS = ['From Date', 'To Date', 'Book', 'Party Code', 'Section Type'];
const DESKTOP_ACTIONS = ['Csv Fil', 'Gstr 1', 'Gstr 2', 'Gstr 3', 'Gsrt1 Csv'];

async function openFromNavigation(ctx, credentials) {
  const { page } = await ctx.session(credentials);
  await page.goto('/dashboard');
  const link = page.getByRole('link', { name: /^GST Report$/i });
  await link.waitFor();
  await link.click();
  await page.waitForURL('**/reports/gst-report');
  await page.getByRole('heading', { name: 'Gst Report', exact: true }).waitFor();
  return page;
}

async function assertRpGstShell(page) {
  for (const label of DESKTOP_FILTERS) await page.getByLabel(label, { exact: true }).waitFor();
  const section = page.getByRole('combobox', { name: 'Section Type', exact: true });
  assert.deepEqual(await section.locator('option').allTextContents(), SECTION_OPTIONS);
  for (const action of DESKTOP_ACTIONS)
    await page.getByRole('button', { name: action, exact: true }).waitFor();
  return section;
}

/** Open GST Report from the navigation on an existing session's page. */
async function openOn(page) {
  await page.goto('/dashboard');
  await page.getByRole('link', { name: /^GST Report$/i }).click();
  await page.waitForURL('**/reports/gst-report');
  await assertRpGstShell(page);
}

/** An injected database fault answers 500; the browser logs exactly those failed loads, which are expected. */
function expectServerErrors(session, count) {
  assert.deepEqual(
    session.consoleErrors,
    Array.from(
      { length: count },
      () =>
        'Failed to load resource: the server responded with a status of 500 (Internal Server Error)',
    ),
  );
  session.consoleErrors.length = 0;
}

async function currentObservation(ctx) {
  const { page } = await ctx.session();
  await page.goto('/reports/gst-report');
  return {
    url: new URL(page.url()).pathname,
    headings: await page.getByRole('heading').allTextContents(),
    buttons: await page.getByRole('button').allTextContents(),
    tableHeaders: await page.locator('table thead th').allTextContents(),
  };
}

function desiredCase(id, group, kind, source, expected, exercise) {
  return C(
    id,
    group,
    kind,
    source,
    async (ctx) => {
      const page = await openFromNavigation(ctx);
      const section = await assertRpGstShell(page);
      if (exercise) await exercise({ ctx, page, section });
      await ctx.shot(page, id.replaceAll('.', '-'));
      return {
        observation: `RP_GST contract exercised for ${id}`,
        expected,
        ...(kind === 'refusal' ? { database: { unchanged: true } } : {}),
        ...(kind === 'mutation'
          ? { database: { sourceVouchersObserved: true }, downstream: { reportReconciled: true } }
          : {}),
        ...(kind === 'output' ? { output: Buffer.from(JSON.stringify(expected)) } : {}),
      };
    },
    { expected, observe: currentObservation },
  );
}

async function chooseAndRun(page, sectionName, action = 'Grid Gstr 1') {
  await page
    .getByRole('combobox', { name: 'Section Type', exact: true })
    .selectOption({ label: sectionName });
  await page.getByRole('button', { name: action, exact: true }).click();
}

// --- WP-19 helpers: the cases below compute every expectation from the desktop source and the seeded vouchers ----

/** Run one section through the real button and wait for the report request it makes. */
async function runSection(page, sectionName, action = 'Grid Gstr 1') {
  if (sectionName)
    await page
      .getByRole('combobox', { name: 'Section Type', exact: true })
      .selectOption({ label: sectionName });
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === '/api/reports/gst-report' && r.request().method() === 'GET',
    ),
    page.getByRole('button', { name: action, exact: true }).click(),
  ]);
  assert.equal(response.status(), 200, await response.text());
  await page.locator('table.grid').waitFor();
  return response;
}

/** The caption row (the last header row) and the body cells of the on-screen grid. */
async function screenGrid(page) {
  const captions = await page.locator('table.grid thead tr').last().locator('th').allTextContents();
  const groups =
    (await page.locator('table.grid thead tr').count()) > 1
      ? await page.locator('table.grid thead tr').first().locator('th').allTextContents()
      : null;
  const cells = await page
    .locator('table.grid tbody tr')
    .evaluateAll((trs) =>
      trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)),
    );
  // An empty result shows one placeholder cell "No Record Found...." spanning the grid; it is not a data row.
  const placeholder =
    cells.length === 1 && cells[0].length === 1 && cells[0][0] === 'No Record Found....';
  return { captions, groups, rows: placeholder ? [] : cells };
}

/** Row counts of every business table a report could touch; a report run must leave them equal. */
async function businessFootprint(ctx) {
  const [row] = await ctx.rows(
    `SELECT (SELECT COUNT(*) FROM "TAX_DATA" WHERE tenant_id=$1)::int tax,
            (SELECT COUNT(*) FROM "SL_DATA" WHERE tenant_id=$1)::int sales,
            (SELECT COUNT(*) FROM "AC_DATA" WHERE tenant_id=$1)::int ledger,
            (SELECT COUNT(*) FROM "LBR_ISU_DETL" WHERE tenant_id=$1)::int labour`,
  );
  return row;
}

/** A party master the case owns (masters may be seeded; the voucher under test is made on its screen). */
async function seedParty(ctx, { code, name, gstin = '', gstType = 'L', state = null }) {
  await ctx.rows(
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE","AC_PANNO","AC_GSTNO","AC_STATE")
     SELECT $1::text,'01','01',$2::text,$3::text,'10',$4::text,'WPNOI1234F',$5::text,$6::text
      WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "AC_CODE"=$2::text)
     RETURNING 1`,
    code,
    name,
    gstType,
    gstin,
    state,
  );
}

/**
 * One LINE_A sale through the real Sales screen; returns its SL_DATA header. SL_DATA has no OTH_TAX_AMT (a column of
 * the UAE sale TR_PR_SL_UAE only; the web stores no other-charge tax), so `oth_tax` is 0.
 */
async function saleThroughScreen(ctx, page, party, { interState = false, tcsPct, tax } = {}) {
  await page.goto('/txn/sales');
  await salesScreen.openSales(page);
  await salesScreen.pickParty(page, party);
  if (interState)
    // The party's own type splits the tax (TR_SALE.cs:15109-15122): shown, not chosen.
    assert.equal(await salesScreen.field(page, 'Inter-state').inputValue(), 'Yes (IGST)');
  await salesScreen.fillLine(page, 0, salesScreen.LINE_A);
  if (tcsPct) await salesScreen.field(page, 'TCS %').fill(tcsPct);
  if (tax)
    await page.getByRole('combobox', { name: 'Tax', exact: true }).selectOption({ label: tax });
  const saved = await salesScreen.save(page);
  assert.equal(saved.status(), 201, await saved.text());
  const [header] = await ctx.rows(
    `SELECT "CO_BOOK","VCH_NO","NET_AMT"::text net,"DISC_AMT"::text disc,"TOT_AMT"::text tot,
            COALESCE("TDS_AMT",0)::text tds,COALESCE("TCS_AMT",0)::text tcs,COALESCE("OTH_AMT",0)::text oth,
            0::text oth_tax,COALESCE("HM_AMT",0)::text hm,COALESCE("HM_TAX_AMT",0)::text hm_tax
       FROM "SL_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2 ORDER BY row_id DESC LIMIT 1`,
    party,
  );
  assert(header, `the ${party} sale must be saved`);
  return header;
}

/** Exact decimal text → cents with `Strings.Format(x, "0.00")` rounding (half away from zero). */
function cents(text) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(text ?? '0').trim() || '0');
  assert(match, `decimal ${text}`);
  const fraction = (match[3] ?? '').padEnd(3, '0');
  let value = BigInt(match[2]) * 100n + BigInt(fraction.slice(0, 2));
  if (Number(fraction[2]) >= 5) value += 1n;
  return match[1] === '-' ? -value : value;
}
const fmt2 = (c) => {
  const negative = c < 0n;
  const abs = negative ? -c : c;
  return `${negative && abs !== 0n ? '-' : ''}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`;
};
/** `Strings.Format(x, "0")`: the whole number, half away from zero. */
const fmt0 = (text) => {
  const c = cents(text);
  const abs = c < 0n ? -c : c;
  const whole = abs / 100n + (abs % 100n >= 50n ? 1n : 0n);
  return `${c < 0n && whole !== 0n ? '-' : ''}${whole}`;
};

/** Minimal XLSX reader (zip central directory + inflate): sheet name → rows of cell strings, in workbook order. */
export function readXlsx(buffer) {
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert(eocd >= 0, 'xlsx end of central directory');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const files = {};
  for (let n = 0; n < count; n++) {
    const method = buffer.readUInt16LE(offset + 10);
    const size = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extra = buffer.readUInt16LE(offset + 30);
    const comment = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(start, start + size);
    files[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    offset += 46 + nameLength + extra + comment;
  }
  const decode = (s) =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  const shared = [...(files['xl/sharedStrings.xml'] ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
    (m) => decode([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')),
  );
  const rels = Object.fromEntries(
    [...(files['xl/_rels/workbook.xml.rels'] ?? '').matchAll(/<Relationship [^>]*>/g)].map((m) => [
      /Id="([^"]+)"/.exec(m[0])[1],
      /Target="([^"]+)"/.exec(m[0])[1].replace(/^\/?(xl\/)?/, 'xl/'),
    ]),
  );
  const sheets = [];
  for (const m of (files['xl/workbook.xml'] ?? '').matchAll(/<sheet [^>]*\/>/g)) {
    const name = decode(/name="([^"]*)"/.exec(m[0])[1]);
    const xml = files[rels[/r:id="([^"]+)"/.exec(m[0])[1]]] ?? '';
    // A row with no cell is written self-closed (`<row r="7"/>`, the Cash Bank spacer row): it reads as an empty row.
    const rows = [...xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map((row) => {
      const cells = [];
      for (const c of (row[1] ?? '').matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const column = /r="([A-Z]+)\d+"/.exec(c[1])[1];
        const index = [...column].reduce((sum, ch) => sum * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1];
        const inline = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] ?? '')?.[1];
        cells[index] = / t="s"/.test(c[1]) ? shared[Number(v)] : decode(inline ?? v ?? '');
      }
      return Array.from(cells, (cell) => cell ?? '');
    });
    sheets.push({ name, rows });
  }
  return sheets;
}

/** The labels of every RP_GST GSTR-3B row, in order (RP_GST.cs:3511-3817). */
const GSTR3B_COLUMNS = [
  'Table No',
  'Code',
  'Nature of Supplies',
  'Place of Supplies',
  'Total Taxable',
  'Igst Tax',
  'Cgst Tax',
  'Sgst/UT Tax',
  'Cess',
];

/** Exact decimal text → integer micro-units, so sums of 2- and 3-decimal TAX_DATA amounts stay exact. */
function micro(text) {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(text ?? '0').trim() || '0');
  assert(match, `decimal ${text}`);
  const value = BigInt(match[2]) * 1_000_000n + BigInt((match[3] ?? '').padEnd(6, '0').slice(0, 6));
  return match[1] === '-' ? -value : value;
}
/** `Strings.Format(x, "0.00")` of micro-units: half away from zero. */
function microText(value) {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const hundredths = abs / 10_000n + (abs % 10_000n >= 5_000n ? 1n : 0n);
  return `${negative && hundredths !== 0n ? '-' : ''}${hundredths / 100n}.${String(hundredths % 100n).padStart(2, '0')}`;
}

/**
 * The GSTR-3B grid computed independently from TAX_DATA and the masters with the RP_GST formula
 * (RP_GST.cs:3540-3817) and the WP-19 decisions: From..To (Q1), All Other ITC purchases only (Q2), State/Ut Tax =
 * SGST total (Q3); 3.1(a) and 3.2(1) count every '+' row, purchase returns included, as the desktop does (Q10).
 */
async function expectedGstr3b(ctx, { fromDate, toDate }) {
  const [year] = await ctx.rows(
    `SELECT "CO_YEAR" FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'
        AND left("OP_DATE",10)::date<=$2::date AND "CL_DATE"::date>=$2::date ORDER BY "CO_YEAR" DESC LIMIT 1`,
    fromDate,
  );
  assert(year, `a financial year holds ${fromDate}`);
  const rows = await ctx.rows(
    `SELECT a."TRAN_TYPE" tran,a."TAX_SIGN" sign,COALESCE(a."R_CHARG",'') charge,a."TAX_TYPE" type,
            COALESCE(a."NET_AMT",0)::text net,COALESCE(a."TAX_AMT",0)::text tax,a."AC_CODE" ac,a."LC_CODE" lc
       FROM "TAX_DATA" a
      WHERE a.tenant_id=$1 AND a."CO_CODE"='01' AND a."LC_CODE"='01' AND a."CO_YEAR"=$2
        AND a."VCH_DATE">=$3::date AND a."VCH_DATE"<=$4::date`,
    year.CO_YEAR,
    fromDate,
    toDate,
  );
  const parties = await ctx.rows(
    `SELECT "AC_CODE" ac,"LC_CODE" lc,COALESCE("AC_GSTNO",'') gstin,COALESCE("AC_STATE",'') state
       FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY row_id`,
  );
  const party = (row) =>
    parties.find((p) => p.ac === row.ac && p.lc === row.lc) ??
    parties.find((p) => p.ac === row.ac && (p.lc == null || p.lc === '00'));
  const [company] = await ctx.rows(
    `SELECT COALESCE("CO_STATE",'') state FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' LIMIT 1`,
  );
  const states = await ctx.rows(
    `SELECT "STATE_CODE" code,"STATE_NAME" name FROM "STATE_MAST" WHERE tenant_id=$1 ORDER BY row_id`,
  );
  const charge = (row) => row.charge || 'N';
  // Every '+' row, purchase returns included (RP_GST.cs:3541, architect decision Q10).
  const outward = (row) => row.sign === '+';
  const reverse = (row) => row.tran === 'P' && charge(row) === 'Y';
  const itc = (row) => row.tran === 'P' && row.sign === '-' && charge(row) === 'N';
  // SUM(IIF(TAX_TYPE IN ('IGST','SGST'),NET_AMT,0)), SUM(IIF(TAX_TYPE='IGST',TAX_AMT,0)) ...; NULL over no rows.
  const aggregate = (predicate) => {
    const hit = rows.filter(predicate);
    if (!hit.length) return ['', '', '', ''];
    const sum = (pick) => microText(hit.reduce((s, row) => s + pick(row), 0n));
    return [
      sum((r) => (['IGST', 'SGST'].includes(r.type) ? micro(r.net) : 0n)),
      sum((r) => (r.type === 'IGST' ? micro(r.tax) : 0n)),
      sum((r) => (r.type === 'CGST' ? micro(r.tax) : 0n)),
      sum((r) => (r.type === 'SGST' ? micro(r.tax) : 0n)),
    ];
  };
  // Conversion.Val of the displayed cells, re-formatted "0.00".
  const val = (...cells) => microText(cells.reduce((s, c) => s + micro(c || '0'), 0n));
  const a = aggregate(outward);
  const d = aggregate(reverse);
  const five = aggregate(itc);
  const total = a.map((cell, i) => val(cell, d[i]));
  const byState = new Map();
  for (const row of rows.filter(outward)) {
    const p = party(row);
    if (!p || p.gstin !== '' || p.state === '' || p.state === company.state) continue;
    const entry = byState.get(p.state) ?? { taxable: 0n, igst: 0n };
    if (['IGST', 'SGST'].includes(row.type)) entry.taxable += micro(row.net);
    if (row.type === 'IGST') entry.igst += micro(row.tax);
    byState.set(p.state, entry);
  }
  // The print joins STATE_MAST as SQL Server compares names (B226): without case, trailing blanks ignored.
  const sqlName = (value) =>
    String(value ?? '')
      .replace(/ +$/, '')
      .toUpperCase();
  const stateCode = (name) => states.find((s) => sqlName(s.name) === sqlName(name))?.code ?? '';
  const stateRows = [...byState.entries()]
    .map(([name, v]) => [stateCode(name), name, v])
    .sort((x, y) => (x[0] + '\u0000' + x[1]).localeCompare(y[0] + '\u0000' + y[1]));
  const r = (table, ...cells) => [table, ...cells, '', '', '', '', '', '', '', ''].slice(0, 9);
  return [
    r('3.1', '(a)', 'OutWord Taxable Supplies(Other then Zero rated)', '', ...a),
    r('3.1', '(b)', 'OutWord Taxable Supplies (Zero rated) '),
    r('3.1', '(c)', 'Other then OutWord Supplies(Nil rated,Exempted) '),
    r('3.1', '(d)', 'InWord Supplies(Lible to Reverse Charge)', '', ...d),
    r('3.1', '(e)', 'Non-Gst OutWord Supplies'),
    r('3.1', '', '', '', ...total),
    r(
      '3.2',
      '',
      'Inter State Supplies made to Unregistered Persons Comp',
      'osition persons and UIN Holders    ',
    ),
    r('3.2', '', '', 'Place of Supplies (State/Ut)', 'Taxable Val', 'Igst Tax '),
    ...(stateRows.length
      ? stateRows.map(([code, name, v], i) =>
          r(
            '3.2',
            i === 0 ? '(1)' : '',
            i === 0 ? 'Supplies Made ot Unregester Persons' : '',
            `${code} - ${name}`,
            microText(v.taxable),
            microText(v.igst),
          ),
        )
      : [r('3.2', '(1)', 'Supplies Made ot Unregester Persons')]),
    r('3.2', '(2)', 'Supplies Made ot Composition Taxable Persons'),
    r('3.2', '(3)', 'Supplies Made ot UIN Holders'),
    r('4', '4', 'Eligible ITC'),
    r('4', '(A)', 'ITC Available(Whether in full of part)'),
    r('4(A)', '(1)', 'Imprt of goods'),
    r('4(A)', '(2)', 'Imprt of Service'),
    r('4(A)', '(3)', 'Inword Supplies Liable to Reverse Charge'),
    r('4(A)', '(4)', 'Inword Supplies From ISD'),
    r('4(A)', '(5)', 'All Other ITC)', '', ...five),
    r('4', '(B)', 'ITC Reversed'),
    r('4(B)', '(1)', 'As per rules 42 & 43 of CGST Rules'),
    r('4(B)', '(2)', 'Others'),
    r('4', '(C)', 'Net ITC Avaible (A)-(B)'),
    r('4', '(D)', 'Ineligible ITC'),
    r('4(D)', '(1)', 'As per Section 17(5)'),
    r('4(D)', '(2)', 'Other'),
    r('5', '5', 'Values of exempt,nil rated and non GST Inword supplies'),
    r('5', '', 'Supplier Under Composition and nil rated supplies'),
    r('5', '', 'Non GST Supplies'),
    r('6.1', '6.1', 'Payment of Tax'),
    r(
      '6.1',
      'Discription',
      'Taxpayable',
      'Paid Igst',
      'Paid Cgst',
      'Paid Sgst',
      'Paid Cess',
      'TDS Paid',
      'Tax Paid In Cash',
    ),
    r('6.1', 'Integrated Tax', total[1], val(five[1]), val(five[2]), val(five[3])),
    r('6.1', 'Centrel Tax', total[2]),
    r('6.1', 'State/Ut Tax', total[3]),
    r('6.1', 'Cess'),
    r('6.2', '6.2', 'TDS/TCS Credit'),
    r('6.2', 'TDS'),
    r('6.2', 'TCS'),
  ];
}

/**
 * EXP, EXEMP and DOCS: the desktop builds only the caption grid (DGV_CLEAR + the section's captions) and returns
 * before any query, so the screen shows the title and captions, no rows, no totals and no message.
 */
function headerOnlyCase(id, index, source, expected) {
  return C(id, 'T02', 'read-only', source, async (ctx) => {
    const page = await openFromNavigation(ctx);
    await assertRpGstShell(page);
    const before = await businessFootprint(ctx);
    const response = await runSection(page, SECTION_OPTIONS[index]);
    await page.getByRole('heading', { name: expected.title, exact: true }).waitFor();
    const grid = await screenGrid(page);
    assert.deepEqual(grid.captions, expected.captions);
    assert.deepEqual(grid.groups, expected.groups);
    assert.deepEqual(grid.rows, [], 'no data rows');
    assert.equal(await page.locator('table.grid tfoot').count(), 0, 'no totals row');
    assert.equal(await page.getByRole('status').count(), 0, 'no "No Record Found...." message');
    assert.equal(await page.getByTestId('gst-report-error').count(), 0, 'no refusal');
    assert.deepEqual(await businessFootprint(ctx), before, 'a report run writes nothing');
    await ctx.shot(page, id.replaceAll('.', '-'));
    return {
      observation: `${expected.title}: captions ${JSON.stringify(grid.captions)}, 0 rows, no message`,
      expected,
      database: { footprint: before },
      downstream: { request: new URL(response.url()).search, grid },
    };
  });
}

const WP19_CASES = [
  headerOnlyCase(
    'section.exp-title-only',
    6,
    'RP_GST.cs:2472-2477 sets only the title "Summary For Exp(6)" and one uncaptioned column; :2700-2701 `case 6: return;` before any query',
    { title: 'Summary For Exp(6)', captions: [''], groups: null },
  ),
  headerOnlyCase(
    'section.exemp-headers-only',
    9,
    'RP_GST.cs:2530-2557 captions and group captions; :2716-2717 `case 9: return;` before any query; RP_GST never reads TAX_FREE_AMT/ZERO_RATED_AMT, so no nil/exempt/non-GST figure exists',
    {
      title: 'Summary For Nill Rated,Exmp and Non Gst outword(8)',
      captions: ['Descripition', 'Nil Rated Supply', 'Exmp and Non Gst Supply', 'Non Gst Supply'],
      groups: ['', 'Total Nil Rated Supplies', 'Total Exempted Supplies', 'Total Non-Gst Supplies'],
    },
  ),
  headerOnlyCase(
    'section.documents-headers-only',
    11,
    'RP_GST.cs:2599-2622 captions; the query switch and the row loop have no case 11 (:2700-2723, 2752-2898), so no document row is ever written. The stale static DC_Main.RsQry the desktop then runs (:2723) is a weakness not ported (WP-19 study)',
    {
      title: 'Summary of Doc. issued The Tax Period',
      captions: ['Nature Of Document', 'Sr. No From', 'Sr. No To', 'Total Number', 'Cancelled'],
      groups: ['', '', '', 'Total Number', 'Total Cancelled'],
    },
  ),

  C(
    'formula.gstr3b-every-row',
    'T03',
    'read-only',
    'RP_GST.cs:3479-3818 builds every 3B row; figures only for 3.1(a) (:3540-3561), 3.1(d) (:3583-3604), the 3.1 total (:3614-3617), 3.2(1) (:3641-3664), 4(A)(5) (:3702-3725) and 6.1 (:3786-3802). WP-19 decisions: From..To (Q1), ITC purchases only (Q2), State/Ut Tax = SGST total (Q3), 3.1(a)/3.2(1) every + row incl. purchase returns (Q10)',
    async (ctx) => {
      // Masters the case owns: an unregistered customer in another state feeds 3.2(1).
      await seedParty(ctx, {
        code: 'WP19UNR',
        name: 'WP19 UNREGISTERED MH',
        gstType: 'I',
        state: 'Maharashtra',
      });
      const { page } = await ctx.session();
      await saleThroughScreen(ctx, page, 'E2ELOC');
      const unregistered = await saleThroughScreen(ctx, page, 'WP19UNR', { interState: true });
      const page2 = await openFromNavigation(ctx);
      const before = await businessFootprint(ctx);
      const response = await runSection(page2, '', 'Grid Gstr 3');
      await page2.getByRole('heading', { name: 'GSTR 3B', exact: true }).waitFor();
      const params = new URL(response.url()).searchParams;
      const expected = await expectedGstr3b(ctx, {
        fromDate: params.get('fromDate'),
        toDate: params.get('toDate'),
      });
      const grid = await screenGrid(page2);
      assert.deepEqual(grid.captions, GSTR3B_COLUMNS);
      assert.deepEqual(grid.rows, expected);
      // The inter-state unregistered sale this case made is inside 3.2(1): LINE_A taxable 63,609.00.
      const mh = grid.rows.find((row) => row[3].endsWith(' - Maharashtra'));
      assert(mh, '3.2(1) shows the Maharashtra place of supply');
      assert(cents(mh[4]) >= cents(unregistered.net), '3.2(1) includes the 63,609.00 sale');
      assert.deepEqual(await businessFootprint(ctx), before, 'a report run writes nothing');
      await ctx.shot(page2, 'formula-gstr3b-every-row');
      // RGS-008: Cancel blanks the boxes and the section, puts the dates back and drops the grid (RP_GST.cs:1626-1662).
      await page2.getByLabel('Section Type', { exact: true }).selectOption('HSN');
      await page2.getByLabel('Book', { exact: true }).fill('SL');
      await page2.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page2
        .getByRole('heading', { name: 'GSTR 3B', exact: true })
        .waitFor({ state: 'detached' });
      assert.equal(await page2.getByLabel('Section Type', { exact: true }).inputValue(), '');
      assert.equal(await page2.getByLabel('Book', { exact: true }).inputValue(), '');
      assert.equal(
        await page2.locator('#gst-from').inputValue(),
        params.get('fromDate').split('-').reverse().join('/'),
      );
      return {
        observation: `GSTR-3B grid of ${grid.rows.length} rows equals the RP_GST formula over TAX_DATA ${params.get('fromDate')}..${params.get('toDate')}`,
        expected,
        database: { footprint: before, unregisteredSale: unregistered },
        downstream: { grid: grid.rows },
      };
    },
  ),

  C(
    'invalid.setdate-messages-and-focus',
    'T06',
    'refusal',
    'DC_Main.cs:1561-1683 SetDate via RP_GST.cs:3033-3063: "Date Not Valid..." (:1643, 1655, 1672) and "Month Not Valid..." (:1664) in an OK-only box without caption, text reset to the empty mask and selected, focus kept (no Tab while RongDate); one digit refused silently (:1600-1604); a valid date tabs on',
    async (ctx) => {
      const page = await openFromNavigation(ctx);
      const before = await businessFootprint(ctx);
      const reportRequests = [];
      page.on('request', (r) => {
        if (new URL(r.url()).pathname.startsWith('/api/reports/gst-report'))
          reportRequests.push(r.url());
      });
      const from = page.getByLabel('From Date', { exact: true });
      const seen = [];
      const refuse = async (digits, message) => {
        await from.focus();
        await from.press('ControlOrMeta+a');
        await from.pressSequentially(digits);
        await from.press('Enter');
        const box = page.getByRole('alertdialog', { name: message });
        await box.waitFor();
        assert.equal((await box.innerText()).split('\n')[0].trim(), message);
        assert.equal(await from.inputValue(), '__/__/____', 'cleared to the empty mask');
        await box.getByRole('button', { name: 'OK', exact: true }).click();
        await box.waitFor({ state: 'detached' });
        assert.equal(
          await page.evaluate(() => document.activeElement?.id),
          'gst-from',
          'focus stays',
        );
        seen.push([digits, message]);
      };
      await refuse('30022026', 'Date Not Valid...'); // February: day "3x" compares above "29"
      await refuse('32012026', 'Date Not Valid...'); // day > 31
      await refuse('01132026', 'Month Not Valid...'); // month > 12
      // One digit: refused silently, text kept, focus kept.
      await from.focus();
      await from.press('ControlOrMeta+a');
      await from.pressSequentially('3');
      await from.press('Enter');
      assert.equal(await page.getByRole('alertdialog').count(), 0, 'no message for one digit');
      assert.equal(await from.inputValue(), '3_/__/____');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'gst-from');
      // A full valid date is kept as typed and Enter moves on to To Date.
      await from.press('ControlOrMeta+a');
      await from.pressSequentially('01042025');
      await from.press('Enter');
      assert.equal(await from.inputValue(), '01/04/2025');
      assert.equal(
        await page.evaluate(() => document.activeElement?.id),
        'gst-to',
        'Enter tabs on',
      );
      assert.deepEqual(reportRequests, [], 'no report query is sent while typing dates');
      assert.deepEqual(await businessFootprint(ctx), before);
      await ctx.shot(page, 'invalid-setdate-messages-and-focus');
      return {
        observation: `SetDate refusals ${JSON.stringify(seen)}; one digit silent; valid date tabs to To Date`,
        expected: {
          messages: ['Date Not Valid...', 'Date Not Valid...', 'Month Not Valid...'],
          cleared: '__/__/____',
          focus: 'gst-from',
        },
        database: { unchanged: true, footprint: before },
      };
    },
  ),

  C(
    'output.csv-documents-not-emitted',
    'T16',
    'output',
    'RP_GST.cs:3077-3110 BtnCsvFile_Click has cases 1-8 and 10, `case 9: break;`, and no case 11: "Csv Fil" on DOCS writes no file and shows no message',
    async (ctx) => {
      const page = await openFromNavigation(ctx);
      const ran = await runSection(page, SECTION_OPTIONS[11]);
      const exports = [];
      page.on('request', (r) => {
        if (new URL(r.url()).pathname.startsWith('/api/reports/gst-report/export'))
          exports.push(r.url());
      });
      const popups = [];
      page.on('popup', (p) => popups.push(p));
      await page.getByRole('button', { name: 'Csv Fil', exact: true }).click();
      await page.waitForTimeout(1500);
      assert.deepEqual(exports, [], 'no CSV request');
      assert.equal(popups.length, 0, 'no download window');
      assert.equal(await page.getByTestId('gst-report-error').count(), 0, 'no message');
      // The API refuses the file too, so no other client can produce it.
      const direct = await page.request.get(
        `/api/reports/gst-report/export.csv${new URL(ran.url()).search}`,
      );
      assert.equal(direct.status(), 422);
      assert.equal((await direct.json()).error, 'csv-not-emitted');
      return {
        observation:
          'DOCS: Csv Fil made no request, opened no window and showed nothing; the API refuses DOCS.csv',
        expected: { section: 'DOCS', downloadCount: 0, message: null },
        output: Buffer.from(''),
      };
    },
  ),

  C(
    'output.malformed-csv-values-adaptation',
    'T16',
    'output',
    'RP_GST.cs:3113-3146 SaveCSV joins cells with "," and no quoting. ACCEPTED ADAPTATION (WP-19 decision Q5, G10): the web quotes per RFC 4180 and neutralises a leading = + - @; values without comma, quote, newline or formula lead are byte-identical to the desktop',
    async (ctx) => {
      const NAME = '=WP19 "Q", CO';
      const GSTIN = '24WPNOI1234F1Z5';
      await seedParty(ctx, { code: 'WP19CSV', name: NAME, gstin: GSTIN, state: null });
      const { page } = await ctx.session();
      const sale = await saleThroughScreen(ctx, page, 'WP19CSV');
      const report = await openFromNavigation(ctx);
      await report.getByLabel('Party Code', { exact: true }).fill('WP19CSV');
      const response = await runSection(report, SECTION_OPTIONS[1]);
      const query = new URL(response.url()).searchParams;
      assert.equal(query.get('partyCode'), 'WP19CSV');
      const csv = await report.request.get(`/api/reports/gst-report/export.csv?${query}`);
      assert.equal(csv.status(), 200, await csv.text());
      const lines = (await csv.text()).split('\r\n').filter(Boolean);
      // Independent expectation: RFC 4180 doubles the quotes and wraps the cell; the leading "=" gets an apostrophe.
      const escapedName = `"'${NAME.replace(/"/g, '""')}"`;
      const line = lines.find((l) => l.startsWith(`${GSTIN},`));
      assert(line, `a B2B line for ${GSTIN}: ${lines.join(' | ')}`);
      assert(line.startsWith(`${GSTIN},${escapedName},`), line);
      // The rest of the line is the desktop's plain comma join of display strings.
      const rest = line.slice(`${GSTIN},${escapedName},`.length).split(',');
      const [book] = await ctx.rows(
        `SELECT COALESCE("BOOK_SR_NAME",'') prefix FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 ORDER BY row_id LIMIT 1`,
        sale.CO_BOOK,
      );
      assert.equal(rest[0], [book?.prefix, sale.VCH_NO].filter(Boolean).join('-'), 'Invoice No');
      assert.equal(
        rest[2],
        '65517.27',
        'Invoice Value: LINE_A net 63,609 (whole-rupee line, TR_SALE.cs:10343-10362) + GST 3% 1,908.27',
      );
      assert.equal(rest.at(-2), fmt0('63609.00'), 'Taxable Value: Format(NET_AMT - DISC_AMT, "0")');
      await ctx.shot(report, 'output-malformed-csv-values-adaptation');
      return {
        observation: `B2B.csv line for the comma/quote/formula party: ${line}`,
        expected: { receiverCell: escapedName, adaptation: 'WP-19 Q5 / G10' },
        output: Buffer.from(line),
      };
    },
  ),

  C(
    'output.all-sections-workbook',
    'T16',
    'output',
    'RP_GST.cs:3819-3943 btnGstrCsv_Click: sheets {"B2B","B2CL","B2CS","CDNR","CDNUR","EXP","AT","ATADJ","EXEMP","HSN"} (:3832-3836) in section order 1..10 (:3911, DOCS not exported), each the grid\'s visible cells as strings; empty sections give caption-only sheets. ACCEPTED ADAPTATION (WP-19 decision Q6): one web XLSX, semantic not byte parity',
    async (ctx) => {
      const page = await openFromNavigation(ctx);
      const documentRequest = page
        .context()
        .waitForEvent(
          'request',
          (r) => new URL(r.url()).pathname === '/api/reports/gst-report/workbook.xlsx',
          { timeout: 15_000 },
        );
      const [popup] = await Promise.all([
        page.waitForEvent('popup'),
        page.getByRole('button', { name: 'Gsrt1 Csv', exact: true }).click(),
      ]);
      const url = (await documentRequest).url();
      await popup.close();
      const download = await page.request.get(url);
      assert.equal(download.status(), 200, await download.text());
      const sheets = readXlsx(await download.body());
      const order = ['B2B', 'B2CL', 'B2CS', 'CDNR', 'CDNUR', 'EXP', 'AT', 'ATADJ', 'EXEMP', 'HSN'];
      assert.deepEqual(
        sheets.map((s) => s.name),
        order,
      );
      // Each sheet holds the same captions and cells as the screen grid of that section.
      const compared = [];
      for (const [index, name] of order.entries()) {
        const sectionIndex = SECTION_OPTIONS.findIndex((label) => label.startsWith(`${name} - `));
        assert(sectionIndex > 0, name);
        await runSection(page, SECTION_OPTIONS[sectionIndex]);
        const grid = await screenGrid(page);
        const sheet = sheets[index];
        const width = grid.captions.length;
        const pad = (row) => Array.from({ length: width }, (_, i) => row[i] ?? '');
        assert.deepEqual(pad(sheet.rows[0] ?? []), grid.captions, `${name} captions`);
        assert.deepEqual(
          sheet.rows.slice(1, 1 + grid.rows.length).map(pad),
          grid.rows,
          `${name} cells equal the grid`,
        );
        compared.push([name, grid.rows.length]);
      }
      return {
        observation: `workbook sheets ${order.join(',')}; rows per sheet ${JSON.stringify(compared)}`,
        expected: { sheets: order, cells: 'equal to each section grid' },
        output: await download.body(),
      };
    },
  ),

  C(
    'journey.tcs-excluded-from-gst',
    'T18',
    'mutation',
    'Ac_Tax.cs:81 writes TAX_DATA.TOT_AMT = SL_DATA.TOT_AMT + TDS_AMT - (OTH_AMT + OTH_TAX_AMT + HM_AMT + HM_TAX_AMT + TCS_AMT); RP_GST shows that as Invoice Value (:2748-2793) and has no TCS figure (6.2 TDS/TCS are labels, RP_GST.cs:3806-3817). TCS lives only in the ledger (Ac_Ledr.cs:96)',
    async (ctx) => {
      await seedParty(ctx, {
        code: 'WP19TCS',
        name: 'WP19 TCS CUSTOMER',
        gstin: '24WPTCS1234F1Z5',
      });
      const { page } = await ctx.session();
      const sale = await saleThroughScreen(ctx, page, 'WP19TCS', { tcsPct: '1' });
      assert(cents(sale.tcs) > 0n, `the sale must carry TCS: ${JSON.stringify(sale)}`);
      // Desktop invoice value from the voucher header, by the Ac_Tax.cs:81 formula.
      const invoiceValue = fmt2(
        cents(sale.tot) +
          cents(sale.tds) -
          (cents(sale.oth) +
            cents(sale.oth_tax) +
            cents(sale.hm) +
            cents(sale.hm_tax) +
            cents(sale.tcs)),
      );
      assert.equal(invoiceValue, '65517.27', 'LINE_A: net 63,609 + GST 1,908.27, TCS excluded');
      const report = await openFromNavigation(ctx);
      await report.getByLabel('Party Code', { exact: true }).fill('WP19TCS');
      await runSection(report, SECTION_OPTIONS[1]);
      const grid = await screenGrid(report);
      const col = (caption) => grid.captions.indexOf(caption);
      const mine = grid.rows.filter((row) => row[col('Receiver Name')] === 'WP19 TCS CUSTOMER');
      assert.equal(mine.length, 1, 'one B2B row for the TCS sale');
      assert.equal(mine[0][col('Invoice Value')], invoiceValue);
      assert.equal(mine[0][col('Taxable Value')], fmt0(fmt2(cents(sale.net) - cents(sale.disc))));
      const tcsText = fmt2(cents(sale.tcs));
      assert(
        !grid.rows.flat().includes(tcsText),
        `the TCS amount ${tcsText} appears nowhere in B2B`,
      );
      // GSTR-3B: 6.2 TDS and TCS are bare labels.
      await runSection(report, '', 'Grid Gstr 3');
      const threeB = await screenGrid(report);
      for (const label of ['TDS', 'TCS']) {
        const row = threeB.rows.find((r) => r[0] === '6.2' && r[1] === label);
        assert.deepEqual(row?.slice(2), ['', '', '', '', '', '', ''], `6.2 ${label} has no figure`);
      }
      const ledger = await ctx.rows(
        `SELECT COUNT(*)::int n FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CR_AMT"=$4::numeric`,
        sale.CO_BOOK,
        sale.VCH_NO,
        sale.tcs,
      );
      await ctx.shot(report, 'journey-tcs-excluded-from-gst');
      return {
        observation: `sale ${sale.VCH_NO}: TCS ${tcsText} in the ledger, Invoice Value ${invoiceValue} without it, 6.2 blank`,
        expected: { invoiceValue, tcsInReport: false, threeBTcs: '' },
        database: { sale, tcsLedgerRows: ledger[0]?.n },
        downstream: { b2bRow: mine[0] },
      };
    },
  ),
];

const SECTION_SOURCE = 'RP_GST.cs:2209-3031 (DGV_CLEAR, section SQL, exact projections and totals)';
const FILTER_SOURCE =
  'RP_GST.cs:1837-1985,2662-2730 (book, party, location, date and section predicates)';
const OUTPUT_SOURCE = 'RP_GST.cs:3077-3146,3819-3943 (section CSV and all-section Excel export)';

// --- G57: the statutory prints (Gstr 1, Gstr 2, Gstr 3) ---------------------------------------------------------------

/** en-IN grouping at two decimals, as the print writes amounts. */
const inr = (n) =>
  Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const close = (a, b, what) =>
  assert.ok(Math.abs(Number(a) - Number(b)) < 0.0051, `${what}: ${a} is not ${b}`);
/** The cells of the first row whose first cell reads `label`, as numbers where they are numbers. */
function printedRow(html, label) {
  const row = new RegExp(
    `<tr[^>]*>((?:<td[^>]*>[^<]*</td>)*?<td[^>]*>${label}</td>(?:<td[^>]*>[^<]*</td>)*)</tr>`,
  ).exec(html);
  assert(row, `the print has a "${label}" row`);
  return [...row[1].matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1].trim());
}
const num = (text) => (text === '' ? 0 : Number(text.replace(/,/g, '')));

const PRINT_SEED_BOOK = 'ZGP';
const PRINT_SEED_VCH = 'ZP001';
/** A purchase bill of the session year (CGST 6 + SGST 6 on 400): the Gstr 2 and Gstr 3 input. */
async function seedPurchaseTax(
  ctx,
  sale,
  { book = PRINT_SEED_BOOK, vch = PRINT_SEED_VCH, bill = 'ZINV-1', ac = 'E2ELOC' } = {},
) {
  await ctx.owner.$executeRawUnsafe(
    `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TYPE","BOOK_SR_NAME","CUR_USE")
     VALUES($1,'01',$2,$3,'PURCHASE','PURCHASE','T','ZP','Y')`,
    ctx.tenantId,
    sale.lc,
    book,
  );
  for (const type of ['CGST', 'SGST'])
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "TAX_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","TRAN_TYPE","VCH_DATE","AC_CODE","TAX_CODE","TAX_TYPE","TAX_PRC","NET_AMT","TAX_AMT","DISC_AMT","TOT_AMT","TAX_SIGN","BILL_NO","ISR_NO")
       VALUES($1,'01',$2,$3,$4,$5,1,'PURCHASE','P',$6::date,$7,'91',$8,1.5,400,6,0,412,'-',$9,0)`,
      ctx.tenantId,
      sale.lc,
      sale.year,
      book,
      vch,
      sale.date,
      ac,
      type,
      bill,
    );
}
async function cleanPurchaseTax(ctx, book = PRINT_SEED_BOOK) {
  await ctx.owner.$executeRawUnsafe(
    `DELETE FROM "TAX_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
    ctx.tenantId,
    book,
  );
  await ctx.owner.$executeRawUnsafe(
    `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
    ctx.tenantId,
    book,
  );
}
/**
 * The signed tax and the per-bill first-record figures of RP_GST's print, summed by SQL (an oracle independent of the
 * TS). The prints are company-wide in Lite (RP_GST.cs:1698-1702 hides the Location box), so no location predicate.
 * Every value is a bound parameter: the direction a bill counts positive in, the transaction type and the tax types.
 */
async function printOracle(ctx, { doc, year, from, to }) {
  // The purchases of Gstr 2 are '-' rows; the sales of Gstr 1 and the outward set of Gstr 3 are '+' rows.
  const positive = doc === 'gstr2' ? '-' : '+';
  const tran = doc === 'gstr2' ? 'P' : 'S';
  // $1 is the tenant (ctx.rows); the rest follow in this order.
  const scope = `a.tenant_id=$1 AND a."CO_CODE"='01' AND a."CO_YEAR"=$2
     AND a."VCH_DATE" BETWEEN $3::date AND $4::date
     AND EXISTS (SELECT 1 FROM "BOOK_DATA" b WHERE b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE"
                   AND b."LC_CODE"=a."LC_CODE" AND b."CO_BOOK"=a."CO_BOOK" AND b."BOOK_TYPE"='T')`;
  const signed = (column) => `CASE WHEN a."TAX_SIGN"=$5 THEN ${column} ELSE -(${column}) END`;
  const withTran = doc === 'gstr3' ? '' : ' AND a."TRAN_TYPE"=$6';
  const bind = doc === 'gstr3' ? [year, from, to, positive] : [year, from, to, positive, tran];
  const byType = await ctx.rows(
    `SELECT a."TAX_TYPE" AS type, coalesce(sum(${signed('coalesce(a."TAX_AMT",0)')}),0)::float AS amount
       FROM "TAX_DATA" a WHERE ${scope}${withTran} GROUP BY a."TAX_TYPE"`,
    ...bind,
  );
  const taxOf = (type) => Number(byType.find((row) => row.type === type)?.amount ?? 0);
  const taxes = { igst: taxOf('IGST'), cgst: taxOf('CGST'), sgst: taxOf('SGST') };
  if (doc === 'gstr3') {
    // GSTR_3.RPT counts NET_AMT once per bill, on its SGST or IGST row.
    const [row] = await ctx.rows(
      `SELECT coalesce(sum(${signed('coalesce(a."NET_AMT",0)')}),0)::float AS taxable
         FROM "TAX_DATA" a WHERE ${scope} AND a."TAX_TYPE" = ANY($6::text[])`,
      ...bind,
      ['SGST', 'IGST'],
    );
    return { ...taxes, taxable: row.taxable };
  }
  const goods =
    doc === 'gstr1'
      ? signed('(coalesce(a."NET_AMT",0)-coalesce(a."DISC_AMT",0))')
      : signed('coalesce(a."NET_AMT",0)');
  const [firsts] = await ctx.rows(
    `SELECT count(*)::int lines, coalesce(sum(goods),0)::float goods, coalesce(sum(total),0)::float total FROM (
       SELECT DISTINCT ON (a."CO_YEAR",a."CO_BOOK",a."VCH_NO",a."TAX_CODE",a."NET_AMT",a."ISR_NO")
              ${goods} goods, ${signed('coalesce(a."TOT_AMT",0)')} total
         FROM "TAX_DATA" a WHERE ${scope}${withTran}
        ORDER BY a."CO_YEAR",a."CO_BOOK",a."VCH_NO",a."TAX_CODE",a."NET_AMT",a."ISR_NO",a.row_id) f`,
    ...bind,
  );
  return { ...taxes, ...firsts };
}
/** Press one Print Gstr button; the PDF is saved and the same document is read back as HTML. */
async function pressPrintForm(page, label) {
  const [request, download] = await Promise.all([
    page.waitForRequest((r) => new URL(r.url()).pathname === '/api/reports/gst-report/print'),
    page.waitForEvent('download'),
    page.getByRole('button', { name: label, exact: true }).click(),
  ]);
  const query = new URL(request.url()).searchParams;
  const html = await page.evaluate(
    async (q) =>
      (
        await fetch(`/api/reports/gst-report/print?${q}&format=html`, { credentials: 'include' })
      ).text(),
    query.toString(),
  );
  return { query, download, html };
}

export const gstReport = {
  feature: 'gst-report',
  title: 'Report → Gst Report (RP_GST, non-UAE)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/reports/gst-report/page.tsx',
    'web/apps/web/app/(app)/reports/gst-report/useGstReport.ts',
    'web/apps/web/app/(app)/reports/gst-report/GstReportGrid.tsx',
    'web/apps/web/app/(app)/reports/gst-report/types.ts',
    'web/apps/web/lib/nav.ts',
    'web/apps/api/src/modules/reports/gstReport.ts',
    'web/apps/api/src/modules/reports/gstReportTypes.ts',
    'web/apps/api/src/modules/reports/gstReportSections.ts',
    'web/apps/api/src/modules/reports/gstReportQueries.ts',
    'web/apps/api/src/modules/reports/gstReportCsv.ts',
    'web/apps/api/src/routes/gstReport.ts',
    'web/apps/api/src/modules/reports/gstPrintData.ts',
    'web/apps/api/src/modules/reports/gstPrintFigures.ts',
    'web/apps/api/src/modules/reports/gstPrintHtml.ts',
    'web/apps/api/src/modules/gst/gst.ts',
    'web/apps/api/src/modules/gst/gstr1Doc.ts',
    'web/apps/api/src/modules/reports/reports.ts',
    'web/apps/api/src/modules/reports/reports2.ts',
    'web/apps/api/src/modules/reports/reports3.ts',
    'web/apps/api/src/modules/reports/statementDocs.ts',
    'web/apps/api/src/modules/rbac/routePolicy.ts',
    'web/apps/api/src/routes/txn.ts',
    'web/apps/web/test/features/modules/gstReport.mjs',
    'web/apps/web/test/features/modules/smallScreenRows.mjs',
    'web/apps/web/test/features/modules/salesInvoice.mjs',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    jurisdiction: 'non-UAE RP_GST only',
    edition: 'Lite; mission override requires grids and CSV despite RP_GST.cs:1704-1710',
    resultFixtures: 'none; source vouchers must be created through browser screens',
    b2cl: 'desktop authority: unregistered TOT_AMT >= 250000; no interstate predicate (statutory divergence recorded)',
  },
  cases: [
    ...gstReportRowCases(C),
    ...gstPaperCases(C, {
      openOn,
      pressPrintForm,
      cleanTax: cleanPurchaseTax,
      printOracle,
      printedRow,
    }),
    C(
      'date-box.takes-a-pasted-iso-date',
      'T17',
      'read-only',
      'DC_Main.cs:1561-1683 SetDate: the date box is a dd/MM/yyyy mask; a pasted 2026-04-01 is the same day as 01/04/2026 and a Ctrl+Enter chord is not a SetDate Enter (WP-S4A)',
      async (ctx) => {
        const page = await openFromNavigation(ctx);
        const from = page.getByLabel('From Date', { exact: true });
        await from.fill('2026-04-01');
        const observation = await from.inputValue();
        assert.equal(observation, '01/04/2026');
        return { observation, expected: '01/04/2026' };
      },
    ),
    desiredCase(
      'entry.navigation-defaults',
      'T01',
      'read-only',
      'RP_GST.cs:1474-1677,1681-1717: form identity, control order, opening-date/today defaults, blank section and From focus',
      {
        route: '/reports/gst-report via Report navigation',
        form: 'Gst Report (non-UAE RP_GST)',
        defaults: { from: 'company opening date', to: 'today', section: '', focus: 'From Date' },
        controls: DESKTOP_FILTERS,
        actions: DESKTOP_ACTIONS,
      },
    ),
    desiredCase(
      'entry.section-list',
      'T01',
      'read-only',
      'RP_GST.cs:1661-1674: exact ordered non-UAE section items',
      SECTION_OPTIONS,
    ),
    desiredCase(
      'entry.lite-grids-and-csv-visible',
      'T01',
      'read-only',
      'RP_GST.cs:1704-1710,2640-2653,3148-3181,3479-3485 hides/delegates in Lite; Agent 07 mission explicitly overrides visibility and requires grids/CSV',
      {
        visible: ['section grid', ...DESKTOP_ACTIONS],
        adaptation: 'Agent 07 Lite mission override',
      },
    ),

    ...[
      [
        'filters.period-exact-rows',
        { changed: 'From/To', expected: 'only VCH_DATE inclusive range' },
      ],
      ['filters.book-exact-rows', { changed: 'Book', expected: 'only selected CO_BOOK' }],
      ['filters.party-exact-rows', { changed: 'Party Code', expected: 'only selected AC_CODE' }],
    ].map(([id, expected]) => desiredCase(id, 'T02', 'read-only', FILTER_SOURCE, expected)),
    notApplicable(
      'filters.location-hidden-in-lite.not-applicable',
      'T02',
      'RP_GST.cs:1681-1717 shows the Location selector only when MsSoftType is E',
      'The non-UAE Lite menu reads the selected session location and does not expose a Location field.',
    ),

    desiredCase(
      'section.b2b-calculation',
      'T02',
      'read-only',
      'RP_GST.cs:2662-2674,2748-2793: registered SALES/LABOUR WORK/SERVICE INC/E INVOICE rows, invoice totals and NET_AMT-DISC_AMT',
      {
        section: 'B2B',
        columns: SECTION_COLUMNS.B2B,
        grouping: 'invoice',
        taxable: 'NET_AMT-DISC_AMT',
      },
      ({ page }) => chooseAndRun(page, SECTION_OPTIONS[1]),
    ),
    desiredCase(
      'section.b2cl-desktop-threshold',
      'T02',
      'read-only',
      'RP_GST.cs:2662-2676,2794-2823: AC_GSTNO blank and TOT_AMT >= 250000; desktop has no interstate predicate',
      {
        section: 'B2CL',
        columns: SECTION_COLUMNS.B2CL,
        desktopRule: 'unregistered TOT_AMT >= 250000, regardless of intra/inter-state',
        statutoryDivergence:
          'current GST definition normally limits B2CL to inter-state supplies; desktop source wins for Phase 1',
      },
      ({ page }) => chooseAndRun(page, SECTION_OPTIONS[2]),
    ),
    desiredCase(
      'section.b2cs-calculation',
      'T02',
      'read-only',
      'RP_GST.cs:2678-2682,2824-2842: unregistered eligible rows below 250000 grouped by state and tax rate',
      { section: 'B2CS', columns: SECTION_COLUMNS.B2CS, grouping: ['state', 'tax rate'] },
      ({ page }) => chooseAndRun(page, SECTION_OPTIONS[3]),
    ),
    desiredCase(
      'section.cdnr-calculation',
      'T02',
      'read-only',
      'RP_GST.cs:2683-2702,2843-2899: registered SALES RETURNE/PURC RETURN notes and sign/classification fields',
      { section: 'CDNR', columns: SECTION_COLUMNS.CDNR, registered: true },
      ({ page }) => chooseAndRun(page, SECTION_OPTIONS[4]),
    ),
    desiredCase(
      'section.cdnur-calculation',
      'T02',
      'read-only',
      'RP_GST.cs:2683-2702,2900-2938: unregistered return notes, UR type B2CL/B2CS from 250000 threshold',
      { section: 'CDNUR', columns: SECTION_COLUMNS.CDNUR, registered: false },
      ({ page }) => chooseAndRun(page, SECTION_OPTIONS[5]),
    ),
    desiredCase(
      'section.advance-calculation',
      'T02',
      'read-only',
      'RP_GST.cs:2478-2503,2705-2710,2939-2950: SALES ORDER SR_NO 1/3 grouped by state and tax rate',
      { section: 'AT', columns: SECTION_COLUMNS.AT, amount: 'SUM(TAX_DATA.NET_AMT)' },
      ({ page }) => chooseAndRun(page, SECTION_OPTIONS[7]),
    ),
    desiredCase(
      'section.advance-adjustment-calculation',
      'T02',
      'read-only',
      'RP_GST.cs:2504-2529,2711-2716,2951-2966: ORD ADJUST SR_NO 11/13/21/23/31/33/41/43/51/53 grouped by state and rate',
      { section: 'ATADJ', columns: SECTION_COLUMNS.ATADJ, amount: 'SUM(TAX_DATA.NET_AMT)' },
      ({ page }) => chooseAndRun(page, SECTION_OPTIONS[8]),
    ),
    desiredCase(
      'section.hsn-calculation',
      'T02',
      'read-only',
      'RP_GST.cs:2558-2598,2719-2730,2939-2985: sales, returns, e-credit and labour/making unions grouped by HSN/rate type/item type/GST type',
      { section: 'HSN', columns: SECTION_COLUMNS.HSN, labourHsn: '998892', returns: 'negative' },
      ({ page }) => chooseAndRun(page, SECTION_OPTIONS[10]),
    ),
    desiredCase(
      'section.switch-clears-prior-grid',
      'T02',
      'read-only',
      'RP_GST.cs:2209-2638,2640-2647: every run calls DGV_CLEAR before rebuilding the selected section grid',
      { first: SECTION_COLUMNS.B2B, second: SECTION_COLUMNS.B2CS, staleB2BColumnsAfterSwitch: [] },
      async ({ page }) => {
        await chooseAndRun(page, SECTION_OPTIONS[1]);
        await chooseAndRun(page, SECTION_OPTIONS[3]);
      },
    ),

    desiredCase(
      'formula.gstr1-local-cgst-sgst',
      'T03',
      'read-only',
      'RP_GST.cs:2748-3031: GSTR-1 detail/totals; local HSN tax is split equally between CGST and SGST',
      {
        taxable: 'line net - line discount',
        igst: 0,
        cgst: 'tax/2',
        sgst: 'tax/2',
        display: '0.00',
      },
    ),
    desiredCase(
      'formula.gstr1-interstate-igst',
      'T03',
      'read-only',
      'RP_GST.cs:2748-3031: interstate HSN tax is placed in IGST and displayed to two decimals',
      { taxable: 'line net - line discount', igst: 'full tax', cgst: 0, sgst: 0, display: '0.00' },
    ),
    desiredCase(
      'formula.gstr2-input-signs',
      'T03',
      'read-only',
      'RP_GST.cs:3195-3477: GSTR-2 purchase/input rows and totals use the input-side TAX_DATA sign convention',
      {
        purchaseInput: 'positive display',
        purchaseReturn: 'negative display',
        reconciliation: 'TAX_DATA',
      },
    ),
    desiredCase(
      'formula.gstr3b-settled-outward-reverse-charge-itc',
      'T03',
      'read-only',
      'RP_GST.cs:3540-3704: TAX_SIGN + outward; + with R_CHARG Y reverse charge; - with R_CHARG N eligible ITC',
      {
        outward: 'TAX_SIGN=+',
        reverseCharge: "TAX_SIGN='+' and R_CHARG='Y'",
        itc: "TAX_SIGN='-' and R_CHARG='N'",
      },
    ),
    desiredCase(
      'formula.hsn-quantity-value-tax-split',
      'T03',
      'read-only',
      'RP_GST.cs:2723-2730,2939-2985: quantity is pieces for RATE_TYPE P otherwise net weight; returns subtract; value/tax/discount aggregate by HSN',
      {
        quantity: 'P → pieces; otherwise net weight',
        returnSign: -1,
        taxable: 'value-discount',
        columns: SECTION_COLUMNS.HSN,
      },
    ),
    C(
      'wp-t3g.sale-line-gst-readers',
      'T03',
      'mutation',
      "U25 (WP-T3G): a Sale line carries no ITM_CGST/SGST/IGST_AMT and a 0 line Tax% (TR_SALE.cs:15365-15491, :15437); the web's HSN Tax Summary and GSTR-1 HSN readers take the bill's rate for the slab and split the line's IT_TAX_AMT (the header tax spread, :16138-16164): local two halves, inter-state all IGST (shared/saleLineGst.ts). Hand-worked: net 63,609 x 3% = 1,908.27; halves 954.14 + 954.13",
      async (ctx) => {
        ctx.shopOfItsOwn(); // the HSN Tax Summary is no Lite menu
        const ITEM = 'GSTR1'; // IT_CODE is varchar(5)
        await ctx.rows(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE")
           VALUES ($1,'01',$2,'GST READER GOLD','G','E1','G') RETURNING 1`,
          ITEM,
        );
        await ctx.rows(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","IT_CODE","ITM_SIGN","ITM_GWT","ITM_NWT","TAG_NO")
           VALUES ($1,'01','01','2024-2025','OPN','00003','2024-04-01',$2,'+',500,500,'N') RETURNING 1`,
          ITEM,
        );
        const { page } = await ctx.session();
        const slab3 = async () => {
          const answer = page.waitForResponse(
            (r) => new URL(r.url()).pathname === '/api/reports/hsn-summary',
          );
          await page.goto('/reports/hsn-summary');
          const body = await (await answer).json();
          return body.rows.find((r) => Number(r.slab) === 3) ?? { lines: 0, taxable: 0, tax: 0 };
        };
        const before = await slab3();
        const line = { ...salesScreen.LINE_A, item: ITEM };
        for (const [party, interState] of [
          ['E2ELOC', false],
          ['E2EINT', true],
        ]) {
          await page.goto('/txn/sales');
          await salesScreen.openSales(page);
          await salesScreen.pickParty(page, party);
          if (interState)
            // The party's own type splits the tax (TR_SALE.cs:15109-15122): shown, not chosen.
            assert.equal(await salesScreen.field(page, 'Inter-state').inputValue(), 'Yes (IGST)');
          await salesScreen.fillLine(page, 0, line);
          const saved = await salesScreen.save(page);
          assert.equal(saved.status(), 201, await saved.text());
        }
        const lines = await ctx.rows(
          `SELECT "TAX_PRC"::float tax,"NET_AMT"::float net,"IT_TAX_AMT"::float ittax,
                  ("ITM_CGST_AMT"+"ITM_SGST_AMT"+"ITM_IGST_AMT")::float own
             FROM "SL_DETL" WHERE tenant_id=$1 AND "IT_CODE"=$2 ORDER BY "VCH_NO"`,
          ITEM,
        );
        assert.deepEqual(lines, [
          { tax: 0, net: 63609, ittax: 1908.27, own: 0 },
          { tax: 0, net: 63609, ittax: 1908.27, own: 0 },
        ]);
        const after = await slab3();
        await page.getByRole('table').first().waitFor();
        const delta = {
          lines: after.lines - before.lines,
          taxable: Math.round((after.taxable - before.taxable) * 100) / 100,
          tax: Math.round((after.tax - before.tax) * 100) / 100,
        };
        assert.deepEqual(delta, { lines: 2, taxable: 127218, tax: 3816.54 });
        const gstr = page.waitForResponse(
          (r) => new URL(r.url()).pathname === '/api/gst/gstr1' && r.request().method() === 'GET',
        );
        await page.goto('/reports/gstr1');
        const hsn = (await (await gstr).json()).hsn.find((r) => r.hsn === ITEM);
        assert.deepEqual(
          { taxable: hsn.taxable, cgst: hsn.cgst, sgst: hsn.sgst, igst: hsn.igst },
          { taxable: 127218, cgst: 954.14, sgst: 954.13, igst: 1908.27 },
        );
        await ctx.shot(page, 'gstr1-sale-line-gst');
        return {
          observation: `lines ${JSON.stringify(lines)}; HSN summary slab 3 delta ${JSON.stringify(delta)}; GSTR-1 HSN ${JSON.stringify(hsn)}`,
          expected: {
            delta: { lines: 2, taxable: 127218, tax: 3816.54 },
            cgst: 954.14,
            sgst: 954.13,
            igst: 1908.27,
          },
          database: { lines },
          downstream: { hsnSummaryDelta: delta, gstr1Hsn: hsn },
        };
      },
    ),

    C(
      'formula.hsn-fnv-midpoint',
      'T03',
      'mutation',
      'RP_GST.cs:2951-2964 formats Strings.Format(DC_Main.Fnv(tax) / 2.0, "0.00") for local CGST/SGST and Strings.Format(Fnv(tax), "0.00") for IGST; DC_Main.cs:2088-2102 Fnv = Conversion.Val. Measured on .NET Framework 4.8 (windows-latest, web/scripts/dotnet-fx-probe): half away from zero at every 2-decimal midpoint, so 1908.27 -> 954.14',
      async (ctx) => {
        // The case owns its item and HSN code, so the grid row it checks cannot include any other module's sales.
        const ITEM = 'HSNM1';
        const HSN = '711319';
        await ctx.rows(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","HSN_CODE","RATE_TYPE")
           VALUES ($1,'01',$2,'HSN MIDPOINT GOLD','G','E1',$3,'G') RETURNING 1`,
          ITEM,
          HSN,
        );
        await ctx.rows(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","IT_CODE","ITM_SIGN","ITM_GWT","ITM_NWT","TAG_NO")
           VALUES ($1,'01','01','2024-2025','OPN','00002','2024-04-01',$2,'+',500,500,'N') RETURNING 1`,
          ITEM,
        );
        // RP_GST.cs:2719 reads only books whose Invoice Type (BOOK_DATA.BOOK_TYPE, MS_BOOK.cs:2625) is 'T'. Web-provisioned
        // books leave it blank, so the case sets it and puts the previous value back, as the e-invoice export reads it too.
        const [book] = await ctx.rows(
          `SELECT "BOOK_TYPE" prior FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL'`,
        );
        await ctx.rows(
          `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1 AND "CO_BOOK"='SL' RETURNING 1`,
        );
        try {
          const page = await openFromNavigation(ctx);
          // Two real sales of the same gold line (net 63,609: whole-rupee line amounts, TR_SALE.cs:10343-10362; GST 3% =
          // 1,908.27): one local, which the desktop stores as 954.135 CGST + 954.135 SGST (an exact midpoint at two
          // decimals), one inter-state (IGST).
          const line = { ...salesScreen.LINE_A, item: ITEM };
          for (const [party, interState] of [
            ['E2ELOC', false],
            ['E2EINT', true],
          ]) {
            await page.goto('/txn/sales');
            await salesScreen.openSales(page);
            await salesScreen.pickParty(page, party);
            if (interState)
              // The party's own type splits the tax (TR_SALE.cs:15109-15122): shown, not chosen.
              assert.equal(await salesScreen.field(page, 'Inter-state').inputValue(), 'Yes (IGST)');
            await salesScreen.fillLine(page, 0, line);
            const saved = await salesScreen.save(page);
            assert.equal(saved.status(), 201, await saved.text());
          }
          const lines = await ctx.rows(
            `SELECT "CO_BOOK","VCH_NO","NET_AMT"::text net,"IT_TAX_AMT"::text tax FROM "SL_DETL"
              WHERE tenant_id=$1 AND "IT_CODE"=$2 ORDER BY "VCH_NO"`,
            ITEM,
          );
          assert.deepEqual(
            lines.map((r) => [r.net, r.tax]),
            [
              ['63609.00', '1908.27'],
              ['63609.00', '1908.27'],
            ],
          );
          const taxRows = await ctx.rows(
            `SELECT "VCH_NO","TAX_TYPE","TAX_AMT"::text tax FROM "TAX_DATA"
              WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO" = ANY($3::text[]) ORDER BY "VCH_NO","TAX_TYPE"`,
            lines[0].CO_BOOK,
            lines.map((r) => r.VCH_NO),
          );
          const stored = taxRows.map((r) => `${r.TAX_TYPE}=${r.tax}`).sort();
          assert.deepEqual(
            stored,
            ['CGST=954.135', 'IGST=1908.270', 'SGST=954.135'],
            `the local sale must really sit on the midpoint, or this case proves nothing; found ${JSON.stringify(taxRows)} for ${JSON.stringify(lines)}`,
          );

          await page.goto('/reports/gst-report');
          await page.getByRole('heading', { name: 'Gst Report', exact: true }).waitFor();
          await page
            .getByRole('combobox', { name: 'Section Type', exact: true })
            .selectOption({ label: 'HSN - Summary For HSN' });
          const ran = page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === '/api/reports/gst-report' &&
              r.request().method() === 'GET',
          );
          await page.getByRole('button', { name: 'Grid Gstr 1', exact: true }).click();
          const response = await ran;
          assert.equal(response.status(), 200, `HSN must not be refused: ${await response.text()}`);
          await page.locator('table.grid tbody tr').first().waitFor();

          const headers = await page.locator('table.grid thead th').allTextContents();
          assert.deepEqual(headers, SECTION_COLUMNS.HSN);
          const grid = await page
            .locator('table.grid tbody tr')
            .evaluateAll((trs) =>
              trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())),
            );
          const col = (name) => headers.indexOf(name);
          const mine = grid.filter((row) => row[col('HSN')] === HSN);
          assert.equal(mine.length, 2, `one local and one inter-state row for HSN ${HSN}`);
          const local = mine.find((row) => row[col('IGST Amount')] === '0.00');
          const inter = mine.find((row) => row[col('IGST Amount')] !== '0.00');
          assert.ok(local && inter, 'a local row and an inter-state row');
          // The Windows-measured rule (half away from zero at a 2-decimal midpoint): Format(Val("1908.27") / 2.0, "0.00")
          // = 954.14; Format(Val("1908.27"), "0.00") = 1908.27.
          assert.equal(local[col('CGST Amount')], '954.14');
          assert.equal(local[col('SGST Amount')], '954.14');
          assert.equal(inter[col('IGST Amount')], '1908.27');
          assert.equal(inter[col('CGST Amount')], '0.00');
          for (const row of [local, inter]) {
            assert.equal(row[col('Taxable Value')], '63609.00');
            assert.equal(row[col('Total Value')], '65517.27');
            assert.equal(row[col('UQC')], 'GMS-GRAMMES');
            assert.equal(row[col('Total Qty')], '10.00');
          }
          // The footer adds the displayed cells, as the desktop does (RP_GST.cs:2960-2985).
          const footer = await page
            .locator('table.grid tfoot tr td')
            .evaluateAll((tds) => tds.map((td) => td.textContent.trim()));
          for (const name of [
            'Total Value',
            'Taxable Value',
            'IGST Amount',
            'CGST Amount',
            'SGST Amount',
          ]) {
            const cents = grid.reduce(
              (sum, row) => sum + Math.round(Number(row[col(name)]) * 100),
              0,
            );
            assert.equal(
              footer[col(name)],
              (cents / 100).toFixed(2),
              `footer ${name} is the sum of the rows`,
            );
          }
          await ctx.shot(page, 'formula-hsn-fnv-midpoint');

          const csv = await page.request.fetch(
            `/api/reports/gst-report/export.csv?${new URL(response.url()).searchParams.toString()}`,
          );
          assert.equal(csv.status(), 200);
          const csvRows = (await csv.text())
            .split('\r\n')
            .filter(Boolean)
            .map((l) => l.split(','));
          const csvLocal = csvRows.find((c) => c[0] === HSN && c[col('IGST Amount')] === '0.00');
          assert.equal(
            csvLocal?.[col('CGST Amount')],
            '954.14',
            'HSNSUM.csv carries the displayed halves',
          );
          return {
            observation:
              'HSN answered 200; the local row shows CGST and SGST 954.14 each for a 1,908.27 tax, the inter-state row IGST 1,908.27, and the footer adds the rows',
            expected: { cgst: '954.14', sgst: '954.14', igst: '1908.27', stored: '954.135 each' },
            database: { sales: lines, taxRows: stored },
            downstream: { gridRows: mine, csvRow: csvLocal },
          };
        } finally {
          await ctx.rows(
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='SL' RETURNING 1`,
            book?.prior ?? null,
          );
        }
      },
    ),
    desiredCase(
      'formula.mixed-rates-and-making',
      'T03',
      'read-only',
      'RP_GST.cs:2723-2730,2939-2985: HSN groups mixed rates independently and emits labour/making under HSN 998892',
      { grouping: ['HSN_CODE', 'RATE_TYPE', 'IT_TYPE', 'AC_GST_TYPE'], makingHsn: '998892' },
    ),

    ...[
      ['lookup.book-enter-help-cancel-stale-scope', 'RP_GST.cs:1837-1883'],
      ['lookup.party-enter-help-cancel-stale-scope', 'RP_GST.cs:1885-1943'],
    ].map(([id, lines]) =>
      desiredCase(
        id,
        'T04',
        'read-only',
        `${lines}: Enter validates exact code, blank advances, unknown opens scoped help; F1/type-ahead/stale rejection is the shared web lookup contract, not an RP_GST F1 handler`,
        {
          enter: 'exact code or scoped help',
          cancel: 'preserve prior value',
          staleResponse: 'rejected',
          scope: ['company', 'location where applicable'],
        },
      ),
    ),
    notApplicable(
      'lookup.location-hidden-in-lite.not-applicable',
      'T04',
      'RP_GST.cs:1681-1717 hides Location unless MsSoftType is E',
      'The Lite screen takes location from the authenticated business context; there is no location help control.',
    ),

    notApplicable(
      'children.no-hierarchy.not-applicable',
      'T05',
      'RP_GST.cs:2209-3031 constructs flat statutory grids and defines no row drill-down event',
      'RP_GST has no child-row ownership, nested grouping, voucher zoom, or ledger drill-down. DGV_CLEAR and BtnGst1Zoom only define and fill flat rows.',
    ),

    desiredCase(
      'invalid.section-required',
      'T06',
      'refusal',
      'RP_GST.cs:2655-2659,3184-3190: blank section says “Please Select Section Type And Try...” and focuses Section Type',
      {
        message: 'Please Select Section Type And Try...',
        focus: 'Section Type',
        database: 'unchanged',
      },
      ({ page }) => page.getByRole('button', { name: 'Grid Gstr 1', exact: true }).click(),
    ),
    desiredCase(
      'invalid.no-record',
      'T06',
      'refusal',
      'RP_GST.cs:2732-2745,3246-3251: an implemented empty section says “No Record Found....” and focuses From Date',
      { message: 'No Record Found....', focus: 'From Date', gridRows: [], database: 'unchanged' },
    ),
    C(
      'entry.any-two-dates',
      'T06',
      'read-only',
      'RP_GST.cs:1721: the dates only choose the rows; From after To, or dates of another year, give an empty report (RGS-003)',
      async (ctx) => {
        const page = await openFromNavigation(ctx);
        const type = async (label, digits) => {
          const box = page.getByLabel(label, { exact: true });
          await box.focus();
          await box.press('ControlOrMeta+a');
          await box.pressSequentially(digits);
          await box.press('Enter');
        };
        const seen = {};
        for (const [name, from, to] of [
          ['reversed', '31052026', '01052026'],
          ['another year', '01052019', '31052019'],
        ]) {
          await type('From Date', from);
          await type('To Date', to);
          const answer = await runSection(page, SECTION_OPTIONS[1]);
          seen[name] = (await answer.json()).rows.length;
          await page.getByText('No Record Found....', { exact: true }).first().waitFor();
          assert.equal(await page.getByTestId('gst-report-error').count(), 0, name);
        }
        assert.deepEqual(seen, { reversed: 0, 'another year': 0 });
        return {
          observation:
            'an empty report and no message for dates the wrong way round or in another year',
          expected: { reversed: 0, 'another year': 0 },
        };
      },
    ),

    desiredCase(
      'snapshot.complete-browser-created-dataset',
      'T07',
      'mutation',
      'RP_GST.cs:2662-3031,3195-3477,3540-3704: report rows/totals reconcile to browser-created TAX_DATA-backed vouchers',
      {
        source: 'real Sales/Purchase/Return screens',
        sections: ['B2B', 'B2CL', 'B2CS', 'CDNR', 'CDNUR', 'AT', 'ATADJ', 'HSN'],
        resultSeeded: false,
      },
    ),
    desiredCase(
      'rerun.identical-and-no-report-writes',
      'T08',
      'read-only',
      'RP_GST.cs:2640-3031,3148-3817 only selects, fills grids, renders, and exports; no report table write exists',
      { reruns: 'identical ordered rows/totals/bytes', reportWrites: 0, stagingResidue: 0 },
    ),
    desiredCase(
      'edit.source-voucher-reclassifies-and-recomputes',
      'T09',
      'mutation',
      'RP_GST.cs:2662-3031: every run re-queries voucher date, party GSTIN, amount, section and HSN inputs',
      {
        edit: ['date across boundary', 'amount across 250000', 'party GST registration'],
        expected: 'only affected section/period/totals/HSN change',
      },
    ),
    desiredCase(
      'delete-return-and-cancel-effects',
      'T10',
      'mutation',
      'RP_GST.cs:2683-2702,2723-2730,2843-2985: deleted sources disappear; sales/purchase returns feed CDNR/CDNUR and subtract from HSN',
      {
        delete: 'source disappears',
        return: 'credit/debit classification and negative HSN',
        cancelledTag: 'only if a queried source table consumes it',
      },
    ),

    desiredCase(
      'scope.company-location-year-book-tenant',
      'T11',
      'read-only',
      'RP_GST.cs:1758-1821,2031-2207,2662-2730: company/year plus applicable location/book/party filters; web contract adds forced tenant isolation',
      {
        absentEverywhere: ['other tenant', 'company', 'location', 'year', 'book'],
        surfaces: ['grid', 'totals', 'PDF', 'CSV/Excel'],
      },
    ),
    desiredCase(
      'rights.list-denied-direct-api',
      'T11',
      'refusal',
      'RP_GST.cs:1491-1503 reads caption-keyed USER_SET; GST Report desktop rights are ----PL and List protects data APIs',
      { directApiStatus: 403, right: 'List', database: 'unchanged', leakedRows: 0 },
    ),
    C(
      'rights.menu-follows-caption',
      'T11',
      'read-only',
      'MDI_FORM.cs:7034 the USER_SET row is named by the menu caption Gst Report; its View right shows the menu to a user who is not an administrator',
      async (ctx) => {
        const user = USERS.clerk.user;
        const drop = () =>
          ctx.owner.$executeRawUnsafe(
            `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Gst Report'`,
            ctx.tenantId,
            user,
          );
        await drop();
        try {
          const { page } = await ctx.session(as(user, 'gst-menu'));
          const menu = page.locator('nav a[href="/reports/gst-report"]');
          await page.goto('/dashboard');
          await page.locator('nav a').first().waitFor();
          const without = await menu.count();
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
             VALUES ($1,'01','01',$2,'Report','Gst Report','Y','N','N','N')`,
            ctx.tenantId,
            user,
          );
          await page.goto('/dashboard');
          await menu.waitFor();
          assert.equal(without, 0);
          return { observation: 'no right: no menu; View right: the menu', expected: '0 then 1' };
        } finally {
          await drop();
        }
      },
    ),
    desiredCase(
      'rights.print-denied-direct-api',
      'T11',
      'refusal',
      'RP_GST.cs:1491-1503 reads FRM_PRINT from caption-keyed USER_SET; print/export requires the P right',
      { directApiStatus: 403, right: 'Print', database: 'unchanged', outputBytes: 0 },
    ),

    desiredCase(
      'concurrent.sessions-independent-filters',
      'T12',
      'read-only',
      'RP_GST.cs:2640-3031 derives each grid from that form’s selectors; report addendum T12 requires independent browser/server requests',
      { sessions: 2, filters: 'different period and section', crossContamination: 0 },
    ),
    desiredCase(
      'concurrent.edit-between-run-and-export',
      'T12',
      'mutation',
      'RP_GST.cs:3077-3146 exports the current selected grid; web adaptation must re-derive export from the requesting session’s explicit filters',
      { export: 'same requested filter snapshot', otherSessionRows: 0, staleGlobalGrid: false },
    ),
    desiredCase(
      'retry.duplicate-run-idempotent',
      'T13',
      'read-only',
      'RP_GST.cs:2640-3031 is read-only and rebuilds the grid for every run',
      { requests: 2, logicalResults: 1, databaseChanges: 0 },
    ),
    desiredCase(
      'retry.duplicate-export-identical-bytes',
      'T13',
      'output',
      'RP_GST.cs:3077-3146 rewrites the selected CSV deterministically from visible grid rows',
      { downloads: 2, bytes: 'identical', databaseChanges: 0 },
    ),
    C(
      'failure.query-or-render-no-write',
      'T14',
      'refusal',
      'RP_GST.cs:2640-3031,3148-3817 is a read-only query/render path: no try/catch, no transaction, no table write (WP-19 study G6 settles the expected result: nothing persisted). Web: a database read fault (faults.mjs withReadFault) on TAX_DATA during the Gstr 1 run and during Download PDF',
      async (ctx) => {
        const session = await ctx.session();
        const { page } = session;
        await saleThroughScreen(ctx, page, 'E2ELOC');
        await openOn(page);
        // E2ELOC is a local customer without a GSTIN, so its 63,609 sale is a B2C Small row (classifyB2c,
        // RP_GST.cs:2683-2702); B2CS reads TAX_DATA like B2B.
        const section = 'B2CS - B2C Small';
        await runSection(page, section);
        const baseline = await screenGrid(page);
        assert(baseline.rows.length > 0, 'the B2CS grid shows the sale before the fault');
        const before = await tenantFingerprint(ctx);
        const alert = page.getByTestId('gst-report-error');

        // 1. The query fails: the run is refused with a message, no grid is left on screen, nothing is written.
        const run = await withReadFault(ctx, 'TAX_DATA', async () => {
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) =>
                new URL(r.url()).pathname === '/api/reports/gst-report' &&
                r.request().method() === 'GET',
            ),
            page.getByRole('button', { name: 'Grid Gstr 1', exact: true }).click(),
          ]);
          await alert.waitFor();
          return { status: response.status(), message: await alert.textContent() };
        });
        assert.equal(run.fired, true, 'the read fault fired inside the report query');
        assert.equal(run.result.status, 500, 'the faulted run answers 500');
        assert.equal(run.result.message, 'Unable to run the GST report.');
        assert.equal(
          await page.locator('table.grid').count(),
          0,
          'no stale grid after the failure',
        );
        expectServerErrors(session, 1);
        assert.deepEqual(
          changedTables(before, await tenantFingerprint(ctx)),
          [],
          'a failed report query writes nothing',
        );

        // The fault is gone: the same run shows the same grid as before.
        await runSection(page, section);
        assert.deepEqual(await screenGrid(page), baseline, 'the rerun equals the pre-fault grid');
        assert.equal(await alert.count(), 0, 'the message is cleared by the good run');

        // 2. The print path fails the same way: a message, the grid stays, no file, nothing written.
        let downloads = 0;
        const countDownload = () => downloads++;
        page.on('download', countDownload);
        const print = await withReadFault(ctx, 'TAX_DATA', async () => {
          const [response] = await Promise.all([
            page.waitForResponse(
              (r) => new URL(r.url()).pathname === '/api/reports/gst-report/export.pdf',
            ),
            page.getByRole('button', { name: 'Download PDF', exact: true }).click(),
          ]);
          await alert.waitFor();
          return { status: response.status(), message: await alert.textContent() };
        });
        page.off('download', countDownload);
        assert.equal(print.fired, true, 'the read fault fired inside the print request');
        assert.equal(print.result.status, 500);
        assert.equal(print.result.message, 'Unable to run the GST report.');
        assert.equal(downloads, 0, 'no PDF is delivered');
        assert.deepEqual(await screenGrid(page), baseline, 'the shown grid is kept');
        expectServerErrors(session, 1);
        assert.deepEqual(
          changedTables(before, await tenantFingerprint(ctx)),
          [],
          'a failed print writes nothing',
        );

        // Fault removed: the same button delivers the PDF.
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: 'Download PDF', exact: true }).click(),
        ]);
        assert.match(download.suggestedFilename(), /\.pdf$/);
        assert.equal(await alert.count(), 0, 'the good print clears the message');
        await ctx.shot(page, 'failure-query-or-render-no-write');
        return {
          observation: `faulted Gstr 1 run → ${run.result.status} "${run.result.message}", faulted print → ${print.result.status}; tenant fingerprint unchanged; rerun grid equals the ${baseline.rows.length}-row baseline; PDF ${download.suggestedFilename()} after the fault`,
          expected: { status: 500, message: 'Unable to run the GST report.', writes: 0 },
          database: { changedTables: [] },
        };
      },
    ),
    C(
      'failure.export-sentinels-intact',
      'T14',
      'refusal',
      'RP_GST.cs:3077-3146,3819-3943 writes output files/workbooks but no business tables; the Excel catch only shows "Error Exporting to Excel: " (:3925-3935) (WP-19 study G7). Web: a read fault on SL_DETL, which only the last workbook sheet (HSN) reads, fails "Gsrt1 Csv" after B2B..ATADJ were already read',
      async (ctx) => {
        const session = await ctx.session();
        const { page } = session;
        await saleThroughScreen(ctx, page, 'E2ELOC');
        await openOn(page);
        const before = await tenantFingerprint(ctx);
        const workbookPath = '/api/reports/gst-report/workbook.xlsx';
        // The button opens the workbook URL in a popup. A 200 workbook becomes a browser download, whose response
        // body Playwright cannot read, so the bytes are fetched again from the same URL (as output.all-sections-workbook
        // does); a refused export is an ordinary page whose body is read directly.
        const clickWorkbook = async () => {
          const response = page
            .context()
            .waitForEvent('response', (r) => new URL(r.url()).pathname === workbookPath, {
              timeout: 15_000,
            });
          const [popup] = await Promise.all([
            page.waitForEvent('popup'),
            page.getByRole('button', { name: 'Gsrt1 Csv', exact: true }).click(),
          ]);
          const answer = await response;
          const status = answer.status();
          const type = answer.headers()['content-type'] ?? '';
          const body =
            status === 200
              ? await (await page.request.get(answer.url())).body()
              : await answer.body();
          await popup.close();
          return { status, type, body };
        };

        const faulted = await withReadFault(ctx, 'SL_DETL', clickWorkbook, {
          scansOf: ['TAX_DATA'],
        });
        assert.equal(faulted.fired, true, 'the fault fired inside the workbook export');
        // B2B, B2CL, B2CS, CDNR, CDNUR, EXP, AT, ATADJ and EXEMP come before HSN; each sheet that queries reads
        // TAX_DATA, so the export was well under way when the HSN read failed.
        assert.ok(
          faulted.scans.TAX_DATA >= 5,
          `earlier sheets read TAX_DATA before the fault: ${JSON.stringify(faulted.scans)}`,
        );
        assert.equal(faulted.result.status, 500, 'the export answers 500');
        assert.doesNotMatch(faulted.result.type, /spreadsheetml/, 'no workbook is delivered');
        assert.notEqual(
          faulted.result.body.subarray(0, 2).toString('latin1'),
          'PK',
          'no partial XLSX bytes reach the operator',
        );
        assert.deepEqual(
          changedTables(before, await tenantFingerprint(ctx)),
          [],
          'every sentinel and business row is intact after the failed export',
        );
        // The popup is its own page: its failed load is not a console error of the report screen.
        assert.deepEqual(session.consoleErrors, []);

        // Fault removed: the same button gives the whole workbook, still writing nothing.
        const good = await clickWorkbook();
        assert.equal(good.status, 200);
        const sheets = readXlsx(good.body);
        assert.deepEqual(
          sheets.map((sheet) => sheet.name),
          ['B2B', 'B2CL', 'B2CS', 'CDNR', 'CDNUR', 'EXP', 'AT', 'ATADJ', 'EXEMP', 'HSN'],
        );
        assert.ok(sheets.at(-1).rows.length > 1, 'the HSN sheet carries the sale');
        assert.deepEqual(changedTables(before, await tenantFingerprint(ctx)), []);
        await ctx.shot(page, 'failure-export-sentinels-intact');
        return {
          observation: `faulted Gsrt1 Csv → ${faulted.result.status} (${faulted.result.type || 'no type'}) after ${faulted.scans.TAX_DATA} TAX_DATA scans; tenant fingerprint unchanged; retry → 200 with ${sheets.length} sheets`,
          expected: { status: 500, workbook: 'none', writes: 0, retry: 'complete workbook' },
          database: { changedTables: [] },
        };
      },
    ),

    desiredCase(
      'history.party-gstin-and-state-live-master',
      'T15',
      'mutation',
      'RP_GST.cs:2662-2702 joins AC_MAST and STATE_MAST at report time',
      {
        afterMasterEdit: 'historic voucher uses live party GSTIN/state/name',
        sourceVoucher: 'unchanged',
      },
    ),
    desiredCase(
      'history.item-hsn-live-master',
      'T15',
      'mutation',
      'RP_GST.cs:2723-2730 joins ITEM_MAST at report time for HSN/rate type/item type',
      {
        afterMasterEdit: 'historic detail is regrouped under live item HSN',
        sourceVoucher: 'unchanged',
      },
    ),
    desiredCase(
      'history.historic-year',
      'T15',
      'read-only',
      'RP_GST.cs:1758-1821,2031-2207,2662-2730 applies MCo_year to GSTR-1/2/print and HSN queries',
      { selectedYear: 'historic', currentYearLeak: 0 },
    ),
    desiredCase(
      'history.edited-and-deleted-voucher',
      'T15',
      'mutation',
      'RP_GST.cs:2662-3031 re-queries live TAX_DATA/detail tables on every run',
      { edited: 'latest source values', deleted: 'absent', staleReportSnapshot: false },
    ),

    ...[
      [
        'output.gstr1-crystal-pdf',
        "RP_GST.cs:1997-2160 BtnGstr1_Click prints Gstr_1.RPT; Lite's Gstr 1 button is this print (:2640-2653)",
        'gstr1',
        'Gstr 1',
        'FORM GSTR 1',
        'Gstr_1',
      ],
      [
        'output.gstr2-crystal-pdf',
        "RP_GST.cs:1758-1819 BtnPrint_Click prints Gstr_2.RPT; Lite's Gstr 2 button is this print (:3148-3181)",
        'gstr2',
        'Gstr 2',
        'FORM GSTR 2',
        'Gstr_2',
      ],
      [
        'output.gstr3-crystal-pdf',
        "RP_GST.cs:2162-2207 BtnSave_Click prints GSTR_3.RPT; Lite's Gstr 3 button is this print (:3479-3485)",
        'gstr3',
        'Gstr 3',
        'FORM GSTR 3',
        'GSTR_3',
      ],
    ].map(([id, source, doc, label, title, file]) =>
      C(
        id,
        'T16',
        'output',
        source,
        async (ctx) => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          const header = await saleThroughScreen(ctx, page, 'E2ELOC');
          const [sale] = await ctx.rows(
            `SELECT "CO_YEAR" AS year, "LC_CODE" AS lc, to_char("VCH_DATE",'YYYY-MM-DD') AS date, (SELECT "BOOK_SR_NAME" FROM "BOOK_DATA" b WHERE b.tenant_id=a.tenant_id AND b."CO_BOOK"=a."CO_BOOK" AND b."LC_CODE"=a."LC_CODE" LIMIT 1) AS prefix
               FROM "TAX_DATA" a WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY row_id LIMIT 1`,
            header.CO_BOOK,
            header.VCH_NO,
          );
          await cleanPurchaseTax(ctx);
          await seedPurchaseTax(ctx, sale);
          try {
            await openOn(page);
            // All three prints sit on the 1366x768 screen beside the grid buttons.
            for (const name of ['Gstr 1', 'Gstr 2', 'Gstr 3']) {
              const box = await page.getByRole('button', { name, exact: true }).boundingBox();
              assert.ok(
                box && box.y + box.height <= 768 && box.x + box.width <= 1366,
                `${name} is on screen`,
              );
            }
            const { query, download, html } = await pressPrintForm(page, label);
            assert.match(
              download.suggestedFilename(),
              new RegExp(`^${file}-\\d{4}-\\d{2}-\\d{2}-\\d{4}-\\d{2}-\\d{2}\\.pdf$`),
            );
            // U489: the screen says where the paper went.
            await page
              .getByRole('status')
              .filter({ hasText: `${download.suggestedFilename()} is in the browser's downloads.` })
              .waitFor();
            assert.equal(query.get('doc'), doc);
            assert.ok(!query.has('section'), 'a blank Section Type sends none');
            assert.ok(html.includes(title), `the print is ${title}`);
            const oracle = await printOracle(ctx, {
              doc,
              year: sale.year,
              from: query.get('fromDate'),
              to: query.get('toDate'),
            });
            if (doc === 'gstr3') {
              // B225: Payable Tax from zero up; Balance Tax is the inward-minus-outward remainder, printed positive.
              // A zero of GSTR_3.RPT prints `-`.
              const figures = (kind) =>
                printRowsOf(html, kind)[0]
                  .slice(1)
                  .map((v) => num(v === '-' ? '' : v));
              const payable = figures('payable');
              const balance = figures('balance');
              const net = [oracle.taxable, oracle.igst, oracle.cgst, oracle.sgst];
              net.forEach((value, i) => {
                close(payable[i], value >= 0 ? value : 0, `payable ${i}`);
                close(balance[i], value <= 0 ? -value : 0, `balance ${i}`);
              });
              assert.ok(
                html.includes('Detail Of Inward Supplies From GSTR - 2'),
                'the purchase is an inward supply',
              );
              assert.ok(
                html.includes('Detail Of Outward Supplies From GSTR - 1'),
                'the sale is an outward supply',
              );
              assert.ok(
                html.indexOf('Outward Supplies') < html.indexOf('Inward Supplies'),
                'outward first, as the Lite desktop prints it (B225)',
              );
              // B225: every figure positive on both sides; U244: a zero tax cell prints '-'. The E2ELOC sale and the
              // ZINV-1 purchase are both unregistered intra-state, so each set's party line is Intra State Consumers.
              const lineAfter = (section, name) => {
                const hit = printRowsOf(section, 'line').find((r) => r[1] === name);
                assert(hit, `the set has a ${name} line`);
                return hit.slice(2);
              };
              const outwardLine = lineAfter(
                html.slice(
                  html.indexOf('Detail Of Outward Supplies From GSTR - 1'),
                  html.indexOf('Detail Of Inward Supplies From GSTR - 2'),
                ),
                'Intra State Consumers',
              );
              const inwardLine = lineAfter(
                html.slice(html.indexOf('Detail Of Inward Supplies From GSTR - 2')),
                'Intra State Consumers',
              );
              assert.ok(
                Number(outwardLine[0].replace(/,/g, '')) > 0,
                `the outward taxable value is positive: ${outwardLine[0]}`,
              );
              assert.ok(
                Number(inwardLine[0].replace(/,/g, '')) > 0,
                `the inward taxable value prints positive, not negated (B225): ${inwardLine[0]}`,
              );
              assert.equal(
                inwardLine[1],
                '-',
                'the inward IGST cell of a CGST + SGST purchase prints "-" (U244)',
              );
            } else {
              const total = printedRow(html, 'Grand Total :').slice(1).map(num);
              // goods, (igst rate), igst, (cgst rate), cgst, (sgst rate), sgst, total, state
              close(total[0], oracle.goods, 'value of goods');
              close(total[2], oracle.igst, 'IGST');
              close(total[4], oracle.cgst, 'CGST');
              close(total[6], oracle.sgst, 'SGST');
              close(total[7], oracle.total, 'bill total');
              const printed = html.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0].match(/<tr>/g) ?? [];
              assert.equal(printed.length, oracle.lines, 'one printed line per bill group');
              if (doc === 'gstr1') {
                assert.ok(html.includes('Gstr 1 Total Entry'));
                assert.ok(
                  html.includes(`${sale.prefix ?? ''}-${header.VCH_NO}`),
                  'the sale is printed',
                );
                assert.ok(!html.includes('ZINV-1'), 'a purchase is not in Gstr 1');
                // U244: the CGST + SGST sale prints '-' in its zero IGST rate and amount cells.
                const row = printedRow(html, `${sale.prefix ?? ''}-${header.VCH_NO}`);
                assert.equal(row[5], '-', 'the zero IGST rate prints "-"');
                assert.equal(row[6], '-', 'the zero IGST amount prints "-"');
              } else {
                const bill = printedRow(html, 'ZINV-1');
                // B224: ZINV-1's Value Of Goods is the taxable value (NET_AMT 400.00), Total keeps TOT_AMT 412.00;
                // U244: the zero IGST cells print '-'.
                assert.deepEqual(bill.slice(4), [
                  '400.00',
                  '-',
                  '-',
                  '1.50',
                  '6.00',
                  '1.50',
                  '6.00',
                  '412.00',
                  bill[12],
                ]);
                assert.ok(
                  !html.includes(`${sale.prefix}-${header.VCH_NO}`),
                  'a sale is not in Gstr 2',
                );
              }
            }
            await ctx.shot(page, `print-${doc}`);
            return {
              observation: `${label} saves ${download.suggestedFilename()} and prints ${title}; its totals equal the SQL sums over TAX_DATA`,
              expected: { doc, oracle },
              output: Buffer.from(html),
            };
          } finally {
            await cleanPurchaseTax(ctx);
          }
        },
        { expected: { doc, title } },
      ),
    ),
    C(
      'output.hsn-cash-bill-tax-is-cgst-and-sgst',
      'T16',
      'output',
      "B430: the tax of a bill to CASH ON HAND stands under CGST and SGST in the HSN section, as the bill and Gstr 3 have it. RP_GST.cs:2887 calls every type but 'L' interstate; every account of the installer is 'L', the cash account the web makes has no type.",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const [cash] = await ctx.rows(
          `SELECT COALESCE("AC_GST_TYPE",'') type FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"='CASH'`,
        );
        assert.notEqual(cash?.type, 'I', 'CASH ON HAND is not an interstate party');
        const totals = async () => {
          await openOn(page);
          return (await (await runSection(page, SECTION_OPTIONS[10])).json()).totals;
        };
        const before = await totals();
        const header = await saleThroughScreen(ctx, page, 'CASH');
        const [tax] = await ctx.rows(
          `SELECT "TAX_AMT"::text total,"IGST_TAX"::text igst FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "AC_CODE"='CASH' ORDER BY row_id DESC LIMIT 1`,
          header.CO_BOOK,
          header.VCH_NO,
        );
        assert.equal(cents(tax.igst), 0n, 'the bill itself carries no IGST');
        assert(cents(tax.total) > 0n, 'the bill carries tax');
        const after = await totals();
        const added = (key) => cents(after[key]) - cents(before[key]);
        assert.equal(added('igstAmount'), 0n, 'the cash bill adds nothing to IGST');
        for (const key of ['cgstAmount', 'sgstAmount']) {
          const off = added(key) * 2n - cents(tax.total);
          assert(off >= -2n && off <= 2n, `${key} grows by half the bill's tax, a paisa apart`);
        }
        await ctx.shot(page, 'hsn-cash-bill');
        return {
          observation: `cash bill ${header.VCH_NO} with tax ${tax.total}: HSN IGST +${fmt2(added('igstAmount'))}, CGST +${fmt2(added('cgstAmount'))}, SGST +${fmt2(added('sgstAmount'))}`,
          expected: { igstAdded: '0.00', cgstAndSgst: 'half the tax each' },
          output: Buffer.from(JSON.stringify({ before, after })),
        };
      },
    ),
    C(
      'output.gstr-state-codes-from-seeded-state-mast',
      'T16',
      'output',
      'B226: RP_GST.cs:2665, :3195, :3217 join STATE_MAST on AC_STATE = STATE_NAME, SQL Server compares without case and the desktop table is filled at company set-up. Web: company provisioning seeds the installer states and the joins compare without case.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        // Provisioning seeded the installer states for this tenant (no case adds STATE_MAST rows).
        const [gj] = await ctx.rows(
          `SELECT "STATE_SHORT" short FROM "STATE_MAST" WHERE tenant_id=$1 AND "STATE_CODE"='24'`,
        );
        assert.equal(gj?.short, 'GJ', 'the installer states are seeded for the tenant (B226)');
        // The parties hold their state names in capitals, the seeded rows in title case: only a join that compares
        // without case prints the code (GJ for the sale, 27 for the purchase), as the desktop's screens do.
        await seedParty(ctx, {
          code: 'WPGJ',
          name: 'WP STATE GUJARAT',
          gstType: 'L',
          state: 'GUJARAT',
        });
        await seedParty(ctx, {
          code: 'WPMH',
          name: 'WP STATE MAHARASHTRA',
          gstType: 'I',
          gstin: '27WPST1234F1Z5',
          state: 'MAHARASHTRA',
        });
        const header = await saleThroughScreen(ctx, page, 'WPGJ');
        const [sale] = await ctx.rows(
          `SELECT "CO_YEAR" AS year, "LC_CODE" AS lc, to_char("VCH_DATE",'YYYY-MM-DD') AS date, (SELECT "BOOK_SR_NAME" FROM "BOOK_DATA" b WHERE b.tenant_id=a.tenant_id AND b."CO_BOOK"=a."CO_BOOK" AND b."LC_CODE"=a."LC_CODE" LIMIT 1) AS prefix
             FROM "TAX_DATA" a WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY row_id LIMIT 1`,
          header.CO_BOOK,
          header.VCH_NO,
        );
        await seedPurchaseTax(ctx, sale, {
          book: 'ZGS',
          vch: 'ZP901',
          bill: 'ZSTINV',
          ac: 'WPMH',
        });
        try {
          await openOn(page);
          const gstr1 = await pressPrintForm(page, 'Gstr 1');
          const row1 = printedRow(gstr1.html, `${sale.prefix ?? ''}-${header.VCH_NO}`);
          // U158: a web-provisioned SL book carries the series of the template's tax sale book 026 ('T1'), so the print
          // reads T1-<VCH_NO> as the desktop (C7-gst-gstr1-nosection-desk.png), not -<VCH_NO>.
          assert.equal(header.CO_BOOK, 'SL', 'the Sales screen saves in the seeded SL book');
          assert.equal(sale.prefix, 'T1', 'the seeded SL book carries series T1');
          assert.equal(row1[0], `T1-${header.VCH_NO}`, 'Gstr 1 prints T1-<VCH_NO>');
          assert.equal(
            row1[12],
            'GJ',
            "the sale's State Code prints GJ from the seeded row (B226)",
          );
          const gstr2 = await pressPrintForm(page, 'Gstr 2');
          const row2 = printedRow(gstr2.html, 'ZSTINV');
          assert.equal(
            row2[12],
            '27',
            "the purchase's State Code prints 27 from the seeded row (B226)",
          );
          await ctx.shot(page, 'print-state-codes');
          return {
            observation: `Gstr 1 State Code ${row1[12]} for ${sale.prefix}-${header.VCH_NO} (party state GUJARAT), Gstr 2 State Code ${row2[12]} for ZSTINV (party state MAHARASHTRA), from the seeded STATE_MAST joined without case`,
            expected: { gstr1State: 'GJ', gstr2State: '27' },
            output: Buffer.from(`${gstr1.html}\n${gstr2.html}`),
          };
        } finally {
          await cleanPurchaseTax(ctx, 'ZGS');
        }
      },
    ),
    ...[
      ['b2b', 'B2B.csv', 'B2B'],
      ['b2cl', 'B2CL.csv', 'B2CL'],
      ['b2cs', 'B2CS.csv', 'B2CS'],
      ['cdnr', 'CDNR.csv', 'CDNR'],
      ['cdnur', 'CDNUR.csv', 'CDNUR'],
      ['advance', 'AT.csv', 'AT'],
      ['advance-adjustment', 'ATADJ.csv', 'ATADJ'],
      ['hsn', 'HSNSUM.csv', 'HSN'],
    ].map(([slug, filename, section]) =>
      desiredCase(`output.csv-${slug}`, 'T16', 'output', OUTPUT_SOURCE, {
        filename,
        section,
        columns: SECTION_COLUMNS[section],
        firstRow: 'desktop grid row 3 column headings',
        dataRows: 'all grid rows from index 4, visible-width columns only, in display order',
        delimiter: ',',
        quoting: 'none in desktop output',
        date: 'dd-MMM-yy',
        numbers:
          'display strings, generally 0.00; B2B taxable follows desktop conversion at RP_GST.cs:2781',
      }),
    ),
    notApplicable(
      'output.csv-exp.not-applicable',
      'T16',
      'RP_GST.cs:1649-1651 hides BtnCsvFile in Lite, the only caller of SaveCSV (:3097 names EXP.csv)',
      'Lite never writes EXP.csv. The web keeps the Csv button of the larger editions (RGS-014) and refuses this one section, whose grid has no data (:2472-2477): gstReport.db.test.ts holds the refusal.',
    ),
    desiredCase(
      'output.csv-exempt-not-emitted',
      'T16',
      'output',
      'RP_GST.cs:3077-3110 has no SaveCSV call for section 9 (EXEMP)',
      { section: 'EXEMP', downloadCount: 0, desktopBehavior: 'no file emitted' },
    ),
    desiredCase(
      'output.more-than-one-page-whole-result',
      'T16',
      'output',
      'RP_GST.cs:2732-3031,3113-3146 loads and exports the whole result without paging',
      {
        screenMayPage: true,
        totals: 'whole result',
        export: 'whole result',
        rows: 'more than one web page',
      },
    ),

    desiredCase(
      'keyboard.complete-workflow-1366x768',
      'T17',
      'read-only',
      'RP_GST.cs:1730-1756,1837-1995,3033-3063: uppercase/apostrophe suppression, Esc close, Enter date/lookup/section flow',
      {
        viewport: '1366x768',
        flow: [
          'navigation',
          'From Enter',
          'To Enter',
          'book/party/location Enter help',
          'Section Enter',
          'report actions',
          'Escape',
        ],
      },
    ),

    desiredCase(
      'journey.sales-purchases-returns-reconcile',
      'T18',
      'mutation',
      'RP_GST.cs:2662-3031,3195-3477,3540-3704: browser-created sales, purchases and returns reconcile GSTR-1/2/3B/HSN to TAX_DATA, then follow edit/delete/return',
      {
        sourceVouchers: [
          'registered local CGST/SGST sale',
          'registered interstate IGST sale',
          'unregistered desktop-B2CL >=250000 (no interstate predicate)',
          'unregistered B2CS <250000',
          'zero/exempt sale (pending branch separately blocked)',
          'local and interstate purchases',
          'registered and unregistered returns',
          'two HSN/items, mixed rates, labour/making GST',
        ],
        lifecycle: ['edit across period', 'delete', 'return', 'rerun'],
        resultSeeded: false,
      },
      async ({ ctx, page }) => {
        await page.goto('/txn/sales');
        await salesScreen.openSales(page);
        await salesScreen.pickParty(page, 'E2ELOC');
        await salesScreen.fillLine(page, 0, salesScreen.LINE_A);
        const response = await salesScreen.save(page);
        assert.equal(response.status(), 201, await response.text());
        await page.goto('/dashboard');
        await page.getByRole('link', { name: /^GST Report$/i }).click();
        await assertRpGstShell(page);
        const taxRows = await ctx.rows(
          `SELECT "CO_BOOK","VCH_NO","TAX_TYPE","TAX_SIGN","NET_AMT"::float net,"TAX_AMT"::float tax
             FROM "TAX_DATA" WHERE tenant_id=$1 ORDER BY "CO_BOOK","VCH_NO","SR_NO"`,
        );
        assert(taxRows.length > 0, 'the browser-created source voucher must post TAX_DATA');
      },
    ),
    ...WP19_CASES,
    C(
      'output.tax-free-sale-is-not-in-gstr-1',
      'T16',
      'output',
      'B432: Sales_GST (Ac_Tax.cs:92-96) joins the component rows 1, 2 and 3 of the tax code; TAX FREE 00 has none, so a tax-free sale writes no register row and is not in Gstr 1, as it is not in Gstr 3. The bill, its ledger and its day book are saved as before.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const b2cs = async () => {
          await openOn(page);
          return (await (await runSection(page, 'B2CS - B2C Small')).json()).totals;
        };
        const before = await b2cs();
        const header = await saleThroughScreen(ctx, page, 'CASH', { tax: 'TAX FREE' });
        assert(cents(header.net) > 0n, 'the bill has a net amount');
        const written = await ctx.rows(
          `SELECT (SELECT count(*)::int FROM "TAX_DATA" t WHERE t.tenant_id=h.tenant_id AND t."CO_CODE"=h."CO_CODE" AND t."LC_CODE"=h."LC_CODE" AND t."CO_YEAR"=h."CO_YEAR" AND t."CO_BOOK"=h."CO_BOOK" AND t."VCH_NO"=h."VCH_NO") register,
                  (SELECT count(*)::int FROM "AC_DATA" a WHERE a.tenant_id=h.tenant_id AND a."CO_CODE"=h."CO_CODE" AND a."LC_CODE"=h."LC_CODE" AND a."CO_YEAR"=h."CO_YEAR" AND a."CO_BOOK"=h."CO_BOOK" AND a."VCH_NO"=h."VCH_NO") ledger,
                  h."TAX_AMT"::text tax
             FROM "SL_DATA" h WHERE h.tenant_id=$1 AND h."CO_BOOK"=$2 AND h."VCH_NO"=$3 AND h."AC_CODE"='CASH' ORDER BY row_id DESC LIMIT 1`,
          header.CO_BOOK,
          header.VCH_NO,
        );
        assert.equal(cents(written[0].tax), 0n, 'the bill is tax free');
        assert(written[0].ledger > 0, 'the bill is in the ledger');
        assert.equal(written[0].register, 0, 'the bill is not in the GST register');
        const after = await b2cs();
        assert.deepEqual(after, before, 'the B2CS totals stay as they were');
        await ctx.shot(page, 'tax-free-sale-b2cs');
        return {
          observation: `tax-free bill ${header.VCH_NO} of ${header.net}: ${written[0].ledger} ledger rows, no register row, B2CS totals unchanged`,
          expected: { registerRows: 0, b2cs: 'unchanged' },
          output: Buffer.from(JSON.stringify({ before, after })),
        };
      },
    ),
    C(
      'keyboard.enter-order-section-first',
      'T17',
      'read-only',
      'WP-A1 (U141): NextDm RP_GST.cs TabIndex cboSectionType 2 (:1238), tBookCode 3 (:1178), tAcCode 4 (:1212), BtnGst1Zoom 6 (:1349), mFromDt/mToDt 1178/1179 (:1357, :1365): Enter in To Date (SetDate then {tab}, :2972-3002) wraps to Section Type, whose Enter tabs to Book (:1932-1938); Book and Party Code tab on (:1813, :1818) to Gstr 1; the box is captioned "Party Code" (:1228)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openOn(page);
        const active = () =>
          page.evaluate(() => {
            const el = document.activeElement;
            return el?.getAttribute('aria-label') || el?.textContent?.trim() || '';
          });
        const order = ['From Date', 'To Date', 'Section Type', 'Book', 'Party Code', 'Gstr 1'];
        await page.getByLabel('From Date', { exact: true }).focus();
        const seen = [await active()];
        for (const next of order.slice(1)) {
          await page.keyboard.press('Enter');
          // A code box resolves its text before it moves on: wait for the focus to settle.
          await page
            .waitForFunction(
              (want) => {
                const el = document.activeElement;
                return (el?.getAttribute('aria-label') || el?.textContent?.trim() || '') === want;
              },
              next,
              { timeout: 3000 },
            )
            .catch(() => undefined);
          seen.push(await active());
        }
        assert.deepEqual(seen, order);
        return {
          observation: `Enter order ${seen.join(' -> ')}`,
          expected: 'From Date, To Date, Section Type, Book, Party Code, Gstr 1',
        };
      },
    ),
    C(
      'filters.date-boxes-labelled',
      'T17',
      'read-only',
      'RP_GST.cs:3065-3076 masked dd/MM/yyyy From/To boxes (DesktopDateInput); WP-A2 shares the control with the voucher shell, and the report keeps its visible captions',
      async (ctx) => {
        const { page } = await ctx.session();
        await openOn(page);
        const seen = [];
        for (const caption of ['From Date', 'To Date']) {
          const box = page.getByLabel(caption, { exact: true });
          const id = await box.getAttribute('id');
          const visible = await page.locator(`label[for="${id}"]`).isVisible();
          const text = await box.inputValue();
          seen.push(`${caption}: label ${visible}, ${/^\d{2}\/\d{2}\/\d{4}$/.test(text)}`);
        }
        return {
          observation: seen.join('; '),
          expected: 'From Date: label true, true; To Date: label true, true',
        };
      },
    ),
    C(
      'print.head-row-without-background-graphics',
      'T16',
      'output',
      'G396 (Mac, 1 Jan 2027): the Gstr 1 print (gstPrintHtml.ts, th #eee) printed to a real PDF without background graphics keeps its grey head row and captions (print-color-adjust:exact; apps/api/test/printColourAdjust.test.ts)',
      async (ctx) => {
        const { page } = await ctx.session();
        const sale = await postTaxedSale(page);
        await openOn(page);
        const { query } = await pressPrintForm(page, 'Gstr 1');
        const sheet = await page.context().newPage();
        try {
          const found = await headRowOnPaper(
            ctx,
            sheet,
            `/api/reports/gst-report/print?${query}&format=html`,
            'th',
            'gstr1-report',
          );
          assertHeadRowKept(found);
          assert.equal(
            found.headFill,
            'rgb(238, 238, 238)',
            'the grey head row of gstPrintHtml.ts',
          );
          return {
            observation: JSON.stringify({ sale, ...found }),
            expected: 'the grey head row and its captions on the paper',
            output: Buffer.from(JSON.stringify(found, null, 2)),
          };
        } finally {
          await sheet.close();
        }
      },
    ),
    C(
      'output.hsn-credit-note-takes-its-gst-off',
      'T16',
      'output',
      'B433, WEB-CHANGE decided by the Mac, 1 Jan 2027: a credit note takes its GST off the HSN section with its goods. RP_GST.cs:2719 reads RTN_IT_TAX_AMT, which the Sales Return never fills.',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const read = async () => {
          await openOn(page);
          const answer = await runSection(page, SECTION_OPTIONS[10]);
          const url = answer.url().replace('/gst-report?', '/gst-report/export.csv?');
          const csv = await page.request.get(url);
          assert.equal(csv.status(), 200, 'the csv of the same dates');
          return { ...(await answer.json()), csv: await csv.text() };
        };
        const book = `"BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SRT'`;
        const [{ type }] = await ctx.rows(`SELECT "BOOK_TYPE" type FROM ${book}`);
        const setType = (value) =>
          ctx.rows(
            `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$2 WHERE tenant_id=$1 AND "CO_BOOK"='SRT' RETURNING 1`,
            value,
          );
        try {
          // A note counts in the GST report on a tax-invoice book, as the desktop's Credit Note book is.
          await setType('T');
          const before = await read();
          await salesReturnSetup.createReturn(ctx, page);
          const after = await read();
          const off = (key) => fmt2(cents(after.totals[key]) - cents(before.totals[key]));
          const { net, tax } = salesReturnSetup.EXPECT_R;
          const half = fmt2(-cents(String(tax)) / 2n);
          assert.deepEqual(
            ['taxableValue', 'totalValue', 'igstAmount', 'cgstAmount', 'sgstAmount'].map(off),
            [fmt2(-cents(String(net))), fmt2(-cents(String(net + tax))), '0.00', half, half],
          );
          const shown = await screenGrid(page);
          for (const row of after.rows) {
            const figures = [row.totalValue, row.taxableValue, row.igstAmount, row.cgstAmount];
            assert(
              after.csv.split(/\r?\n/).some((l) => l.includes(figures.join(','))),
              `the csv has the line ${figures}`,
            );
          }
          assert.equal(shown.rows.length, after.rows.length, 'the screen shows every line');
          await ctx.shot(page, 'hsn-credit-note');
          return {
            observation: `a note of ${net} with tax ${tax}: HSN taxable ${off('taxableValue')}, CGST ${off('cgstAmount')}, SGST ${off('sgstAmount')}; the csv has the same lines`,
            expected: { taxable: -net, cgstAndSgst: 'half the tax each, off' },
            output: Buffer.from(after.csv),
          };
        } finally {
          await setType(type);
        }
      },
    ),
  ],
};
