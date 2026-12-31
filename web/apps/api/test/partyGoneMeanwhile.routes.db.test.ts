import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openShop, no5, type Json, type Shop } from './support/wholeDay.js';
import { DayBooks } from './support/wholeDayBooks.js';
import { addParties, approvalBody, orderBody, retailDay, YEAR } from './support/wholeDayRetail.js';
import { DAY2, fineJvBody } from './support/wholeDayWholesale.js';

/**
 * B359: an entry waits on the screen while another user deletes its party or item. Cash and Bank, Sales Order and Wh Sales
 * saved it to a code no master has; they refuse as Contra does. A voucher may keep the code it was saved with, a delete
 * counts the vouchers that have no ledger row, and a save and a delete at the same moment wait for each other.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
/** Six letters: a code of five is a default account, which is never deleted (MS_ACCT.cs:7998). */
const GONE = 'GONE01';
const GONE_ITEM = 'GONEI';

interface Form {
  name: string;
  url: string;
  /** The address of a saved voucher. */
  one: (no: string) => string;
  /** The table of its header, and the first table its save writes. */
  table: string;
  body: (party: string, item?: string) => Json;
  /** B360: the form reads the party from the master at every save (its Gst Type, its name), so an edit needs it too. */
  needsMaster?: boolean;
}

/** One loose line of gold with Gst, in a book of its own form. */
const priced = (
  name: string,
  url: string,
  coBook: string,
  table: string,
  extra: Json = {},
): Form => ({
  name,
  url: `/${url}`,
  one: (no) => `/${url}/${no}?coBook=${coBook}`,
  table,
  needsMaster: true,
  body: (acCode) => ({
    coBook,
    vchDate: DAY2,
    acCode,
    taxRatePct: 3,
    taxCode: '10',
    interState: false,
    lines: [{ itCode: 'ORG', pcs: 1, grossWt: 1, netWt: 1, touch: 92, rate: 6000, ...extra }],
  }),
});

const cash = (url: string, coBook: string, multi = false): Omit<Form, 'name'> => ({
  url: multi ? `${url}/multi` : url,
  one: (no) => `${url}${multi ? '/multi' : ''}/${no}?coBook=${coBook}`,
  table: 'CASH_DATA',
  body: (partyAc) => ({
    coBook,
    vchDate: DAY2,
    mode: 'cash',
    ...(multi
      ? { lines: ['CUST2', partyAc].map((code) => ({ partyAc: code, amount: 50 })) }
      : { partyAc, amount: 100 }),
  }),
});
const FORMS: Form[] = [
  { name: 'Cash Received', ...cash('/receipts', 'RCT') },
  { name: 'Cash Payment', ...cash('/payments', 'PAY') },
  { name: 'Cash Received, more than one party', ...cash('/receipts', 'RCT', true) },
  {
    name: 'Sales Order',
    url: '/sales-orders?coBook=SOR',
    one: (no) => `/sales-orders/${no}?coBook=SOR`,
    table: 'SL_ORD_DATA',
    body: (party, item) => {
      const body: Json = { ...orderBody(party, 'Party', 3, 0), vchDate: DAY2 };
      return item
        ? { ...body, lines: body.lines.map((line: Json) => ({ ...line, itCode: item })) }
        : body;
    },
  },
  {
    name: 'Wh Sales',
    url: '/wholesale-sales',
    one: (no) => `/wholesale-sales/${no}?coBook=WHS`,
    table: 'RATE_CUT_DATA',
    body: (acCode, itCode = '999') => ({
      coBook: 'WHS',
      vchDate: DAY2,
      acCode,
      itType: 'G',
      lines: [],
      receivedLines: [{ itCode, grossWt: 3, netWt: 3, touch: 100 }],
    }),
  },
  priced('Sales', 'sales', 'SL', 'SL_DATA'),
  priced('Sales Return', 'sales-returns', '346', 'SL_DATA'),
  priced('Purchase', 'purchases', 'PR', 'PR_DATA', { withStock: 'Y' }),
  priced('Purchase Return', 'purchase-returns', '348', 'KR_DATA'),
  {
    name: 'Contra',
    url: '/contra',
    one: (no) => `/contra/${no}?coBook=CON`,
    table: 'CONTRA_DATA',
    needsMaster: true,
    body: (party) => ({
      coBook: 'CON',
      vchDate: DAY2,
      lines: [
        { crdr: 'CR', acCode: 'CASH', amount: 50 },
        { crdr: 'DR', acCode: party, amount: 50 },
      ],
    }),
  },
  {
    name: 'Fine Jv',
    url: '/fine-jv',
    one: (no) => `/fine-jv/${no}?coBook=FJV`,
    table: 'CONTRA_DATA',
    body: (party) => {
      const body = fineJvBody();
      return { ...body, lines: [body.lines[0], { ...body.lines[1], acCode: party }] };
    },
  },
  {
    name: 'Approval Isu',
    url: '/tour/issue',
    one: (no) => `/tour/${no}?coBook=TUR`,
    table: 'APR_DATA',
    needsMaster: true,
    body: (partyAc) => ({ ...approvalBody(), vchDate: DAY2, partyAc }),
  },
];

