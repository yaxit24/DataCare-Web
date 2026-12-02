/**
 * Evidence checks shared by the Data Refresh > Account families whose writers number their ledger legs positionally
 * (Purchase Return, Sales Return). Pure: they read the voucher's stored rows and the rows its writer's builders would
 * post, and say when the stored rows cannot be re-derived without guessing (docs/handbook/web/data-refresh.md).
 */

type Row = Record<string, unknown>;
const text = (v: unknown) => String(v ?? '').trim();
/** Text equal after trimming, or the same number (a stored numeric reads back as `1.50`, a built one as 1.5). */
const same = (a: unknown, b: unknown): boolean => {
  const x = text(a),
    y = text(b);
  if (x === y) return true;
  return x !== '' && y !== '' && Number.isFinite(Number(x)) && Number(x) === Number(y);
};

/**
 * The web return writers post their AC_DATA legs without a leg type, so `materializeVoucherRowsListTx` numbers them
 * 51, 52, ... after the voucher key (posting.ts, the reserved 50+ band, `50 + position` with no upper limit, so a
 * return with many legs reaches 100 and beyond). A stored key in any other shape was written
 * by something else: the desktop's own builders (Purc_Rtn_Ledr keys 01-27, SaleReturn_Ledr keys `01`+STR(SR_NO), ...)
 * or an older web writer. Those vouchers are reported, never re-posted into the web layout.
 */
export function positionalLedgerShape(rows: Row[], prefix: string): boolean {
  return rows.every((row) => {
    const key = String(row.LEDR_KEY ?? '').trimEnd();
    if (!key.startsWith(prefix)) return false;
    const tail = key.slice(prefix.length);
    return /^(5[1-9]|[6-9]\d|[1-9]\d{2,})$/.test(tail);
  });
}

/**
 * Accounts and layout columns on rows the stored and expected postings share by key. A difference there may be a
 * setting changed since the save (a group's PURC_AC / SALE_AC, a tax account, an item's metal or name) or tampering;
 * the stored rows cannot tell which, so the voucher is unverified rather than re-posted to today's account. Positional
 * AC_DATA keys line up only when both sides have the same keys (a lost leg shifts nothing on the stored side but
 * changes which leg a key names on the expected side), so AC_DATA is compared only then; a lost or extra leg is a
 * plain difference the check reports.
 */
export function configurationDrift(
  stored: Map<string, Row[]>,
  expected: Map<string, Row[]>,
): string | null {
  const columns: Record<string, string[]> = {
    AC_DATA: ['AC_CODE', 'LD_CODE', 'BOOK_NAME', 'VCH_TYPE'],
    ROJ_MEL_DATA: ['AC_CODE', 'LD_CODE', 'BOOK_NAME', 'VCH_TYPE', 'IT_TYPE', 'IT_DESC'],
    TAX_DATA: ['TAX_TYPE', 'TAX_PRC', 'BOOK_NAME'],
  };
  for (const [table, cols] of Object.entries(columns)) {
    const keyCol = table === 'TAX_DATA' ? 'SR_NO' : 'LEDR_KEY';
    const have = stored.get(table) ?? [];
    const want = expected.get(table) ?? [];
    if (table === 'AC_DATA') {
      const keys = (rows: Row[]) =>
        rows
          .map((r) => text(r[keyCol]))
          .sort()
          .join('|');
      if (keys(have) !== keys(want)) continue;
    }
    for (const row of have) {
      const match = want.find((w) => text(w[keyCol]) === text(row[keyCol]));
      if (!match) continue;
      if (cols.some((c) => match[c] != null && !same(match[c], row[c])))
        return `configuration drift or ambiguous account/layout evidence in ${table}`;
    }
  }
  return null;
}
