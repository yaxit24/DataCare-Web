import assert from 'node:assert/strict';

/**
 * Order Cancel in a shop moved over from the desktop (B289). The desktop's own cancel book (081) has no BOOK_DETL row:
 * Order_Adj_Ledr posts kasar to the fixed account 00042 (Ac_Ledr.cs:934-936) and Order_Adj_Rojmel leaves out the row of
 * the cash account 00001 (Ac_Rojmel.cs:396). The case takes the slots off the book, as such a shop has it, cancels an
 * order through the screen and puts the slots back. Part of the `order-cancel` feature; orderCancel.mjs passes its helpers.
 */
export const desktopBookCases = ({
  C,
  createOrder,
  create,
  label,
  adjRows,
  ledger,
  dayBook,
  BOOK,
  CUSTOMER,
  TENANT,
}) => [
  C(
    'create.desktop-book-without-slots',
    'T07',
    'mutation',
    "Ac_Ledr.cs:928-937, Ac_Rojmel.cs:392-400: on a cancel book without account slots the refund goes to cash 00001, whose own day-book row is left out, and the kasar to 00042; the row's PaiidAc starts on 00001 (TR_SL_ORD_ADJ.cs:2255-2263).",
    async (ctx) => {
      const { page } = await ctx.session();
      const ordNo = await createOrder(page, { advance: 1000 });
      const run = (sql, ...args) => ctx.owner.$executeRawUnsafe(sql, TENANT, ...args);
      const slots = await ctx.rows(
        `SELECT to_jsonb(d)-'row_id' AS row FROM "BOOK_DETL" d WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        BOOK,
      );
      assert.ok(slots.length, 'the provisioned book has slots to take off');
      for (const [code, name] of [
        ['00001', 'CASH A/C'],
        ['00042', 'KASAR A/C'],
      ])
        await run(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
           SELECT $1::text,'01','01',$2::text,$3::text,'L' WHERE NOT EXISTS
             (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "AC_CODE"=$2::text)`,
          code,
          name,
        );
      await run(`DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2`, BOOK);
      try {
        const vchNo = await create(page, [{ ordNo, adj: 1000, kasar: 100 }]);
        const [row] = await adjRows(ctx, vchNo);
        assert.deepEqual([row.paid, row.kasar, row.paidac], [900, 100, '00001']);
        const legs = await ledger(ctx, vchNo);
        assert.deepEqual(
          legs.map((l) => [l.tail.slice(-2), l.ac, l.dr, l.cr]),
          [
            ['01', CUSTOMER.code, 900, 0],
            ['02', '00001', 0, 900],
            ['03', CUSTOMER.code, 100, 0],
            ['04', '00042', 0, 100],
          ],
        );
        const days = await dayBook(ctx, vchNo);
        assert.deepEqual(
          days.map((d) => [d.type, d.ac]),
          [
            ['01', CUSTOMER.code],
            ['03', CUSTOMER.code],
            ['04', '00042'],
          ],
        );
        return {
          observation: `voucher ${vchNo}: refund 900 to 00001, kasar 100 to 00042, day book without the cash row`,
          expected: "the desktop's rows of its own book 081",
          database: { row, legs, days },
          downstream: { nextPaidAc: await label(page, 'PaiidAc row 1').inputValue() },
        };
      } finally {
        for (const { row } of slots)
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "BOOK_DETL" (${Object.keys(row)
              .map((k) => `"${k}"`)
              .join(',')})
             SELECT ${Object.keys(row)
               .map((k) => `r."${k}"`)
               .join(',')} FROM jsonb_populate_record(NULL::"BOOK_DETL",$1::jsonb) r`,
            JSON.stringify(row),
          );
      }
    },
  ),
];
