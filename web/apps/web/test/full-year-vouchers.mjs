/**
 * The vouchers the full-year shop lacks for its reports to be compared with each other (full-year-agreement.mjs): GST
 * bills that do not come out whole, a discount, old gold, silver, loose goods, an inter-state bill over 2,50,000, an
 * estimate, orders used in a bill and cancelled, returns both ways, wholesale, and money through the bank.
 *
 * Each is saved once through the API, as a user saves it, and copied over the year like the rest of the shop.
 */
import { ITEMS, PARTIES } from './features/fixtures/catalogue.mjs';

/** The parties of these vouchers. Their accounts are not renamed by the copy, so their ledgers can be read month by month. */
export const MIX = Object.freeze({
  retail: 'MIXRET',
  registered: 'MIXREG',
  interState: 'MIXINT',
  supplier: 'MIXSUP',
  supplierInterState: 'MIXSPI',
  trade: 'MIXTRD',
});
const GST = { taxRatePct: 3, taxCode: '10', interState: false };
const IGST = { taxRatePct: 3, taxCode: '10', interState: true };
const gold = { itCode: ITEMS.gold.code, pcs: 1 };
const silver = { itCode: ITEMS.silver.code, pcs: 1 };
/** Books the fixture company keeps out of use, which an entry needs for the moment it is saved. */
const SWITCHED_ON = ['032', '043', '346'];

async function masters(owner, tenant) {
  const party = (code, name, group, type, gst) =>
    owner.$executeRawUnsafe(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE","AC_PANNO","AC_GSTNO")
       VALUES ($1,'01','01',$2,$3,$4,$5,'ABCDE1234F',$6)`,
      tenant,
      code,
      name,
      group,
      type,
      gst,
    );
  await party(MIX.retail, 'MIX RETAIL', '20', 'L', null);
  await party(MIX.registered, 'MIX REGISTERED', '20', 'L', '24ABCDE1234F1Z5');
  await party(MIX.interState, 'MIX INTERSTATE', '20', 'I', null);
  await party(MIX.supplier, 'MIX SUPPLIER', '05', 'L', '24ABCDE1234F2Z4');
  await party(MIX.supplierInterState, 'MIX SUPPLIER INTERSTATE', '05', 'I', '27ABCDE1234F1ZZ');
  await party(MIX.trade, 'MIX WHOLESALER', '20', 'L', null);
}

/**
 * `send` posts and gives the saved voucher; `copyVoucher` is the maker's. Every kind gets `count` copies, enough for
 * each month of the year to hold some.
 */
export async function addMixedVouchers({ owner, tenant, send, copyVoucher, today, count }) {
  const inUse = (on) =>
    owner.$executeRawUnsafe(
      `UPDATE "BOOK_DATA" SET "CUR_USE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"=ANY($3::text[])`,
      tenant,
      on,
      SWITCHED_ON,
    );
  const number = (v) => String(v.vchNo ?? v.voucherNo).padStart(5, '0');
  const save = async (url, body, links) => {
    const no = number(await send(url, { vchDate: today, ...body }));
    await copyVoucher(body.coBook, no, count, { links });
    return no;
  };
  await masters(owner, tenant);
  await inUse('Y');
  // The installer's own setting: a bill's total is a whole rupee (CO_SET_NEW.TOT_AMT_ROF 0). The feature tests blank it.
  // With it the paise between the lines and the total are in no ledger leg (1B, TR_SALE.cs:19047, Ac_Ledr.cs:159).
  await owner.$executeRawUnsafe(
    `UPDATE "CO_SET_NEW" SET "TOT_AMT_ROF"=0 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    tenant,
  );
  try {
    await sales({ owner, tenant, save, send, copyVoucher, number, today, count });
    await orders({ save });
    await purchases({ save });
    await money({ save });
  } finally {
    await inUse('N');
  }
}

