import { companyLimitRefusal, isEditionCode } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { requiredVersion, versionOf } from '../vouchers/version.js';
import { CLONE_TEMPLATE_CO_CODE, cloneCompanyTx } from './companyClone.js';
import { mendTemplateGoldLinksTx } from './companyGoldLinks.js';
import { provisionCompanyTx } from '../ops/seedCompany.js';
import { resolveYearDates } from './year.js';

// MS_COMPANY.cs:5882-5980 and :6074-6189. Hidden integration credentials are deliberately not exposed.
export const COMPANY_FIELDS: Record<string, number> = {
  CO_CODE: 2,
  CO_NAME: 50,
  CO_ADD1: 50,
  CO_ADD2: 50,
  CO_ADD3: 50,
  CO_COUNTRY: 25,
  CO_STATE_CODE: 2,
  CO_STATE: 25,
  CO_CITY: 25,
  CO_PIN: 10,
  CO_PHONE: 15,
  CO_PHONE2: 15,
  CO_MOBILE: 15,
  CO_MOBILE2: 15,
  CO_MAIL: 50,
  CO_JUD: 30,
  CO_CSTNO: 30,
  CO_GST_NO: 15,
  CO_PAN_NO: 30,
  DHIRAN_NO: 30,
  BANK_NAME: 50,
  BANK_AREA: 40,
  BANK_AC_NO: 30,
  BANK_RTGS_NO: 30,
  CO_TYPE: 1,
  REP_ADD_TYPE: 1,
  WORK_TYPE: 1,
  METAL_TYPE: 1,
};
export class CompanyIdentityError extends Error {
  constructor(
    message: string,
    public statusCode = 400,
  ) {
    super(message);
  }
}
export function normalizeCompanyIdentity(input: Record<string, unknown>) {
  const row: Record<string, string> = {};
  for (const [key, max] of Object.entries(COMPANY_FIELDS)) {
    let value = String(input[key] ?? '')
      .trim()
      .toUpperCase();
    if (key === 'CO_STATE') value = value.slice(0, 25); // desktop Strings.Mid
    if (value.length > max) throw new CompanyIdentityError(`${key} is at most ${max} characters`);
    row[key] = value;
  }
  if (!row.CO_CODE || !row.CO_NAME) throw new CompanyIdentityError('Enter Company Detail');
  for (const [key, choices] of Object.entries({
    REP_ADD_TYPE: 'CLB',
    WORK_TYPE: 'RW',
    METAL_TYPE: 'GSO',
  })) {
    row[key] ||= choices[0]!;
    if (!choices.includes(row[key]!)) throw new CompanyIdentityError(`Invalid ${key}`);
  }
  return row;
}
const lock = (tx: any, tenant: string) =>
  tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', `company-identity:${tenant}`);
const columns = Object.keys(COMPANY_FIELDS)
  .map((k) => `"${k}"`)
  .join(',');
async function readTx(tx: any, tenant: string, code: string) {
  const [row] = await tx.$queryRawUnsafe(
    `SELECT ${columns} FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND deleted_at IS NULL`,
    tenant,
    code,
  );
  return row ? { ...row, version: versionOf(row) } : null;
}
/**
 * CLEAR_DATA's Co Code (MS_COMPANY.cs:5691-5699 of the unified NextDm copy): the highest CO_MAST code plus one, "01" when
 * there is none. Every row counts, a deleted one too: D38 keeps it 30 days, its code stays taken until the purge, and the
 * save refuses a taken code (MS_COMPANY.cs:5877-5897).
 */
export function nextCompanyCode(prisma: any, tenant: string) {
  return withTxBudget(prisma, tenant, 'read', async (tx: any) => {
    const [{ top }] = await tx.$queryRawUnsafe(
      `SELECT max(CASE WHEN btrim("CO_CODE") ~ '^[0-9]+$' THEN btrim("CO_CODE")::int END) top
         FROM "CO_MAST" WHERE tenant_id=$1`,
      tenant,
    );
    return { code: String(Number(top ?? 0) + 1).padStart(2, '0') };
  });
}
export function getCompanyIdentity(prisma: any, tenant: string, code: string) {
  return withTxBudget(prisma, tenant, 'read', (tx) => readTx(tx, tenant, code));
}
/**
 * O5: the copy of MS_YEAR.cs:1511-1553 takes the location, books, slots and parties from LC_CODE '00', the installer's. A
 * shop made on the web keeps them under its own location (seedCompany.ts, '01'), so there the copy takes that one: without
 * it the new company had no location, no books and no party, and could not save a bill. Null for a shop moved with its
 * database, which has the '00' rows and is copied as the desktop copies.
 */
