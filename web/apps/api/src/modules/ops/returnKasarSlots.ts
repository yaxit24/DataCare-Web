import type { Tx } from '@datacare/db';

/**
 * Slot 4, the received kasar, of the Sales Return SRT and the Credit Note 346, which migration
 * 20270101063060_return_books_kasar_slot gave every company once (G370 / G371). A backup made before it brings those books
 * with slots 1-3, and the migration does not run again, so the exchange with a kasar would be refused again ("book SRT
 * account row 4 is missing"). As for the gold accounts (goldAccounts.ts, B367), a restore adds slot 4 to the books that had
 * it just before (G374, decided by the Mac, 1 Jan 2027). The row is the migration's: the book's slot-1 row naming KASAR,
 * where the company has that account. A slot 4 the backup brings of its own stays.
 */
const RETURN_BOOK = `btrim(d."CO_BOOK") IN ('SRT', '346') AND btrim(d."MAIN_BOOK") = 'SALES RETURNE'`;
const hasSlot4 = `EXISTS (SELECT 1 FROM "BOOK_DETL" x
                  WHERE x.tenant_id=d.tenant_id AND x."CO_CODE"=d."CO_CODE" AND x."LC_CODE"=d."LC_CODE"
                    AND x."CO_BOOK"=d."CO_BOOK" AND coalesce(x."SR_NO", 0) = 4)`;

export interface ReturnKasarSlot {
  lcCode: string;
  coBook: string;
}

/** The company's SRT / 346 books of the Sales Return family that have slot 4 now. */
export async function returnKasarSlotsOfTx(
  tx: Tx,
  company: { tenantId: string; coCode: string },
): Promise<ReturnKasarSlot[]> {
  return tx.$queryRawUnsafe<ReturnKasarSlot[]>(
    `SELECT DISTINCT d."LC_CODE" AS "lcCode", d."CO_BOOK" AS "coBook" FROM "BOOK_DATA" d
      WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND ${RETURN_BOOK} AND ${hasSlot4}`,
    company.tenantId,
    company.coCode,
  );
}

/** Adds slot 4 to those of `books` that the company has now without one, as the migration writes it. */
export async function keepReturnKasarSlotsTx(
  tx: Tx,
  company: { tenantId: string; coCode: string },
  books: readonly ReturnKasarSlot[],
): Promise<void> {
  if (!books.length) return;
  await tx.$executeRawUnsafe(
    `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","BOOK_TYPE",
                             "ITM_TYPE","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","RESET_BOOK","DATA_TYPE")
     SELECT d.tenant_id, d."CO_CODE", d."LC_CODE", d."CO_BOOK", 4, s."BOOK_NAME", s."BOOK_SNAME", s."BOOK_TYPE",
            s."ITM_TYPE", s."MAIN_BOOK", s."BOOK_INOUT", 'KASAR', a."AC_NAME", s."RESET_BOOK", s."DATA_TYPE"
       FROM "BOOK_DATA" d
       JOIN LATERAL (SELECT x."BOOK_NAME", x."BOOK_SNAME", x."BOOK_TYPE", x."ITM_TYPE", x."MAIN_BOOK", x."BOOK_INOUT",
                            x."RESET_BOOK", x."DATA_TYPE" FROM "BOOK_DETL" x
                      WHERE x.tenant_id=d.tenant_id AND x."CO_CODE"=d."CO_CODE" AND x."LC_CODE"=d."LC_CODE"
                        AND x."CO_BOOK"=d."CO_BOOK" AND coalesce(x."SR_NO", 0) = 1
                      ORDER BY x.row_id LIMIT 1) s ON true
       JOIN LATERAL (SELECT m."AC_NAME" FROM "AC_MAST" m
                      WHERE m.tenant_id=d.tenant_id AND m."CO_CODE"=d."CO_CODE" AND btrim(m."AC_CODE") = 'KASAR'
                      ORDER BY m.row_id LIMIT 1) a ON true
      WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND ${RETURN_BOOK} AND NOT ${hasSlot4}
        AND EXISTS (SELECT 1 FROM unnest($3::text[], $4::text[]) AS k(lc, book)
                     WHERE btrim(k.lc)=btrim(d."LC_CODE") AND btrim(k.book)=btrim(d."CO_BOOK"))`,
    company.tenantId,
    company.coCode,
    books.map((book) => book.lcCode),
    books.map((book) => book.coBook),
  );
}