async function sales({ owner, tenant, save, send, copyVoucher, number, today, count }) {
  const bill = {
    ...{ coBook: 'SL', acCode: MIX.retail, ...GST },
    lines: [
      {
        ...{ ...gold, grossWt: 3.5, netWt: 3.217, touch: 100, rate: 6543.21 },
        ...{ labourType: 'per_gram', labourRate: 437.5 },
      },
      { ...silver, grossWt: 52.345, netWt: 50.123, touch: 100, rate: 91.37 },
    ],
    ...{ discountAmount: 123.45, kasarAmount: 5.5 },
    ...{ cashAmt: 2000.25, cardAmt: 1500, cardAc: 'CARD', upiAmt: 700 },
    ...{ upiRows: [{ acCode: 'BANK', upiId: 'mix@upi', amount: 700 }] },
    ...{ chequeAmt: 1000, bankAc: PARTIES.bank.code, chqNo: '900001' },
  };
  const retail = await save('/sales', bill);
  // A typed round-off has a ledger leg of its own (Ac_Ledr.cs:159 leg 35).
  await save('/sales', {
    ...{ coBook: 'SL', acCode: MIX.registered, ...GST, discountAmount: 50.4, roundOffAmount: 0.37 },
    lines: [{ ...gold, grossWt: 2.2, netWt: 2.111, touch: 100, rate: 6789.13 }],
  });
  // Over 2,50,000 to an unregistered party of another state: GSTR-1 B2CL.
  await save('/sales', {
    ...{ coBook: 'SL', acCode: MIX.interState, ...IGST, discountAmount: 100.1 },
    lines: [{ ...gold, grossWt: 41, netWt: 40.123, touch: 100, rate: 6543.21 }],
  });
  // Old gold on a tax bill is a URD purchase of its own in book 043 (TR_SALE.cs:18756-18842).
  const traded = await send('/sales', {
    ...{ vchDate: today, coBook: 'SL', acCode: MIX.retail, ...GST },
    lines: [{ ...gold, grossWt: 4.2, netWt: 4.056, touch: 100, rate: 6612.77 }],
    linkedOldPurchase: {
      gold: {
        taxRatePct: 0,
        lines: [{ ...gold, grossWt: 1.5, netWt: 1.432, touch: 80, rate: 6000 }],
      },
    },
  });
  await copyVoucher('SL', number(traded), count, {});
  await copyVoucher('043', number(traded.linkedOldPurchases[0]), count, {});
  // An estimate (BOOK_TYPE M) is a sale that never reaches the GST register (Ac_Tax.cs:92); its old gold is in the bill.
  await save('/sales', {
    ...{ coBook: '032', acCode: MIX.retail, taxRatePct: 0, interState: false },
    lines: [{ ...gold, grossWt: 2.1, netWt: 2.013, touch: 100, rate: 6600.5 }],
    oldGold: [
      { ...gold, grossWt: 1, netWt: 0.987, touch: 80, rate: 6000, amount: 4737.6, metal: 'G' },
    ],
    cashAmt: 3000,
  });
  // Returned goods come back as a tag. The Credit Note is a tax book and is in the Gst Report; the Sales Return book is not.
  for (const [i, coBook] of ['SRT', '346'].entries()) {
    const back = number(
      await send('/sales-returns', {
        ...{ vchDate: today, coBook, acCode: MIX.retail, ...GST },
        ...{ origVchNo: retail, origBook: 'SL' },
        lines: [{ ...gold, oldSrNo: 1, grossWt: 1.1, netWt: 1.037, touch: 100, rate: 6543.21 }],
      }),
    );
    const [{ tag }] = await owner.$queryRawUnsafe(
      `SELECT "TAG_NO" tag FROM "SL_DETL_RTN" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      tenant,
      coBook,
      back,
    );
    await copyVoucher(coBook, back, count, { tag, tags: ['RC'[i], 200000 + i * 100000] });
  }
  for (const line of [
    { ...gold, tagNo: 'N', grossWt: 10.5, netWt: 10.123, touch: 92 },
    { ...silver, tagNo: 'N', grossWt: 101.5, netWt: 100.321, touch: 80 },
  ])
    await save('/wholesale-sales', {
      ...{ coBook: 'WHS', acCode: MIX.trade, itType: line.itCode === gold.itCode ? 'G' : 'S' },
      lines: [line],
      ...(line.itCode === gold.itCode
        ? {
            receivedLines: [{ ...gold, grossWt: 3, netWt: 3, touch: 100 }],
            ...{ fineRate: 7200, settleCrFine: 1, pay: { cash: 2000 } },
          }
        : {}),
    });
}

async function orders({ save }) {
  const order = {
    ...{ coBook: 'SOR', acCode: MIX.retail, acName: 'MIX RETAIL', ...GST },
    ...{ advanceAmount: 3000.5, cardAmount: 1500, cardAc: 'CARD' },
    ...{ chequeAmount: 500.25, bankAc: PARTIES.bank.code, chequeNo: '900002' },
    lines: [{ ...gold, grossWt: 3, netWt: 3, touch: 92, rate: 6600, components: [] }],
  };
  const used = await save('/sales-orders', order, { ORD_NO: 'own' });
  const cancelled = await save('/sales-orders', order, { ORD_NO: 'own' });
  const advance = 5000.75;
  await save(
    '/sales',
    {
      ...{ coBook: 'SL', acCode: MIX.retail, ...GST },
      lines: [{ ...gold, grossWt: 3, netWt: 2.987, touch: 100, rate: 6600 }],
      orders: [{ ordNo: used, ordBook: 'SOR', amount: advance }],
    },
    { ORD_NO: used },
  );
  await save(
    '/order-cancel',
    {
      coBook: 'ORC',
      rows: [
        {
          ...{ ordNo: cancelled, ordBook: 'SOR', adjAmt: advance },
          ...{ kasarAmt: 200.75, paidAmt: 4800, paidAc: 'CASH' },
        },
      ],
    },
    { ORD_NO: cancelled },
  );
}

async function purchases({ save }) {
  const bought = await save('/purchases', {
    ...{ coBook: 'PR', acCode: MIX.supplier, billNo: '10001', ...GST, discountAmount: 77.15 },
    lines: [
      { ...gold, grossWt: 20.5, netWt: 20.123, touch: 92, rate: 6111, withStock: 'Y' },
      { ...silver, grossWt: 205, netWt: 200.321, touch: 80, rate: 91.3, withStock: 'Y' },
    ],
    ...{ cashAmt: 1000, chequeAmt: 5000.5, bankAc: PARTIES.bank.code, chequeNo: '900003' },
  });
  await save('/purchases', {
    ...{ coBook: 'PR', acCode: MIX.supplierInterState, billNo: '20001', ...IGST },
    lines: [{ ...gold, grossWt: 10.5, netWt: 10.5, touch: 91.6, rate: 6111, withStock: 'Y' }],
  });
  await save('/purchase-returns', {
    ...{ coBook: 'PRT', acCode: MIX.supplier, ...GST, origVchNo: bought, origBook: 'PR' },
    lines: [{ ...gold, grossWt: 1.5, netWt: 1.411, touch: 92, rate: 6111 }],
  });
}

async function money({ save }) {
  const bank = { mode: 'bank', bankAc: PARTIES.bank.code };
  await save('/receipts', {
    ...{
      coBook: 'BKR',
      partyAc: MIX.retail,
      amount: 4321.75,
      kasar: 10.25,
      chqNo: '900004',
      ...bank,
    },
  });
  await save('/payments', {
    ...{ coBook: 'BKP', partyAc: MIX.supplier, amount: 1234.5, chqNo: '900005', ...bank },
  });
}
