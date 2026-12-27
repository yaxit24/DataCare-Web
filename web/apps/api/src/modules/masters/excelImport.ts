import { desktopRoleAccountTx } from './builtInAccounts.js';
import { insertRowTx } from '../posting/posting.js';
import { ExcelReadValidationError, readExcelTable } from '../shared/excelSheet.js';
import { withTxBudget } from '../shared/txBudget.js';
import { addressLockTx, nextAddressCodeTx, type AddressScope } from './addressMaster.js';
import { groupLockTx } from './groupMaster.js';
import {
  locationCodesTx,
  nextPartyCode,
  partyLockTx,
  partyRulesTx,
  type PartyScope,
} from './partyMaster.js';
import { productLockTx } from './productMaster.js';

/**
 * The hidden Exel Import buttons of the Address (MS_ADD_MAST.cs:4628-4660), Party (MS_ACCT.cs:8628-8976) and Item
 * (MS_ITEM.cs:3862-3909) masters. The first row of the sheet is the header (HDR=YES). Every import is one transaction:
 * the desktop writes row by row and stops with a half-written sheet at the first error.
 *
 * Codes: the desktop puts the location's prefix before Format(Val(code) + 1), and Val still holds the prefix, so its
 * second code is one digit too long (MS_ADD_MAST.cs:4650, MS_ACCT.cs: `Mid(MLc_code,2,1) + Format(Val(text2)+1,...)`).
 * Here every row takes the code the empty form would offer next. A product number that is in use is passed over, where the
 * desktop stops with the database's error.
 */
const cut = (cells: string[], column: number, length: number): string =>
  (cells[column] ?? '').slice(0, length);
/** UCase(Mid(cell, 1, n)): cut first, then capitals, and cut again where a capital is longer (ß). */
const capitals = (cells: string[], column: number, length: number): string =>
  cut(cells, column, length).toUpperCase().slice(0, length);

function sheetRows(bytes: Uint8Array, columns: number, needed: string): string[][] {
  const { header, rows } = readExcelTable(bytes);
  if (header.length < columns)
    throw new ExcelReadValidationError(`The first sheet of the Excel file needs ${needed}.`);
  return rows;
}

/**
 * Name and mobile. The desktop's loop starts at 1 although the driver has taken the header away, so the first address of
 * every sheet is lost without a word (:4647); here it is imported too. A row with neither name nor mobile is passed over.
 */
export async function importAddresses(
  prisma: any,
  scope: AddressScope,
  bytes: Uint8Array,
): Promise<{ added: number }> {
  const rows = sheetRows(bytes, 2, 'two columns: the name and the mobile number').filter(
    ([name, mobile]) => name?.trim() || mobile?.trim(),
  );
  return withTxBudget(prisma, scope.tenantId, 'heavy', async (tx: any) => {
    await addressLockTx(tx, scope);
    const first = await nextAddressCodeTx(tx, scope);
    const start = Number(first.slice(scope.lcCode.length));
    if (start + rows.length - 1 > 9999)
      throw new ExcelReadValidationError(
        `The location has no room for ${rows.length} more addresses; nothing was imported.`,
      );
    for (const [i, cells] of rows.entries())
      await insertRowTx(tx, 'ADD_MAST', scope.tenantId, {
        CO_CODE: scope.coCode,
        AC_CODE: `${scope.lcCode}${String(start + i).padStart(4, '0')}`,
        LC_CODE: scope.lcCode,
        AC_NAME: capitals(cells, 0, 50),
        AC_MOBILE: cut(cells, 1, 10),
        AC_GR: 'ALL',
      });
    return { added: rows.length };
  });
}

/**
 * Name, mobile, three address lines, state, city and pin. A row without a mobile and a name the company has are passed
 * over; columns the sheet does not have stay blank (On Error Resume Next).
 */
