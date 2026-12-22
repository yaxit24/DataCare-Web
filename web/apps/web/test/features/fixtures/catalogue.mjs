/**
 * Feature E2E sample-data catalogue.
 *
 * The base company is created by the real web provisioning routine (`seedCompany`, the same code a new company
 * gets from Admin → Provision Company), so every book, BOOK_DETL slot, system account, tax code and SRNO_MAST
 * counter the screens see is the one a real fresh company has. The packs below add only what a shop enters
 * itself (items, groups, parties, users, opening stock) plus the edge-case variants the matrices need.
 *
 * Packs follow docs/master-parity-plan-2026-09-29/04-verification-playbook.md §2 "Required fixture packs".
 * Rules:
 * - Fixtures seed masters and sentinels only. The voucher under test is always created through the screen, with one
 *   reviewed exception: a LEGACY voucher (see LEGACY_VOUCHERS below), for a shape the screen can no longer key.
 * - Values are deliberately non-default (touch 91.6, rate 6123.45, making 237.5) so a dropped field cannot
 *   pass by coincidence.
 * - A second tenant holds a same-numbered sentinel voucher so a cross-scope leak shows up as a changed row.
 */
import assert from 'node:assert/strict';
import { SECOND_TENANT, TENANT } from '../harness.mjs';

export const USERS = Object.freeze({
  admin: { user: 'e2eadmin', category: 'ADMIN' },
  clerk: { user: 'e2eclerk', category: 'USER' }, // may view/create/edit sales, may NOT delete
  printViewer: { user: 'e2eprint', category: 'USER' }, // may view Fine JV, Contra, Wh Sales, Wh Quotation, Sales Invoice, Purchase Invoice and Sales Return but may NOT print them
});

export const ITEMS = Object.freeze({
  gold: { code: 'GLD22', name: 'GOLD 22K ORNAMENT', type: 'G', group: 'E1' },
  silver: { code: 'SLV92', name: 'SILVER 925 ORNAMENT', type: 'S', group: 'E2' },
});

export const PARTIES = Object.freeze({
  local: { code: 'E2ELOC', name: 'E2E LOCAL CUSTOMER', gstType: 'L', pan: 'ABCDE1234F' },
  interState: { code: 'E2EINT', name: 'E2E INTERSTATE CUSTOMER', gstType: 'I', pan: 'PQRST6789K' },
  bank: { code: 'E2EBANK', name: 'E2E BANK A/C' },
});

/**
 * Legacy vouchers: the only vouchers a case may be given without creating them through the screen.
 *
 * A legacy voucher has a shape that earlier versions and API clients produced but the screen can no longer key, so no
 * browser-created scenario can reach it. Each entry says why. It is created by the product's own writer (`POST` of
 * the same route the screen uses, by `seedLegacyVoucher` in legacyVouchers.mjs), never by SQL, so its write set is
 * exactly what that writer produces. The case that uses one is limited to what an operator does with it on the screen:
 * reopen, look, edit, save. A new entry needs a reason that names the desktop rule and the web adaptation.
 */
export const LEGACY_VOUCHERS = Object.freeze({
  fineJvBothSides: {
    route: '/api/fine-jv',
    book: 'FJV',
    metal: 'G',
    reason:
      'Row 1 (net DR 60) against CR 100 and DR 40: later rows on both sides of row 1. The desktop grid can key it ' +
      '(CommPassAdd gives a new row the opposite of row 1 only when it is added, TR_CONTRA.cs:1526-1545), the web grid ' +
      "cannot, because changing row 1's side re-derives every later row (desktop-adaptations.md, Contra and Fine Jv). " +
      'Vouchers saved by earlier web versions and by the API have it, and the reopen must show them as the desktop does ' +
      '(TR_CONTRA.cs:2467, :2500-2513).',
    lines: Object.freeze([
      { crdr: 'DR', acCode: PARTIES.local.code, fine: 60, itDesc: 'NET' },
      { crdr: 'CR', acCode: PARTIES.interState.code, fine: 100 },
      { crdr: 'DR', acCode: PARTIES.bank.code, fine: 40 },
    ]),
  },
});