(enabled ? describe : describe.skip)('a party or item deleted while an entry waits (B359)', () => {
  let shop: Shop;
  const addParty = () =>
    shop.exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01',$2,'Gone Party','L','20')`,
      GONE,
    );
  const dropParty = () =>
    shop.exec(`DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`, GONE);
  const addItem = () =>
    shop.exec(
      `INSERT INTO "ITEM_MAST" SELECT (jsonb_populate_record(i, jsonb_build_object('IT_CODE',$2::text,'IT_NAME','GONE'))).* FROM "ITEM_MAST" i WHERE tenant_id=$1 AND "IT_CODE"='999'`,
      GONE_ITEM,
    );
  const dropItem = () =>
    shop.exec(`DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"=$2`, GONE_ITEM);
  const answer = (r: Json) => [r.status, JSON.parse(r.body).message];
  const vouchersOf = async (form: Form) =>
    (
      await shop.rows<{ n: number }>(
        `SELECT count(*)::int n FROM "${form.table}" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
        GONE,
      )
    )[0]!.n;
  const deleteParty = () => shop.call('DELETE', `/masters/party-master/${GONE}`);
  /** The vouchers of the case with all their rows, and the party, taken away under the application. */
  const clear = async () => {
    const tablesWith = async (...columns: string[]) =>
      (
        await shop.owner.$queryRawUnsafe<Array<{ name: string }>>(
          `SELECT c.table_name AS name FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema,table_name)
            WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name = ANY($1::text[])
            GROUP BY 1 HAVING count(*)=$2::int`,
          columns,
          columns.length,
        )
      ).map((row) => row.name);
    const vouchers = new Map<string, { book: string; no: string }>();
    for (const table of new Set([...FORMS.map((form) => form.table), 'APR_DATA']))
      for (const row of await shop.rows<{ book: string; no: string }>(
        `SELECT DISTINCT "CO_BOOK" AS book,"VCH_NO" AS no FROM "${table}" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
        GONE,
      ))
        vouchers.set(`${row.book}/${row.no}`, row);
    if (vouchers.size)
      for (const name of await tablesWith('tenant_id', 'CO_BOOK', 'VCH_NO'))
        for (const { book, no } of vouchers.values())
          await shop.exec(
            `DELETE FROM "${name}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            book,
            no,
          );
    for (const name of await tablesWith('tenant_id', 'AC_CODE'))
      await shop.exec(`DELETE FROM "${name}" WHERE tenant_id=$1 AND "AC_CODE"=$2`, GONE);
  };

  beforeAll(async () => {
    shop = await openShop('party-gone-meanwhile', '2026-03-30T06:00:00Z');
    await shop.openYear(YEAR);
    await addParties(shop);
    const books = new DayBooks(shop, { from: '2025-04-01', to: DAY2 });
    for (const step of retailDay(shop, books).slice(0, 5)) await step.run();
    // The installer's Debit Note book is out of use (MS_UPDATE.cs:27493).
    await shop.exec(`UPDATE "BOOK_DATA" SET "CUR_USE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"='348'`);
    shop.setClock('2026-03-31T06:00:00Z');
    await shop.openYear(YEAR);
  }, 90_000);
  afterAll(async () => {
    await shop?.close();
  });

  for (const form of FORMS) {
    it(`${form.name}: a new voucher on a party that is gone is refused, and one with it opens and saves again`, async () => {
      const before = await shop.rows(`SELECT count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1`);
      expect(answer(await shop.call('POST', form.url, form.body(GONE)))).toEqual([
        400,
        `Account code ${GONE} is not in this company`,
      ]);
      expect(await vouchersOf(form)).toBe(0);
      expect(await shop.rows(`SELECT count(*)::int n FROM "AC_DATA" WHERE tenant_id=$1`)).toEqual(
        before,
      );
      await addParty();
      try {
        const no = no5((await shop.ok('POST', form.url, form.body(GONE))).vchNo);
        await dropParty();
        const read = await shop.ok('GET', form.one(no).replace('/multi', ''));
        const body = { ...form.body(GONE), expectedVersion: read.version };
        const kept = await shop.call('PUT', form.one(no), body);
        if (form.needsMaster) {
          expect(answer(kept)).toEqual([400, `Account code ${GONE} is not in this company`]);
          expect(await vouchersOf(form)).toBe(1);
          return;
        }
        expect(kept.status, kept.body).toBe(200);
        const again = await shop.ok('GET', form.one(no).replace('/multi', ''));
        const other = { ...form.body('GONE02'), expectedVersion: again.version };
        expect(answer(await shop.call('PUT', form.one(no), other))).toEqual([
          400,
          'Account code GONE02 is not in this company',
        ]);
        expect(await vouchersOf(form)).toBe(1);
      } finally {
        await clear();
      }
    }, 60_000);

    it(`${form.name}: a party with such a voucher is not deleted`, async () => {
      await addParty();
      try {
        await shop.ok('POST', form.url, form.body(GONE));
        expect(answer(await deleteParty())).toEqual([
          400,
          "You Can't Delete Record This Party Code Use in Transection....",
        ]);
      } finally {
        await clear();
      }
    }, 60_000);

    it(`${form.name}: a save and a delete at the same moment, both ways round`, async () => {
      /** Runs `first` until it waits for `table`, then `second`, then lets both go on. */
      const together = async (
        table: string,
        first: () => Promise<Json>,
        second: () => Promise<Json>,
      ) => {
        const waiting = async (n: number) => {
          for (let i = 0; i < 100; i++) {
            const [row] = await shop.owner.$queryRawUnsafe<Array<{ n: number }>>(
              `SELECT count(DISTINCT pid)::int n FROM pg_locks WHERE NOT granted`,
            );
            if (row!.n >= n) return true;
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
          return false;
        };
        let answers: Promise<Json[]> | undefined;
        await shop.owner.$transaction(
          async (tx) => {
            await tx.$executeRawUnsafe(`LOCK TABLE "${table}" IN SHARE ROW EXCLUSIVE MODE`);
            const one = first();
            expect(await waiting(1), 'the first is in the middle of its work').toBe(true);
            const two = second();
            answers = Promise.all([one, two]);
            await waiting(2);
          },
          { timeout: 20_000 },
        );
        return (await answers!).map((r) => r.status);
      };
      const save = () => shop.call('POST', form.url, form.body(GONE));
      await addParty();
      try {
        expect(await together(form.table, save, deleteParty)).toEqual([201, 400]);
        expect(await vouchersOf(form)).toBe(1);
      } finally {
        await clear();
      }
      await addParty();
      try {
        expect(await together('AC_MAST_SRNO', deleteParty, save)).toEqual([200, 400]);
        expect(await vouchersOf(form)).toBe(0);
      } finally {
        await clear();
      }
    }, 60_000);
  }

  it('Approval Isu: a party with goods out is not deleted, though it has no ledger row', async () => {
    await addParty();
    try {
      await shop.ok('POST', '/tour/issue', { ...approvalBody(), partyAc: GONE });
      expect(
        await shop.rows(`SELECT 1 FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`, GONE),
      ).toEqual([]);
      expect(answer(await deleteParty())).toEqual([
        400,
        "You Can't Delete Record This Party Code Use in Transection....",
      ]);
    } finally {
      await clear();
    }
  }, 60_000);

  for (const form of FORMS.slice(3, 5))
    it(`${form.name}: an item that is gone is refused, and an item on it is not deleted`, async () => {
      expect(answer(await shop.call('POST', form.url, form.body('CUST1', GONE_ITEM)))).toEqual([
        400,
        `Item code ${GONE_ITEM} is not in this company`,
      ]);
      await addItem();
      try {
        const no = no5((await shop.ok('POST', form.url, form.body('CUST1', GONE_ITEM))).vchNo);
        expect(answer(await shop.call('DELETE', `/masters/item-master/${GONE_ITEM}`))).toEqual([
          400,
          "You Can't Delete Record This Item Use in Transaction....",
        ]);
        await dropItem();
        const { version } = await shop.ok('GET', form.one(no));
        const kept = await shop.call('PUT', form.one(no), {
          ...form.body('CUST1', GONE_ITEM),
          expectedVersion: version,
        });
        expect(kept.status, kept.body).toBe(200);
      } finally {
        await dropItem();
      }
    }, 60_000);
});