async function webShopLocationTx(tx: any, tenant: string): Promise<string | null> {
  const places: Array<{ LC_CODE: string }> = await tx.$queryRawUnsafe(
    `SELECT "LC_CODE" FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND coalesce("LC_CODE",'')<>''
      ORDER BY "LC_CODE"`,
    tenant,
    CLONE_TEMPLATE_CO_CODE,
  );
  if (places.some((place) => place.LC_CODE === '00')) return null;
  return places[0]?.LC_CODE ?? '01';
}
/**
 * The new company of such a shop stands at that location, and gets what a company provisioned there has and the copy does
 * not bring (the program's own accounts, 00003 / 00008 among them, books it lacks, the serial row); what the copy wrote stays.
 */
async function provisionWebShopCompanyTx(tx: any, tenant: string, code: string, lcCode: string) {
  await tx.$executeRawUnsafe(
    'UPDATE "CO_MAST" SET "LC_CODE"=$3 WHERE tenant_id=$1 AND "CO_CODE"=$2',
    tenant,
    code,
    lcCode,
  );
  await provisionCompanyTx(tx, tenant, code, { lcCode });
}
/**
 * The repair B376, for a new company copied from 01 with no old company chosen (MS_YEAR.cs:1557-1591): the gold links the
 * installer's template has on 00003 / 00008 and the copy brought as the web's old default SALES / PURCHASE take the
 * template's account (companyGoldLinks.ts); and the location the copy brought without its branch account (MS_YEAR copies
 * LOCT_MAST without AC_CODE, companyClone.ts) takes 01's, else the BRANCH account provisioning gives a location.
 */
