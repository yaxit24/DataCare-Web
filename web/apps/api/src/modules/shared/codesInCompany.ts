import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * B359: an entry can wait on the screen while another user deletes its party or item. A save that posts to a code no
 * longer in the master leaves a voucher no report can name, so the save is refused before anything is written. The desktop
 * saves it (TR_CASH.cs:2995-3069 looks no party up); Contra already refused (finance/contra.ts). A code the voucher was
 * saved with is `kept`: an old or imported voucher whose party has gone stays open to edit.
 *
 * The rows found are held (FOR KEY SHARE) to the end of the save, so a delete at the same moment waits for it and then
 * counts the new voucher; a save that comes after the delete waits for that and is refused. The delete's side is `lockCodeTx`.
 */
const MASTERS = {
  Account: { table: 'AC_MAST', column: 'AC_CODE' },
  Item: { table: 'ITEM_MAST', column: 'IT_CODE' },
} as const;

export type CodeKind = keyof typeof MASTERS;

export const notInCompanyMessage = (kind: CodeKind, code: string): string =>
  `${kind} code ${code} is not in this company`;

const clean = (codes: readonly unknown[]): string[] => [
  ...new Set(codes.map((code) => String(code ?? '').trim()).filter(Boolean)),
];

/** The refusal for the first code that is not in the company's master, or undefined when all are there. */
export async function codeNotInCompanyTx(
  tx: any,
  scope: VoucherScope,
  kind: CodeKind,
  codes: readonly unknown[],
  kept: readonly unknown[] = [],
): Promise<string | undefined> {
  const known = new Set(clean(kept));
  const wanted = clean(codes).filter((code) => !known.has(code));
  if (!wanted.length) return undefined;
  const { table, column } = MASTERS[kind];
  const missing = () => wanted.filter((code) => !known.has(code));
  // Twice: Party Master saves a party as delete and insert, so a read that waited for it finds the old row gone and does
  // not see the new one; the next statement does.
  for (let reads = 0; reads < 2 && missing().length; reads++) {
    const found: Array<{ code: string }> = await tx.$queryRawUnsafe(
      `SELECT btrim("${column}"::text) AS code FROM "${table}"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("${column}"::text)=ANY($3::text[])
        ORDER BY "${column}" FOR KEY SHARE`,
      scope.tenantId,
      scope.coCode,
      missing(),
    );
    for (const row of found) known.add(row.code);
  }
  const [first] = missing();
  return first && notInCompanyMessage(kind, first);
}

/** A master's delete takes the code's rows first, before it counts the vouchers that use the code (see above). */
export async function lockCodeTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
  kind: CodeKind,
  code: string,
): Promise<void> {
  const { table, column } = MASTERS[kind];
  await tx.$queryRawUnsafe(
    `SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "${column}"=$3 ORDER BY "${column}" FOR UPDATE`,
    scope.tenantId,
    scope.coCode,
    code,
  );
}

/**
 * The vouchers that may have no ledger or stock row, which is all the desktop's delete looks for (MS_ACCT.cs:7983-7989,
 * MS_ITEM.cs:3316-3322): goods out on approval, an order without an advance, a payment saved in PAY_DATA. Every voucher header
 * of Lite that stores a party is counted, so none depends on what its form posts. '00000' is a carried opening, not a voucher.
 */
const VOUCHERS = {
  Account: [
    ...['CASH_DATA', 'PAY_DATA', 'CONTRA_DATA', 'FINE_DATA', 'SL_DATA', 'PR_DATA', 'KR_DATA'],
    ...['RATE_CUT_DATA', 'SL_ORD_DATA', 'SL_ORD_ADJ', 'APR_DATA', 'BAR_DATA'],
  ],
  Item: ['RATE_CUT_ISU', 'RATE_CUT_REC', 'SL_ORD_DETL'],
} as const;

/** Whether one of those vouchers holds the code. A party is counted in its location, an item in the company. */
export async function codeOnVoucherTx(
  tx: any,
  scope: { tenantId: string; coCode: string; lcCode?: string },
  kind: CodeKind,
  code: string,
): Promise<boolean> {
  const { column } = MASTERS[kind];
  const place = kind === 'Account' ? ' AND "LC_CODE"=$4' : '';
  const rows: unknown[] = await tx.$queryRawUnsafe(
    VOUCHERS[kind]
      .map(
        (table) =>
          `(SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "${column}"=$3${place} AND "VCH_NO"<>'00000' LIMIT 1)`,
      )
      .join(' UNION ALL '),
    scope.tenantId,
    scope.coCode,
    code,
    ...(kind === 'Account' ? [scope.lcCode] : []),
  );
  return rows.length > 0;
}

/** The codes a saved voucher holds in one column of its tables: what an edit may keep. */
export async function savedCodesTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
  column: 'AC_CODE' | 'IT_CODE',
  tables: ReadonlyArray<
    'CASH_DATA' | 'PAY_DATA' | 'RATE_CUT_DATA' | 'RATE_CUT_ISU' | 'RATE_CUT_REC'
  >,
): Promise<string[]> {
  const codes: string[] = [];
  for (const table of tables) {
    const rows: Array<{ code: string }> = await tx.$queryRawUnsafe(
      `SELECT DISTINCT btrim("${column}"::text) AS code FROM "${table}"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
          AND "${column}" IS NOT NULL`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    codes.push(...rows.map((row) => row.code));
  }
  return codes;
}