/** What the matrices may rely on; hashed into the run record's fixtureHash. */
export const FIXTURE_MANIFEST = Object.freeze({
  base: 'seedCompany(tenant, "01", { coName: "E2E Jeweller", lcCode: "01" }) — real web provisioning',
  years: ['current fiscal year (seedCompany)', '2024-2025 (historic)'],
  users: USERS,
  items: ITEMS,
  parties: PARTIES,
  groups: { E1: 'SALES/PURCHASE', E2: 'SLVSALE/SLVPURC' },
  openingStock: { [ITEMS.gold.code]: 500, [ITEMS.silver.code]: 2000 },
  sentinel: `${SECOND_TENANT}: same company code 01, SL book, voucher 00001`,
  legacyVouchers: Object.fromEntries(
    Object.entries(LEGACY_VOUCHERS).map(([name, v]) => [name, { book: v.book, lines: v.lines }]),
  ),
});

export async function seedCatalogue(stack, { password }) {
  const sql = (query, ...params) => stack.owner.$executeRawUnsafe(query, TENANT, ...params);
  const created = await stack.seedCompany(stack.runtime, TENANT, '01', {
    coName: 'E2E Jeweller',
    lcCode: '01',
  });
  assert(created, 'seedCompany must provision the base company');

  // G104 (WP-T3): seedCompany provisions the desktop template's tax and URD purchase books 041-044. With them a
  // Purchase screen offers five PURCHASE books and selects none, as CurBookHelp("PURCHASE") asks the desktop operator
  // to choose (DC_Main.cs:1495-1508). The matrices were measured on the one PR book, so the fixture company keeps the
  // four off; salesInvoiceLinkedOld switches 043 on around its cases. WP-FX15 adds the template's 035 to 039 and 049, off
  // here for the same reason.
  await sql(
    `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK" IN ('035','036','037','038','039','041','042','043','044','049')`,
  );

  // The installer CO_SET_NEW that seedCompany now copies (MS_YEAR.cs:1555-1592) has TOT_AMT_ROF 0 (whole-rupee bill
  // totals). The matrices' measured totals (65,517.27 ...) were taken with 2 decimals, so the fixture company keeps
  // 2 decimals on purpose by leaving the setting NULL, which the web rule reads as 2 dp. (The desktop does not read
  // a blank as 2: MS_OPNCOMP.cs:991 ToInteger.) settingsEffects sets it explicitly where it matters.
  await sql(`UPDATE "CO_SET_NEW" SET "TOT_AMT_ROF"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`);
  // Likewise the installer CO_SET (MS_YEAR.cs:1568: TAX_ROF 2, LBR_ROF 0, ITM_RATE_ROF 0, CASH_LIMIT 0, LBR_TYPE G): the matrices'
  // figures were measured with these blank (2 decimals throughout), so the fixture company leaves them blank on purpose.
  // CASH_LIMIT keeps the installer's 0, no limit: a Sales bill is refused for a party whose earlier cash is over the limit
  // even without cash on it (TR_SALE.cs:14811-14822), and the modules share one customer. A case about the limit sets it.
  await sql(
    `UPDATE "CO_SET" SET "TAX_ROF"=NULL,"LBR_ROF"=NULL,"ITM_RATE_ROF"=NULL,"LBR_TYPE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );
  // G201 (WP-C1G): seedCompany provisions the Lite Estimate 032 and Credit Note 346 beside the web's SL and SRT. With them
  // the Sales book box and the Sales Return original-bill box offer two books and preselect none (BookSelect takes a book
  // only when `preferred` matches or there is one; Sales passes "SAL"), as CurBookHelp asks the desktop operator to choose
  // (DC_Main.cs:1489-1545). The matrices were measured on the one SL and SRT book, so the fixture company keeps the two
  // new books off; the books module switches them on around its own cases (provisioning.lite-sales-books).
  await sql(
    `UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK" IN ('032','346')`,
  );

  // B247: seedCompany provisions the return book PRT with the desktop 048's BOOK_TYPE 'F' (no tax proposed, no GST
  // register). The purchase-return, report and refresh matrices were measured on a tax-invoice return book (GST 3%, the
  // tax leg 14, TAX_DATA, the PrRtnBillGst print), so the fixture company keeps PRT a 'T' book, as the desktop's Debit
  // Note 348; purchase-return.b247.provisioned-book-no-tax puts the provisioned 'F' back around its own case.
  await sql(
    `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='PRT'`,
  );

  // B234: seedCompany now copies the installer's column setup (COL_MAST, 371 rows, MS_YEAR.cs:1571-1572), which hides
  // Touch%, Fine, Lbr%, LCode ... on Tag Opening and BagWt, Ght%, GhtWt on Tag Cancel / Stock Adjust. The grid cases
  // were measured with every column showing (no setup), and each column-setup case writes the rows it tests, so the
  // fixture company starts with none; stock-adjust.b234.template-column-setup-backfill-hides-columns puts the installer's rows back for its case.
  await sql(`DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`);

  // F06: a historic year next to the current one, so year scoping is exercised.
  await sql(
    `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
     SELECT $1::text,'01','2024-2025','2024-04-01','2025-03-31'
      WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "CO_YEAR"='2024-2025')`,
  );

  // F02: item groups name both income and expense heads (GROUP_MAST.SALE_AC / PURC_AC).
  await sql(
    `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
     VALUES ($1,'01','E1','E2E GOLD','SALES','PURCHASE'),($1,'01','E2','E2E SILVER','SLVSALE','SLVPURC')`,
  );
  // B236: with a unit, as every item of the desktop's template company has one (ITEM_MAST.json), so Item master opens
  // on GMS (MS_ITEM.cs:2861, :3631-3649).
  for (const item of Object.values(ITEMS))
    await sql(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","UNIT_NAME") VALUES ($1,'01',$2,$3,$4,$5,'GMS')`,
      item.code,
      item.name,
      item.type,
      item.group,
    );

  // F04: a local and an inter-state customer (CGST+SGST vs IGST), and a bank account for electronic tender.
  for (const party of [PARTIES.local, PARTIES.interState])
    await sql(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE","AC_PANNO")
       VALUES ($1,'01','01',$2,$3,'10',$4,$5)`,
      party.code,
      party.name,
      party.gstType,
      party.pan,
    );
  await sql(
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01',$2,$3,'02')`,
    PARTIES.bank.code,
    PARTIES.bank.name,
  );

  // F05: opening loose stock so a sale does not depend on the negative-stock setting.
  for (const [itCode, weight] of Object.entries(FIXTURE_MANIFEST.openingStock))
    await sql(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","IT_CODE","ITM_SIGN","ITM_GWT","ITM_NWT","TAG_NO")
       VALUES ($1,'01','01','2024-2025','OPN','00001','2024-04-01',$2,'+',$3,$3,'N')`,
      itCode,
      weight,
    );

  // Users: an admin and a restricted clerk without the delete right on Sales Invoice.
  const hash = await stack.hashPassword(password);
  for (const { user, category } of Object.values(USERS))
    await sql(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,$4,'Y','Y','Y','N')`,
      user,
      hash,
      category,
    );
  await sql(
    `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
     VALUES ($1,'01','01',$2,'Sales','Sales Invoice','Y','Y','N','Y'),
            ($1,'01','01',$3,'Cash / Bank','Fine JV (metal transfer)','Y','Y','N','N'),
            ($1,'01','01',$3,'Cash / Bank','Contra','Y','Y','N','N'),
            ($1,'01','01',$3,'Transaction','Wh Sales','Y','Y','N','N'),
            ($1,'01','01',$3,'Sales','Sales Invoice','Y','Y','N','N'),
            ($1,'01','01',$3,'Purchase','Purchase Invoice','Y','Y','N','N'),
            ($1,'01','01',$3,'Sales','Sales Return','Y','Y','N','N'),
            ($1,'01','01',$3,'Transaction','Wh Quotation','Y','Y','N','N')`,
    USERS.clerk.user,
    USERS.printViewer.user,
  );

  // F01: a sentinel tenant with the same company/book/voucher number. It must never change.
  await stack.seedCompany(stack.runtime, SECOND_TENANT, '01', {
    coName: 'Sentinel Jeweller',
    lcCode: '01',
  });
  await stack.owner.$executeRawUnsafe(
    `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","AC_NAME","NET_AMT","TOT_AMT")
     VALUES ($1,'01','01','2024-2025','SL','00001','2024-06-01','WALKIN','SENTINEL',111,111)`,
    SECOND_TENANT,
  );
}

/** The sentinel row; a case compares it before and after to prove no cross-tenant write. */
export async function sentinelSnapshot(owner) {
  return owner.$queryRawUnsafe(
    `SELECT "VCH_NO","AC_NAME","NET_AMT"::float AS net,"TOT_AMT"::float AS tot FROM "SL_DATA" WHERE tenant_id=$1`,
    SECOND_TENANT,
  );
}