async function mendNewWebShopCompanyTx(tx: any, tenant: string, code: string, lcCode: string) {
  await mendTemplateGoldLinksTx(tx, tenant, code);
  await tx.$executeRawUnsafe(
    `UPDATE "LOCT_MAST" l SET "AC_CODE"=coalesce((SELECT nullif(btrim(s."AC_CODE"),'') FROM "LOCT_MAST" s
        WHERE s.tenant_id=$1 AND s."CO_CODE"=$4 AND s."LC_CODE"=$3 ORDER BY s.row_id LIMIT 1),'BRANCH')
      WHERE l.tenant_id=$1 AND l."CO_CODE"=$2 AND l."LC_CODE"=$3 AND coalesce(btrim(l."AC_CODE"),'')=''`,
    tenant,
    code,
    lcCode,
    CLONE_TEMPLATE_CO_CODE,
  );
}
export function saveCompanyIdentity(
  prisma: any,
  tenant: string,
  user: string,
  input: Record<string, any>,
  edit: boolean,
  edition?: string,
) {
  return withTxBudget(prisma, tenant, 'heavy', (tx: any) =>
    saveCompanyIdentityTx(tx, tenant, user, input, edit, edition),
  );
}
/** saveCompanyIdentity inside a caller's transaction (the sign-up of a shop, platform/signUp.ts). */
export async function saveCompanyIdentityTx(
  tx: any,
  tenant: string,
  user: string,
  input: Record<string, any>,
  edit: boolean,
  edition?: string,
) {
  await lock(tx, tenant);
  // MS_COMPANY.cs:6059-6067 (Basic, before the blank check at :6069-6072) with the limit of each edition
  // (core COMPANY_LIMIT). The desktop refuses any code but 01 in Lite (:6054-6057); the owner allowed more
  // than one in Lite (owner decision, 31 Dec, O5), for now without a limit.
  if (!edit && isEditionCode(edition)) {
    const [{ n }] = await tx.$queryRawUnsafe(
      'SELECT count(*)::int n FROM "CO_MAST" WHERE tenant_id=$1 AND deleted_at IS NULL',
      tenant,
    );
    const refusal = companyLimitRefusal(edition, n);
    if (refusal) throw new CompanyIdentityError(refusal);
  }
  const row = normalizeCompanyIdentity(input);
  const current = await readTx(tx, tenant, row.CO_CODE!);
  if (edit) {
    if (!current || requiredVersion(input.expectedVersion) !== current.version)
      throw new CompanyIdentityError(
        'Company changed. Open it again before saving or deleting.',
        409,
      );
  } else {
    const existing = await tx.$queryRawUnsafe(
      'SELECT "CO_NAME" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2',
      tenant,
      row.CO_CODE,
    );
    if (existing.length)
      throw new CompanyIdentityError(
        `This Company Code already Exist in  '${existing[0].CO_NAME}'  Company Name...Please Change Company Code...`,
        409,
      );
  }
  const duplicateName = await tx.$queryRawUnsafe(
    'SELECT "CO_CODE" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"<>$2 AND upper("CO_NAME")=$3 AND deleted_at IS NULL',
    tenant,
    row.CO_CODE,
    row.CO_NAME,
  );
  if (duplicateName.length)
    throw new CompanyIdentityError(
      `This Company Name already Exist in  '${duplicateName[0].CO_CODE}'  Company Code...Please Change Company Name...`,
      409,
    );
  const keys = Object.keys(row);
  if (edit) {
    await tx.$executeRawUnsafe(
      `UPDATE "CO_MAST" SET ${keys
        .filter((k) => k !== 'CO_CODE')
        .map((k, i) => `"${k}"=$${i + 3}`)
        .join(',')} WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      tenant,
      row.CO_CODE,
      ...keys
        .filter((k) => k !== 'CO_CODE')
        .map((k) => (row[k] === normalizeCompanyIdentity(current)[k] ? current[k] : row[k])),
    );
  } else {
    const dates = resolveYearDates(input.firstYear ?? {});
    await tx.$executeRawUnsafe(
      `INSERT INTO "CO_MAST"(tenant_id,${columns},"LC_CODE","MAIN_USER") VALUES ($1,${keys.map((_, i) => `$${i + 2}`).join(',')},'00',$${keys.length + 2})`,
      tenant,
      ...keys.map((k) => row[k]),
      user,
    );
    const source = String(input.sourceCoCode || '01');
    const webLocation = await webShopLocationTx(tx, tenant);
    if (source !== row.CO_CODE) {
      if (!(await readTx(tx, tenant, source)))
        throw new CompanyIdentityError('Source company is unavailable');
      await cloneCompanyTx(tx, tenant, row.CO_CODE!, {
        sourceCoCode: source,
        desktopDefaults: !input.sourceCoCode,
        importAllParties: input.importAllParties !== false,
        ...(webLocation ? { location: webLocation } : {}),
      });
    }
    await tx.$executeRawUnsafe(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE","YEAR_MONTH","OLD_METHOD","MAIN_USER") VALUES ($1,$2,$3,$4,$5::date,$6,'Y',$7)`,
      tenant,
      row.CO_CODE,
      input.firstYear.coYear,
      dates.opDate,
      dates.clDate,
      dates.yearMonth,
      user,
    );
    if (webLocation) {
      await provisionWebShopCompanyTx(tx, tenant, row.CO_CODE!, webLocation);
      // The repair B376: 01's rows came across as they are; only the gold links still on the web's old default are mended.
      if (!input.sourceCoCode && source !== row.CO_CODE)
        await mendNewWebShopCompanyTx(tx, tenant, row.CO_CODE!, webLocation);
    }
  }
  // MS_COMPANY.cs:6183-6191: A/B companies use transfer books; only the
  // OPBL_TRFR_BTN=N branch clears reset flags for the desktop book families.
  if (row.CO_TYPE === 'A' || row.CO_TYPE === 'B') {
    await tx.$executeRawUnsafe(
      `UPDATE "BOOK_DATA" SET "TRFR_BOOK"='Y', "RESET_BOOK"=CASE
         WHEN ("MAIN_BOOK" IN ('000','015') OR "BOOK_TYPE"='T') AND EXISTS (
           SELECT 1 FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "OPBL_TRFR_BTN"='N'
         ) THEN 'N' ELSE "RESET_BOOK" END
       WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      tenant,
      row.CO_CODE,
    );
  }
  return readTx(tx, tenant, row.CO_CODE!);
}
/**
 * BtnPrint_Click (MS_COMPANY.cs:6776-6790) prints Company.RPT for {CO_MAST.CO_CODE} = the logged-in company
 * (DC_Main.MCo_code), not the company shown in the form. The layout (rpt_xml/Company.xml:88-250) shows code, name,
 * address 1, address 2, state and city.
 */
export function companyPrintRows(prisma: any, tenant: string, code: string) {
  return withTxBudget(prisma, tenant, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT "CO_CODE","CO_NAME","CO_ADD1","CO_ADD2","CO_STATE","CO_CITY" FROM "CO_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND deleted_at IS NULL ORDER BY "CO_CODE"`,
      tenant,
      code,
    ),
  );
}
export function deleteCompanyIdentity(
  prisma: any,
  tenant: string,
  code: string,
  version: unknown,
  openCoCode?: string,
) {
  if (code === '01') throw new CompanyIdentityError('You cant Delete Defoult company...');
  if (!code) throw new CompanyIdentityError('Please Select Company Code For Delete.');
  // D38: the company of the current session is not deleted; the session would stand on a company that is gone. The
  // desktop deletes from the company that is open (MS_COMPANY.cs:6104-6125) without asking.
  if (openCoCode && code === openCoCode)
    throw new CompanyIdentityError(
      'You cant Delete the company that is open. Open another company first.',
    );
  return withTxBudget(prisma, tenant, 'voucher', async (tx: any) => {
    await lock(tx, tenant);
    const current = await readTx(tx, tenant, code);
    if (!current || requiredVersion(version) !== current.version)
      throw new CompanyIdentityError(
        'Company changed. Open it again before saving or deleting.',
        409,
      );
    await tx.$executeRawUnsafe(
      'UPDATE "CO_MAST" SET deleted_at=clock_timestamp() WHERE tenant_id=$1 AND "CO_CODE"=$2',
      tenant,
      code,
    );
    return { message: 'Delete Success.' };
  });
}
