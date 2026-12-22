import { CASH_BANK_FORMS, cashBankForms, type CashBankKind } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { booksOfRequest } from '../auth/bookDataType.js';

/** The two route families of TR_CASH; everything else keeps the form of its policy. */
const KIND_OF_PATH: ReadonlyArray<readonly [RegExp, CashBankKind]> = [
  [/^\/receipts(?!\/batch)(\/|$)/, 'receipt'],
  [/^\/payments(\/|$)/, 'payment'],
  [/^\/finance\/receipt-voucher$/, 'receipt'],
  [/^\/finance\/(payment-voucher|cheque-print)$/, 'payment'],
];

/**
 * The rights a request needs: every inner list must be met by one of its forms. Any route but those of TR_CASH needs
 * its policy's form. A Cash/Bank route needs the right of the menu that owns the book it names, for every book it names
 * (core cashBankRight.ts); the grid of a receipt needs the Multi-Party Receipt right too, as it always has.
 */
export async function formsRequired(
  prisma: any,
  scope: { tenantId: string; coCode: string; lcCode: string },
  req: { routeUrl?: string; params?: unknown; query?: unknown; body?: unknown },
  policyForm: string,
): Promise<string[][]> {
  const kind = KIND_OF_PATH.find(([path]) => path.test(req.routeUrl ?? ''))?.[1];
  if (!kind) return [[policyForm]];
  const own = Object.values(CASH_BANK_FORMS).some(
    ({ cash, bank }) => cash === policyForm || bank === policyForm,
  );
  const also = own ? [] : [[policyForm]];
  const books = booksOfRequest(req);
  const mode = (req.body as { mode?: unknown } | undefined)?.mode;
  if (!books.length) return [...also, cashBankForms(kind, '', mode)];
  const rows: Array<{ book: string; main: string | null }> = await withTxBudget(
    prisma,
    scope.tenantId,
    'read',
    (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT DISTINCT ON ("CO_BOOK") "CO_BOOK" AS book, "MAIN_BOOK" AS main FROM "BOOK_DATA"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"=ANY($3::text[])
          ORDER BY "CO_BOOK",
            CASE WHEN "LC_CODE"=$4 THEN 0 WHEN "LC_CODE"='00' OR "LC_CODE" IS NULL THEN 1 ELSE 2 END, row_id`,
        scope.tenantId,
        scope.coCode,
        books,
        scope.lcCode,
      ),
  );
  const mainOf = new Map(rows.map((row) => [String(row.book).trim(), row.main]));
  return [...also, ...books.map((book) => cashBankForms(kind, mainOf.get(book), mode))];
}