export async function importParties(
  prisma: any,
  scope: PartyScope,
  user: string,
  bytes: Uint8Array,
): Promise<{ added: number }> {
  const rows = sheetRows(bytes, 1, 'a name column');
  return withTxBudget(prisma, scope.tenantId, 'heavy', async (tx: any) => {
    const { tenantId, coCode, lcCode } = scope;
    await partyLockTx(tx, scope);
    const rules = await partyRulesTx(tx, scope);
    const codes = await locationCodesTx(tx, scope);
    const taken = new Set(codes);
    const stored: { n: string | null }[] = await tx.$queryRawUnsafe(
      `SELECT "AC_NAME" n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      tenantId,
      coCode,
    );
    // SQL Server compares without case and without trailing blanks.
    const key = (name: string | null) =>
      String(name ?? '')
        .toUpperCase()
        .trimEnd();
    const names = new Set(stored.map((r) => key(r.n)));
    /** tAcCode, the code the form offered, is every party's khata number (:8782 text3). */
    const offered = nextPartyCode(codes, rules);
    let added = 0;
    let last = '';
    for (const cells of rows) {
      const name = capitals(cells, 0, 50);
      if (!cells[1] || names.has(key(name))) continue;
      // After the first, the code before is the highest of its series.
      const code = nextPartyCode(last ? [last] : codes, rules);
      if (taken.has(code) || code.length > 8)
        throw new ExcelReadValidationError(
          `No free account code was found after ${added} parties; nothing was imported.`,
        );
      await insertRowTx(tx, 'AC_MAST', tenantId, {
        CO_CODE: coCode,
        AC_CODE: code,
        LC_CODE: lcCode,
        AC_NAME: name,
        AC_SHORT: '',
        AC_MAIN_GR: '2',
        AC_GR: '20',
        AC_PERSON: '',
        AC_ADD1: capitals(cells, 2, 50),
        AC_ADD2: capitals(cells, 3, 50),
        AC_ADD3: capitals(cells, 4, 50),
        AC_COUNTRY: 'INDIA',
        AC_STATE: capitals(cells, 5, 30),
        AC_DISTRICT: '',
        AC_CITY: capitals(cells, 6, 30),
        AC_AREA: '',
        AC_PIN: capitals(cells, 7, 8),
        AC_PHONE: '',
        AC_PHONE2: '',
        AC_MOBILE: cut(cells, 1, 12),
        AC_MOBILE2: '',
        AC_EMAIL: '',
        AC_GSTNO: '',
        AC_GST_TYPE: 'L',
        AC_PANNO: '',
        AC_REF_CODE: '',
        AC_KHATA_NO: offered,
        AC_CR_DAYS: 0,
        AC_INT_PRC: 0,
        DPC_PRC: 0,
        BANK_NAME: '',
        BANK_AREA: '',
        BANK_AC_NO: '',
        BANK_RTGS_NO: '',
        BANK_DETL: '',
        AC_TYPE: '',
        DATA_TRFR: 'N',
        MAIN_USER: user,
        VISIT_TRAN: '',
        APP_TRFR: 'N',
        AC_REF_NAME: '',
        AC_ADHAR_NO: '',
        // The desktop table's defaults for the columns the INSERT does not name.
        DEFAULTER_AC: 'N',
        AMT_LIMIT: 0,
        GOLD_LIMIT: 0,
        SILVER_LIMIT: 0,
        WITH_TDS_TAX: 'N',
      });
      names.add(key(name));
      taken.add(code);
      last = code;
      added++;
    }
    return { added };
  });
}

/** Products from the first column and item groups from the first three letters of the second. It makes no items. */
export async function importProductsAndGroups(
  prisma: any,
  scope: { tenantId: string; coCode: string },
  bytes: Uint8Array,
): Promise<{ products: number; groups: number }> {
  const rows = sheetRows(bytes, 2, 'two columns: the product and the item group');
  return withTxBudget(prisma, scope.tenantId, 'heavy', async (tx: any) => {
    const { tenantId, coCode } = scope;
    await productLockTx(tx, scope);
    await groupLockTx(tx, scope);
    const key = (v: string | null) =>
      String(v ?? '')
        .toUpperCase()
        .trimEnd();
    const products: { c: string | null; n: string | null }[] = await tx.$queryRawUnsafe(
      `SELECT "PR_CODE" c,"PR_NAME" n FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      tenantId,
      coCode,
    );
    const groups: { c: string | null }[] = await tx.$queryRawUnsafe(
      `SELECT "GR_CODE" c FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      tenantId,
      coCode,
    );
    const productCodes = new Set(products.map((p) => key(p.c)));
    const productNames = new Set(products.map((p) => key(p.n)));
    const groupCodes = new Set(groups.map((g) => key(g.c)));
    const made = { products: 0, groups: 0 };
    const silverSale = await desktopRoleAccountTx(tx, scope, '00004');
    const silverPurchase = await desktopRoleAccountTx(tx, scope, '00009');
    let number = 0;
    for (const cells of rows) {
      const name = capitals(cells, 0, 40);
      if (key(name) && !productNames.has(key(name))) {
        do number++;
        while (productCodes.has(String(number).padStart(2, '0')));
        if (number > 99)
          throw new ExcelReadValidationError(
            'The product numbers 01 to 99 are used up; nothing was imported.',
          );
        await insertRowTx(tx, 'PRODUCT_MAST', tenantId, {
          CO_CODE: coCode,
          PR_CODE: String(number).padStart(2, '0'),
          PR_NAME: name,
          MAIN_USER: 'ABC',
          DATA_TRFR: 'N',
        });
        productNames.add(key(name));
        made.products++;
      }
      const group = capitals(cells, 1, 3);
      if (!key(group) || groupCodes.has(key(group))) continue;
      await insertRowTx(tx, 'GROUP_MAST', tenantId, {
        CO_CODE: coCode,
        GR_CODE: group,
        GR_NAME: `${group} Silver Item`,
        GR_TYPE: 'S',
        TRAD_TYPE: 'SL',
        GR_TOUCH: 0,
        GR_PURC_TOUCH: 0,
        MELTING_PRC: 0,
        GR_RATE: 0,
        WEST_PRC: 0,
        SALE_AC: silverSale,
        PURC_AC: silverPurchase,
        HSN_CODE: '7113',
        MAIN_USER: 'ABC',
        TAX_PRC: 0,
        AVG_TOUCH: 0,
        AVG_FINE: 0,
        AVG_NWT: 0,
        DAY_OP_PCS: 0,
        DAY_OP_WT: 0,
        DAY_CL_PCS: 0,
        DAY_CL_WT: 0,
        RATE_DISPLAY: 'N',
        DATA_TRFR: 'N',
        OP_TOUCH: 0,
        OP_FINE: 0,
      });
      groupCodes.add(key(group));
      made.groups++;
    }
    return made;
  });
}
