/**
 * Desktop replay oracle — the PURE part (no database, no network), unit-tested in
 * apps/api/test/replayDesktop.test.ts with synthetic fixtures.
 *
 * A desktop voucher is handed over as `{ family, book, mainBook, bookSname, vchNo, tables }`, where `tables` maps an
 * upper-case table name to the plain row objects the desktop wrote for that voucher (dates as ISO strings).
 *
 * The request builders turn the desktop's OWN header and line rows back into the body the web page posts. They read
 * only operator-input columns (party, date, item, weights, touch, wastage, rate, labour, tender, narration). Every
 * desktop-DERIVED column (fine, amounts, tax, totals, ledger legs, day book, stock, outstanding) is left for the web
 * to compute, because copying it would make its comparison vacuous.
 */

const str = (v) => (v == null ? '' : String(v).trim());
const num = (v) => {
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
/** A number only when it is non-zero, so an empty desktop cell is not sent as an explicit 0. */
const nz = (v) => (num(v) !== 0 ? num(v) : undefined);
const opt = (v) => str(v) || undefined;
const isoDay = (v) => (v == null || v === '' ? undefined : String(v).slice(0, 10));
const bySr = (a, b) => num(a.SR_NO) - num(b.SR_NO);

/** Drop undefined keys so a body looks like what JSON.stringify of the page's object produces. */
export function compact(value) {
  if (Array.isArray(value)) return value.map(compact);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = compact(v);
    return out;
  }
  return value;
}

/* ---------------------------------------------------------------------------------------------- *
 * Families. `detect` uses BOOK_DATA.MAIN_BOOK exactly as the desktop's book help does
 * (DC_Main.cs:1503 `MAIN_BOOK = '<family>'`).
 * ---------------------------------------------------------------------------------------------- */

export const FAMILIES = {
  SALES: { header: 'SL_DATA', mainBooks: ['SALES'] },
  PURCHASE: { header: 'PR_DATA', mainBooks: ['PURCHASE'] },
  'CASH/BANK': {
    header: 'CASH_DATA',
    mainBooks: ['CASH REC', 'CASH PAY', 'BANK REC', 'BANK PAY'],
  },
  CONTRA: { header: 'CONTRA_DATA', mainBooks: ['CONTRA'] },
  'FINE JV': { header: 'CONTRA_DATA', mainBooks: ['FINE JV'] },
  'SALES ORDER': { header: 'SL_ORD_DATA', mainBooks: ['SALES ORDER'] },
  'WH SALES': { header: 'RATE_CUT_DATA', mainBooks: ['WH SALES'] },
  'RATE CUT': { header: 'RATE_CUT_DATA', mainBooks: ['RATE CUT'] },
};

/** Families with a request builder. The others are enumerated and reported as could-not-replay. */
export const REPLAYABLE = new Set([
  'SALES',
  'PURCHASE',
  'CASH/BANK',
  'CONTRA',
  'FINE JV',
  'SALES ORDER',
  'WH SALES',
  'RATE CUT',
]);

/**
 * Map a book to its family. Book 043 (`GLURD`, the gold URD purchase book) has a blank MAIN_BOOK on this database but
 * writes PR_DATA/PR_DETL linked to a sale through SL_BILL_NO; it is entered on the purchase form, so it replays as a
 * purchase.
 */
export function familyOf(book) {
  const main = str(book.MAIN_BOOK).toUpperCase();
  for (const [name, f] of Object.entries(FAMILIES)) if (f.mainBooks.includes(main)) return name;
  if (!main && /URD/i.test(str(book.BOOK_SNAME))) return 'PURCHASE';
  return null;
}

/**
 * `--book SALES`, `--book "CASH/BANK"`, `--book 026`, comma separated; empty = every replayable family.
 * B256: asking for SALES brings PURCHASE with it. A URD purchase linked to a sale travels inside that sale
 * (`linkedOldPurchase`) only when its book is under replay, so a SALES run without PURCHASE (the G59 command
 * `--book "RATE CUT,SALES ORDER,SALES"`) sent the linked sales without their old metal.
 */
export function selectBooks(books, wanted) {
  const asked = String(wanted ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  if (asked.includes('SALES') && !asked.includes('PURCHASE')) asked.push('PURCHASE');
  return books.filter((b) => {
    const fam = familyOf(b);
    if (!fam) return false;
    if (!asked.length) return true;
    return asked.includes(fam) || asked.includes(str(b.CO_BOOK).toUpperCase());
  });
}

/* ---------------------------------------------------------------------------------------------- *
 * Replay order.
 *
 * Within a book the desktop allocates MAX(VCH_NO)+1 at save (TR_SALE.cs / TR_CASH.cs `SELECT MAX(VCH_NO)`), so voucher
 * number order IS that book's entry order, even where a later voucher carries an earlier (back-dated) VCH_DATE. Across
 * books the only clock is VCH_DATE + VCH_TIME. The replay therefore merges the per-book queues, always taking the head
 * with the earliest (VCH_DATE, VCH_TIME), which is date order wherever date order is consistent with numbering.
 * ---------------------------------------------------------------------------------------------- */
export function replayOrder(vouchers, dependsOn = () => []) {
  const queues = new Map();
  for (const v of vouchers) {
    if (!queues.has(v.book)) queues.set(v.book, []);
    queues.get(v.book).push(v);
  }
  for (const q of queues.values()) q.sort((a, b) => num(a.vchNo) - num(b.vchNo));
  const key = (v) => `${str(v.vchDate).slice(0, 10)}|${str(v.vchTime)}|${v.book}|${v.vchNo}`;
  const id = (v) => voucherId(v.book, v.vchNo);
  const queued = new Set(vouchers.map(id));
  const out = [];
  const done = new Set();
  const busy = new Set();
  // Emit the head of `book`'s queue, after the vouchers it depends on. A dependency is reached by emitting its own
  // book up to it, so each book stays in voucher-number order (the web numbers MAX(VCH_NO)+1 per book).
  const emitHead = (q) => {
    const v = q[0];
    busy.add(id(v));
    for (const raw of dependsOn(v)) {
      const [depBook, depNo] = raw.split('|');
      const dep = voucherId(depBook, depNo);
      if (done.has(dep) || busy.has(dep) || !queued.has(dep)) continue;
      const depQueue = queues.get(depBook);
      while (depQueue.length && !done.has(dep)) {
        if (busy.has(id(depQueue[0]))) break; // a cycle: leave it to date order
        emitHead(depQueue);
      }
    }
    busy.delete(id(v));
    if (q[0] !== v) return; // emitted while its own dependencies were placed
    out.push(q.shift());
    done.add(id(v));
  };
  for (;;) {
    let best = null;
    for (const q of queues.values()) {
      if (!q.length) continue;
      if (!best || key(q[0]) < key(best[0])) best = q;
    }
    if (!best) break;
    emitHead(best);
  }
  return out;
}

/**
 * G59: the sales orders a sale adjusts. TR_SALE saves the advance it takes from an order as SL_ORD_ADJ rows naming the
 * order by ORD_YRCD + ORD_DBCD + ORD_NO (TR_SALE.cs:15715; the sale reads SL_ORD_DATA by year and book, :7295), and the
 * web sale refuses an order it cannot find, so a same-year order must be replayed before the sale that uses it.
 */
export function orderDependencies(v, scope) {
  if (v.family !== 'SALES') return [];
  const { coYear, lcCode } = typeof scope === 'string' ? { coYear: scope } : (scope ?? {});
  const deps = new Set();
  for (const o of v.tables?.SL_ORD_ADJ ?? []) {
    const book = str(o.ORD_DBCD);
    const no = str(o.ORD_NO);
    const year = str(o.ORD_YRCD);
    // ORD_LC names the order's location (TR_SALE.cs:15715): an order of another location is not under replay.
    const lc = str(o.ORD_LC);
    if (!book || !no || (year && coYear && year !== coYear) || (lc && lcCode && lc !== lcCode))
      continue;
    deps.add(`${book}|${no}`);
  }
  return [...deps];
}

/** One voucher identity: the book and the number compared as a number, so '7', '00007' and '000007' agree. */
export function voucherId(book, vchNo) {
  const no = str(vchNo);
  return `${str(book)}|${/^\d+$/.test(no) ? String(Number(no)) : no}`;
}

/**
 * The throwaway row needed so the web's MAX(VCH_NO)+1 (vouchers/numbering.ts nextVoucherNoTx) lands on the desktop's
 * number: the number to insert at, or null when the web's own sequence already gives it. Gaps come from vouchers the
 * desktop deleted (DELETE_DATA) or that could not be replayed. With `force` the row is placed even without a gap: the
 * driver retries that way when the web's own numbering collided, and records the collision as a finding.
 */
export function placeholderFor(wantVchNo, lastWebVchNo, force = false) {
  const want = num(wantVchNo);
  if (want <= 1) return null;
  if (!force && want <= num(lastWebVchNo) + 1) return null;
  return String(want - 1).padStart(5, '0');
}

/* ---------------------------------------------------------------------------------------------- *
 * Request builders: desktop rows -> { method, path, body } as the page sends it.
 * ---------------------------------------------------------------------------------------------- */

/**
 * The TR_CONTRA grid behind a set of CONTRA_DATA rows.
 *
 * The desktop saves grid rows 2..n each as a pair (TR_CONTRA.cs:2762-2866): first an LDR_TYPE '0' record for row i
 * (its side, account, name and description), then an LDR_TYPE '1' mirror record carrying ROW 1's side, account and
 * name with row i's amount on the opposite side. So grid row 1 is the account of the LDR_TYPE '1' records, its amount
 * is the sum of theirs, and rows 2..n are the LDR_TYPE '0' records in SR_NO order. Reading the rows in SR_NO order
 * instead would put row i first and swap every ledger key.
 */
export function contraGrid(rows, amountOf) {
  const sorted = [...rows].sort(bySr);
  const own = sorted.filter((r) => str(r.LDR_TYPE) === '0');
  const mirror = sorted.filter((r) => str(r.LDR_TYPE) === '1');
  const side = (r) => (str(r.CRDR_TYPE).toUpperCase() === 'CR' ? 'CR' : 'DR');
  if (!own.length || !mirror.length)
    return sorted.map((r) => ({ crdr: side(r), acCode: str(r.AC_CODE), r, amount: amountOf(r) }));
  const head = mirror[0];
  return [
    {
      crdr: side(head),
      acCode: str(head.AC_CODE),
      r: head,
      amount: Math.round(mirror.reduce((n, r) => n + amountOf(r), 0) * 1000) / 1000,
    },
    ...own.map((r) => ({ crdr: side(r), acCode: str(r.AC_CODE), r, amount: amountOf(r) })),
  ];
}

/** Contra Entry (TR_CONTRA grid; web page app/(app)/txn/contra/page.tsx submit()). */
export function contraRequest(v) {
  const rows = v.tables.CONTRA_DATA ?? [];
  if (!rows.length) throw new ReplayBuildError('no CONTRA_DATA rows');
  const grid = contraGrid(rows, (r) => num(r.DR_AMT) || num(r.CR_AMT));
  return {
    method: 'POST',
    path: '/contra',
    body: compact({
      coBook: v.book,
      vchDate: isoDay(rows[0].VCH_DATE),
      empCode: opt(rows[0].EMP_CODE),
      lines: grid.map((g) => ({
        crdr: g.crdr,
        acCode: g.acCode,
        acName: opt(g.r.AC_NAME)?.slice(0, 50),
        itDesc: opt(g.r.IT_DESC),
        amount: g.amount,
      })),
    }),
  };
}

/** Fine JV (TR_CONTRA with MAIN_BOOK 'FINE JV'; page app/(app)/txn/fine-jv/page.tsx). The route refuses extra keys. */
export function fineJvRequest(v) {
  const rows = v.tables.CONTRA_DATA ?? [];
  if (!rows.length) throw new ReplayBuildError('no CONTRA_DATA rows');
  const metal = str(rows[0].IT_TYPE).toUpperCase() === 'S' ? 'S' : 'G';
  const grid = contraGrid(rows, (r) => num(r.DR_FINE) || num(r.CR_FINE));
  return {
    method: 'POST',
    path: '/fine-jv',
    body: compact({
      coBook: v.book,
      vchDate: isoDay(rows[0].VCH_DATE),
      metal,
      empCode: opt(rows[0].EMP_CODE),
      lines: grid.map((g) => ({
        crdr: g.crdr,
        acCode: g.acCode,
        itDesc: opt(g.r.IT_DESC),
        fine: g.amount,
      })),
    }),
  };
}

/**
 * Cash / bank receipt or payment (TR_CASH; page components/PaymentForm.tsx). One CASH_DATA line without narration is
 * what the page's single-party mode posts; anything else is the multi-line grid, which also carries the narration.
 * The cash/bank and kasar accounts are not sent: the web resolves them from BOOK_DETL slots 1 and 2, as the desktop
 * does (Ac_Ledr.cs:565-583).
 */
export function cashRequest(v) {
  const rows = [...(v.tables.CASH_DATA ?? [])].sort(bySr);
  if (!rows.length) throw new ReplayBuildError('no CASH_DATA rows');
  const main = str(v.mainBook).toUpperCase();
  const direction = main.endsWith('REC') ? 'receipts' : main.endsWith('PAY') ? 'payments' : null;
  if (!direction) throw new ReplayBuildError(`book ${v.book} (${main}) is not a cash/bank book`);
  const chqNo = opt(rows.find((r) => str(r.CHQ_NO))?.CHQ_NO);
  const mode = main.startsWith('CASH') ? 'cash' : chqNo ? 'cheque' : 'bank';
  const head = rows[0];
  // The grid cells beyond party and amount (TR_CASH.cs:3034-3047): Remark, Charges, Clearing Dt (the voucher date
  // when empty, :3022-3029), and the Chq Ac Name and Bank Name boxes. Only a cell the operator filled is sent.
  const cells = (r) => ({
    itDesc: opt(r.IT_DESC),
    bankCharges: nz(r.BANK_CHARGES),
    clrDate: isoDay(r.CLR_DATE) !== isoDay(r.VCH_DATE) ? isoDay(r.CLR_DATE) : undefined,
    chqPrintName: opt(r.CHQ_PRINT_NAME),
    bankName: opt(r.BANK_NAME),
  });
  const grid = (r) => Boolean(str(r.IT_DESC) || nz(r.BANK_CHARGES) || cells(r).clrDate);
  const single = rows.length === 1 && !grid(head);
  if (single) {
    return {
      method: 'POST',
      path: `/${direction}`,
      body: compact({
        coBook: v.book,
        vchDate: isoDay(head.VCH_DATE),
        partyAc: str(head.AC_CODE),
        partyName: opt(head.AC_NAME),
        amount: num(head.REC_AMT),
        mode,
        chqNo,
        kasar: nz(head.KASAR_AMT),
        empCode: opt(head.EMP_CODE),
        chqPrintName: cells(head).chqPrintName,
        bankName: cells(head).bankName,
      }),
    };
  }
  return {
    method: 'POST',
    path: `/${direction}/multi`,
    body: compact({
      coBook: v.book,
      vchDate: isoDay(head.VCH_DATE),
      mode,
      chqNo,
      empCode: opt(head.EMP_CODE),
      lines: rows
        // PaymentForm keeps a row with an account and Amount + Kasar not zero (TR_CASH.cs:3014).
        .filter((r) => str(r.AC_CODE) && num(r.REC_AMT) + num(r.KASAR_AMT) !== 0)
        .map((r) => ({
          partyAc: str(r.AC_CODE),
          partyName: opt(r.AC_NAME),
          amount: num(r.REC_AMT),
          kasar: nz(r.KASAR_AMT),
          ...cells(r),
        })),
    }),
  };
}

/** LBR_TYPE 'N' with a rate is per gram; with only an amount it is a typed (fixed) amount; 'P' is per piece. */
export function labourOf(line) {
  const type = str(line.LBR_TYPE).toUpperCase();
  if (type === 'P') return { labourType: 'per_piece', labourRate: num(line.LBR_RATE) };
  if (type === 'G' || type === 'K') return { labourType: type, labourRate: num(line.LBR_RATE) };
  // The labour-amount cell is computed as Math.Round((net + ghat) x rate) (net x rate when LBR_WITH_GHT is 'N';
  // TR_SALE.cs:11084-11127) but open for typing. A stored amount that neither product rounds to was typed: it is sent
  // as the amount, with the rate the grid showed beside it, as the page posts a typed amount.
  const rate = num(line.LBR_RATE);
  const amount = num(line.LBR_AMT);
  const rounds = (weight) => Math.abs(rate * weight - amount) <= 0.5 + 1e-9;
  if (
    rate !== 0 &&
    amount !== 0 &&
    !rounds(num(line.ITM_NWT) + num(line.ITM_GHT_WT)) &&
    !rounds(num(line.ITM_NWT))
  )
    return { labourType: 'fixed', labourFixed: amount, labourRate: rate };
  if (num(line.LBR_RATE) !== 0) return { labourType: 'per_gram', labourRate: num(line.LBR_RATE) };
  if (num(line.LBR_AMT) !== 0) return { labourType: 'fixed', labourFixed: num(line.LBR_AMT) };
  return {};
}

/**
 * The purchase Fine cell, sent only when the operator typed over it. The grid computes it as
 * Format((net + ghat) x (touch + wastage - less touch) / 100 + kundan fine, "0.000") (TR_PURC.cs:7312), but the cell
 * stays open for typing (TR_PURC.cs:7138-7146, stored as typed at :7225-7231) and the save takes the cell (:13122).
 * The web screen posts a typed fine as `fineWt`; a stored fine that is not the formula's was typed.
 */
export function typedFineOf(line) {
  const net = num(line.ITM_NWT) + num(line.ITM_GHT_WT);
  const touch = num(line.ITM_TOUCH) + num(line.ITM_WEST_PRC);
  // With no touch and wastage the cell is net + ghat + kundan fine (TR_PURC.cs:7358).
  const formula =
    (touch && net ? (net * (touch - num(line.ITM_LESS_TCH))) / 100 : net) + num(line.KUNDAN_FINE);
  const computed = Math.round((formula + Number.EPSILON) * 1000) / 1000;
  return Math.abs(computed - num(line.ITM_FINE)) > 0.0005 ? { fineWt: num(line.ITM_FINE) } : {};
}

/** TR_PURC.cs:7167-7193: the rate basis and the typeable item-amount cell. */
export function typedAmountOf(line, amountType = 'F') {
  const basis =
    str(line.URD_RATE_TYPE) === 'N'
      ? num(line.ITM_NWT) + num(line.ITM_GHT_WT)
      : amountType === 'G'
        ? num(line.ITM_GWT)
        : amountType === 'N'
          ? num(line.ITM_NWT) + num(line.ITM_GHT_WT)
          : num(line.ITM_FINE);
  const type = str(line.RATE_TYPE);
  const rate = num(line.ITM_RATE);
  const product =
    type === 'P'
      ? num(line.ITM_PCS) * rate
      : (basis * rate) / (type === '1' ? 10 : type === 'K' ? 1000 : 1);
  const floor = Math.floor(product);
  const rounded = product - floor === 0.5 ? floor + (floor % 2) : Math.round(product);
  return Math.abs(rounded - num(line.ITM_AMT)) > 0.5 ? { metalAmount: num(line.ITM_AMT) } : {};
}

const metalOf = (v) => {
  const t = str(v).toUpperCase();
  return t === 'G' || t === 'S' ? t : undefined;
};
const tagOf = (v) => {
  const t = str(v);
  return t && t.toUpperCase() !== 'N' ? t : undefined;
};

/**
 * Sale (TR_SALE; page app/(app)/txn/sales/page.tsx). Karigar figures of a tagged line come from the TAG (BAR_DETL),
 * as the page's tag pick fills them, never from the desktop's SL_DETL output. `ctx.tag(tagNo, vchSrno)` returns the
 * BAR_DETL row or undefined.
 */
// Sales accepts the reopened SL_IDTL column names (saleResiduals.ts stoneRowsFor).
const saleStone = (row) =>
  Object.fromEntries(
    [
      'TAG_NO',
      'VCH_SRNO',
      'ISR_NO',
      'IT_CODE',
      'IT_TYPE',
      'DM_CODE',
      'DM_SIZE',
      'DM_SFNO',
      'DM_LEB',
      'IT_PCS',
      'IT_PCS_WT',
      'KR_WT',
      'KR_LESS_PRC',
      'IT_GWT',
      'IT_CON_PRC',
      'IT_CON_WT',
      'IT_RATE_TYPE',
      'IT_RATE',
      'IT_AMT',
      'IT_LBR_RATE',
      'IT_LBR_AMT',
      'IT_NET_AMT',
      'KR_CON_PRC',
      'KR_CON_WT',
      'KR_RATE',
      'KR_AMT',
      'KR_LBR_RATE',
      'KR_LBR_AMT',
      'KR_NET_AMT',
      'DM_ORIGIN',
      'DM_REMARK',
      'DM_COLOR',
      'DM_NAME',
      'KR_RATE_TYPE',
      'IT_DISC_PRC',
      'IT_DISC_AMT',
    ]
      .filter((key) => key in row)
      .map((key) => [key, row[key]]),
  );

/* ---------------------------------------------------------------------------------------------- *
 * B26: the URD (old-gold) purchases a sale carries. On the desktop each is a TR_PURC on book 043/044 opened from the
 * sale with the sale's key in SL_BILL_NO / LC / YRCD / DBCD (TR_PURC.cs:13724-13740), and a sale may carry several
 * (TR_SALE.cs:18995-19032). The Sales page sends them inside the sale as `linkedOldPurchase` and the server writes
 * them in the sale's transaction, so the replay posts them the same way instead of as standalone purchases.
 * ---------------------------------------------------------------------------------------------- */

/** The key a linked purchase points at, matching `saleLinkKey` of the sale: book, number, location and year. */
export const saleLinkKey = (book, vchNo, lc, year) =>
  `${voucherId(book, vchNo)}|${str(lc)}|${str(year)}`;

/**
 * Index the purchase vouchers (each `{ book, vchNo, tables }`) that carry a sale link, by the sale they settle; each
 * list is in the order taken (voucher number).
 */
export function linkedPurchaseIndex(purchases) {
  const index = new Map();
  for (const p of purchases) {
    const h = (p.tables?.PR_DATA ?? [])[0];
    if (!h || !str(h.SL_BILL_NO)) continue;
    const key = saleLinkKey(h.SL_BILL_DBCD, h.SL_BILL_NO, h.SL_BILL_LC, h.SL_BILL_YRCD);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(p);
  }
  for (const list of index.values()) list.sort((a, b) => num(a.vchNo) - num(b.vchNo));
  return index;
}

/** The linked purchases of a sale voucher (rows loaded), in the order taken; empty when it carries none. */
export function linkedPurchasesOf(index, sale) {
  const h = (sale.tables?.SL_DATA ?? [])[0];
  if (!h) return [];
  return index.get(saleLinkKey(sale.book, sale.vchNo, h.LC_CODE, h.CO_YEAR)) ?? [];
}

/** The purchase form's own keys the sale's Old Gold window does not send; the server sets the book, party, date and link. */
const LINKED_PURCHASE_DROPPED = [
  'coBook',
  'coYear',
  'lcCode',
  'acCode',
  'acName',
  'vchDate',
  'urd',
  'saleBillNo',
  'saleBillLc',
  'saleBillYear',
  'saleBillBook',
  // The window blanks tender, kasar and TCS: BILL_OS = TOT_AMT (LinkedOldPurchaseModal purchaseBody).
  'cashAmt',
  'chequeAmt',
  'bankAc',
  'kasar',
  'tcsCode',
  'tcsPct',
];

/** The metal of a URD purchase: its lines' (a URD book holds one metal). */
export const linkedPurchaseMetal = (p) =>
  metalOf(((p.tables?.PR_DETL ?? [])[0] ?? {}).IT_TYPE) ?? 'G';

/**
 * The sale's `linkedOldPurchase` body (`{ gold?, silver? }`): one purchase of a metal as one object, several as a list
 * in the order taken, as the page's body() sends them (LinkedOldPurchaseModal.tsx).
 */
export function linkedOldPurchaseBody(purchases, ctx = {}) {
  const out = {};
  for (const [metal, key] of [
    ['G', 'gold'],
    ['S', 'silver'],
  ]) {
    const list = purchases
      .filter((p) => linkedPurchaseMetal(p) === metal)
      .map((p) => {
        const { body } = purchaseRequest(p, ctx);
        for (const k of LINKED_PURCHASE_DROPPED) delete body[k];
        return body;
      });
    if (list.length) out[key] = list.length === 1 ? list[0] : list;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Pair each desktop linked purchase with the one the web stored for it, from the sale response's `linkedOldPurchases`:
 * per metal, in the order taken. A desktop purchase with no stored counterpart gets `web: undefined`.
 */
export function pairLinkedPurchases(desktop, stored) {
  const next = { G: [], S: [] };
  for (const w of [...(stored ?? [])].sort((a, b) => num(a.vchNo) - num(b.vchNo)))
    next[w.metal === 'S' ? 'S' : 'G'].push(w);
  return desktop.map((p) => ({ desktop: p, web: next[linkedPurchaseMetal(p)].shift() }));
}

export function saleRequest(v, ctx = {}) {
  const h = (v.tables.SL_DATA ?? [])[0];
  if (!h) throw new ReplayBuildError('no SL_DATA header');
  const lines = [...(v.tables.SL_DETL ?? [])].sort(bySr);
  if (!lines.length) throw new ReplayBuildError('sale has no SL_DETL lines');
  const orders = (v.tables.SL_ORD_ADJ ?? []).map((o) => ({
    ordNo: str(o.ORD_NO),
    amount: num(o.ORD_AMT),
    ordBook: opt(o.ORD_DBCD),
    ordYear: opt(o.ORD_YRCD),
    ordLc: opt(o.ORD_LC),
    ordAcCode: opt(o.ORD_AC_CODE),
    ordHdVchNo: opt(o.ORD_HD_VCH_NO),
  }));
  const oldGold = (v.tables.SL_PR_DETL ?? [])
    .filter((o) => v.book === str(o.CO_BOOK))
    .sort(bySr)
    .map((o) => ({
      itCode: str(o.IT_CODE) || undefined,
      metal: metalOf(o.IT_TYPE),
      description: opt(o.IT_DESC),
      pcs: num(o.ITM_PCS),
      grossWt: num(o.ITM_GWT),
      otherWt: nz(o.ITM_OTH_WT),
      netWt: num(o.ITM_NWT),
      touch: num(o.ITM_TOUCH),
      conversionPct: nz(o.CON_PRC),
      conversionWt: nz(o.CON_WT),
      rate: num(o.ITM_RATE),
      rateType: opt(o.ITM_RATE_TYPE),
      // The page sends the old-metal row's amount cell; the desktop grid computes it the same way.
      amount: num(o.NET_AMT),
      itType: opt(o.IT_TYPE),
    }));
  const body = {
    coBook: v.book,
    coYear: opt(h.CO_YEAR),
    lcCode: opt(h.LC_CODE),
    acCode: str(h.AC_CODE),
    acName: opt(h.AC_NAME),
    vchDate: isoDay(h.VCH_DATE),
    billNo: opt(h.BILL_NO),
    taxCode: opt(h.TAX_CODE),
    taxRatePct: num(h.TAX_PRC),
    interState: str(h.AC_GST_TYPE).toUpperCase() === 'I',
    rateUnfix: str(h.RATE_UNFIX).toUpperCase() === 'Y' || undefined,
    kasarAmount: nz(h.KASAR_AMT),
    // ROF_AMT is the round-off the operator typed (TR_SALE.cs:15051), an input like kasar.
    roundOffAmount: nz(h.ROF_AMT),
    crDays: nz(h.CR_DAYS),
    empCode: opt(h.EMP_CODE),
    bankAc: num(h.CHQ_AMT) ? opt(h.BANK_AC) : undefined,
    cashPaid: nz(h.CASH_PAID),
    mobile: opt(h.MOBILE),
    description: opt(h.VCH_DESC),
    cashAmt: nz(h.CASH_AMT),
    chequeAmt: nz(h.CHQ_AMT),
    orders: orders.length ? orders : undefined,
    oldGold: oldGold.length ? oldGold : undefined,
    // B26: the URD purchases linked to this sale (SL_PR_DETL/PR_DATA book 043), sent the way the page does.
    linkedOldPurchase: ctx.linkedPurchases
      ? linkedOldPurchaseBody(ctx.linkedPurchases(v), ctx)
      : undefined,
    lines: lines.map((l) => {
      const tagNo = tagOf(l.TAG_NO);
      const tag = tagNo && ctx.tag ? ctx.tag(tagNo, l.VCH_SRNO) : undefined;
      return {
        itCode: str(l.IT_CODE),
        tagNo,
        vchSrno: tagNo ? nz(l.VCH_SRNO) : undefined,
        pcs: num(l.ITM_PCS),
        grossWt: num(l.ITM_GWT),
        netWt: num(l.ITM_NWT),
        lessWt: nz(l.ITM_OTH_WT),
        touch: num(l.ITM_TOUCH),
        westPct: nz(l.ITM_WEST_PRC),
        ghtWt: nz(l.ITM_GHT_WT),
        rate: num(l.ITM_RATE),
        metal: metalOf(l.IT_TYPE),
        designNo: opt(l.DESIGN_NO),
        itmSize: opt(l.ITM_SIZE),
        tblCode: opt(l.TBL_CODE),
        remark: opt(l.ITM_REMARK),
        otherAmount: nz(l.OTH_AMT),
        // The line's own Tax% cell, typed on the desktop grid (TR_SALE.cs:11588, saved at :15437).
        taxPct: nz(l.TAX_PRC),
        // B237: the Tot Amt / Net Amt cells of a line with its own Tax% (TR_SALE.cs:15436-15438): net = metal + labour,
        // total = net + tax. The sales API reads them only when taxPct is set (saleLineTotals).
        totAmt: nz(l.TAX_PRC) !== undefined ? num(l.TOT_AMT) : undefined,
        netAmt: nz(l.TAX_PRC) !== undefined ? num(l.NET_AMT) : undefined,
        rateType: opt(l.RATE_TYPE),
        rateWith: opt(l.RATE_WITH),
        prCode: opt(l.PR_CODE),
        employeeCode: opt(l.EMP_CODE),
        huid: opt(l.HM_ID),
        hallmarkId2: opt(l.HM_ID2),
        hallmarkId3: opt(l.HM_ID3),
        hallmarkId4: opt(l.HM_ID4),
        hallmarkIdWt: nz(l.HM_ID_WT),
        hallmarkId2Wt: nz(l.HM_ID2_WT),
        hallmarkId3Wt: nz(l.HM_ID3_WT),
        hallmarkId4Wt: nz(l.HM_ID4_WT),
        tagGrossWt: tag ? nz(tag.ITM_GWT) : undefined,
        tagNetWt: tag ? nz(tag.ITM_NWT) : undefined,
        // TR_SALE.cs:10325-10334: changing gross weight changes the entered karigar net.
        karigarNetWt: tag
          ? num(l.ITM_GWT) !== num(tag.ITM_GWT)
            ? num(l.KR_NET_WT)
            : nz(tag.KR_NET_WT)
          : undefined,
        stones: (v.tables.SL_IDTL ?? [])
          .filter((s) => num(s.SR_NO) === num(l.SR_NO))
          .sort((a, b) => num(a.ISR_NO) - num(b.ISR_NO))
          .map(saleStone),
        karigarTouch: tag ? nz(tag.KR_TOUCH) : undefined,
        karigarWestPct: tag ? nz(tag.KR_WEST_PRC) : undefined,
        karigarFine: tag ? nz(tag.KR_FINE) : undefined,
        karigarName: tag ? opt(tag.KR_NAME) : undefined,
        ...labourOf(l),
      };
    }),
  };
  return { method: 'POST', path: '/sales', body: compact(body) };
}

/** Purchase (TR_PURC; page app/(app)/txn/purchase/page.tsx). The URD book links to the sale it settles. */
/** One PR_IDTL row back to the purchase page's stone sub-grid cells (purchase.ts PurchaseStoneInput). */
export function purchaseStone(r) {
  return {
    isrNo: nz(r.ISR_NO),
    itCode: opt(r.IT_CODE),
    dmCode: opt(r.DM_CODE),
    dmName: opt(r.DM_NAME),
    dmColor: opt(r.DM_COLOR),
    dmSize: opt(r.DM_SIZE),
    dmOrigin: opt(r.DM_ORIGIN),
    dmRemark: opt(r.DM_REMARK),
    dmSfNo: opt(r.DM_SFNO),
    pcs: nz(r.IT_PCS),
    grossWt: nz(r.IT_GWT),
    conPct: nz(r.IT_CON_PRC),
    rateType: opt(r.IT_RATE_TYPE),
    rate: nz(r.IT_RATE),
    amount: nz(r.IT_AMT),
    lbrRate: nz(r.IT_LBR_RATE),
    lbrAmount: nz(r.IT_LBR_AMT),
    netAmount: nz(r.IT_NET_AMT),
    conWt: nz(r.IT_CON_WT),
    itType: opt(r.IT_TYPE),
  };
}

export function purchaseRequest(v, ctx = {}) {
  const h = (v.tables.PR_DATA ?? [])[0];
  if (!h) throw new ReplayBuildError('no PR_DATA header');
  const lines = [...(v.tables.PR_DETL ?? [])].sort(bySr);
  if (!lines.length) throw new ReplayBuildError('purchase has no PR_DETL lines');
  const body = {
    coBook: v.book,
    coYear: opt(h.CO_YEAR),
    lcCode: opt(h.LC_CODE),
    acCode: str(h.AC_CODE),
    acName: opt(h.AC_NAME),
    vchDate: isoDay(h.VCH_DATE),
    billNo: opt(h.BILL_NO),
    taxCode: opt(h.TAX_CODE),
    taxRatePct: num(h.TAX_PRC),
    interState: str(h.AC_GST_TYPE).toUpperCase() === 'I',
    urd: /URD/i.test(str(v.bookSname)) || undefined,
    rateUnfix: str(h.RATE_UNFIX).toUpperCase() === 'Y' || undefined,
    tcsCode: opt(h.TCS_CODE),
    tcsPct: nz(h.TCS_PRC),
    empCode: opt(h.EMP_CODE),
    vchDesc: opt(h.VCH_DESC),
    saleBillNo: opt(h.SL_BILL_NO),
    saleBillLc: str(h.SL_BILL_NO) ? opt(h.SL_BILL_LC) : undefined,
    saleBillYear: str(h.SL_BILL_NO) ? opt(h.SL_BILL_YRCD) : undefined,
    saleBillBook: opt(h.SL_BILL_DBCD),
    cashAmt: nz(h.CASH_AMT),
    chequeAmt: nz(h.CHQ_AMT),
    bankAc: num(h.CHQ_AMT) ? opt(h.BANK_AC) : undefined,
    kasar: nz(h.KASAR_AMT),
    roundOffAmount: nz(h.ROF_AMT), // the typed round-off (TR_PURC.cs:12600)
    lines: lines.map((l) => ({
      itCode: str(l.IT_CODE),
      metal: metalOf(l.IT_TYPE),
      itDesc: opt(l.IT_DESC),
      tagNo: tagOf(l.TAG_NO),
      pcs: num(l.ITM_PCS),
      grossWt: num(l.ITM_GWT),
      lessWt: nz(l.ITM_OTH_WT),
      netWt: num(l.ITM_NWT),
      touch: num(l.ITM_TOUCH),
      westPct: nz(l.ITM_WEST_PRC),
      ghtWt: nz(l.ITM_GHT_WT),
      ...typedFineOf(l),
      ...typedAmountOf(l, ctx.purchaseAmountType),
      rate: num(l.ITM_RATE),
      otherAmount: nz(l.OTH_AMT),
      withStock: opt(l.WITH_STOCK),
      rateType: opt(l.RATE_TYPE),
      urdRateType: opt(l.URD_RATE_TYPE),
      prCode: opt(l.PR_CODE),
      tblCode: opt(l.TBL_CODE),
      designNo: opt(l.DESIGN_NO),
      lotNo: opt(l.LOT_NO),
      // The stone sub-grid the operator filled for this line (PR_IDTL keyed by the line's SR_NO).
      stones: (() => {
        const rows = (v.tables.PR_IDTL ?? []).filter((s) => num(s.SR_NO) === num(l.SR_NO));
        return rows.length
          ? rows.sort((a, b) => num(a.ISR_NO) - num(b.ISR_NO)).map(purchaseStone)
          : undefined;
      })(),
      ...labourOf(l),
    })),
  };
  return { method: 'POST', path: '/purchases', body: compact(body) };
}

/** One SL_ORD_IDTL row back to the order page's component sub-grid (salesOrder.ts OrderComponent). */
export function orderComponent(r) {
  return {
    isrNo: nz(r.ISR_NO),
    itCode: str(r.IT_CODE),
    itType: opt(r.IT_TYPE),
    pcs: nz(r.IT_PCS),
    grossWt: nz(r.IT_GWT),
    amount: nz(r.IT_AMT),
    netAmount: nz(r.IT_NET_AMT),
    dmCode: opt(r.DM_CODE),
    dmName: opt(r.DM_NAME),
    dmSize: opt(r.DM_SIZE),
    dmSfNo: opt(r.DM_SFNO),
    dmColor: opt(r.DM_COLOR),
    dmOrigin: opt(r.DM_ORIGIN),
    dmRemark: opt(r.DM_REMARK),
    dmLeb: opt(r.DM_LEB),
    pcsWt: nz(r.IT_PCS_WT),
    conPct: nz(r.IT_CON_PRC),
    conWt: nz(r.IT_CON_WT),
    rateType: opt(r.IT_RATE_TYPE),
    rate: nz(r.IT_RATE),
    labourRate: nz(r.IT_LBR_RATE),
    labourAmount: nz(r.IT_LBR_AMT),
    karigarWt: nz(r.KR_WT),
    karigarLessPct: nz(r.KR_LESS_PRC),
    karigarConPct: nz(r.KR_CON_PRC),
    karigarConWt: nz(r.KR_CON_WT),
    karigarRate: nz(r.KR_RATE),
    karigarAmount: nz(r.KR_AMT),
    karigarLabourRate: nz(r.KR_LBR_RATE),
    karigarLabourAmount: nz(r.KR_LBR_AMT),
    karigarNetAmount: nz(r.KR_NET_AMT),
  };
}

/**
 * One SL_PR_DETL row of an order back to the old-metal grid MSG_OLD (salesOrderOldMetal.ts orderOldMetalOf). The fine
 * is a typed cell only without a touch (CommPassTotal_Old, TR_SALE_ORD.cs:4455-4472) and the amount only when the
 * rate does not give it (:4474-4503).
 */
export function orderOldMetal(r) {
  const net = Math.round((num(r.ITM_GWT) - num(r.ITM_OTH)) * 1000) / 1000;
  const fine = num(r.ITM_FINE);
  const rateType = str(r.ITM_RATE_TYPE).toUpperCase() === 'N' ? 'N' : 'F';
  const basis = rateType === 'N' ? net : fine;
  const rate = num(r.ITM_RATE);
  const amount = num(r.NET_AMT);
  const product = basis * rate;
  // Math.Round half to even: an exact .5 product may land either way, so both neighbours count as the formula.
  const formula = Math.abs(product - amount) <= 0.5 + 1e-9;
  return {
    itCode: str(r.IT_CODE),
    pcs: nz(r.ITM_PCS),
    grossWt: num(r.ITM_GWT),
    otherWt: nz(r.ITM_OTH),
    touch: nz(r.ITM_TOUCH),
    fine: num(r.ITM_TOUCH) ? undefined : nz(fine),
    rateType,
    rate: nz(rate),
    netAmt: rate && formula ? undefined : nz(amount),
  };
}

/**
 * Sales order (TR_SALE_ORD; page app/(app)/txn/sales-order/page.tsx, lib/salesOrderForm.ts salesOrderPayload). The
 * header carries the tender grid MSG2_TOTAL (cash [3,3], cheque [4,3] with bank and number, card [5,3], scheme [8,3]),
 * the old-metal grid (SL_PR_DETL) and the delivery and function dates; each line carries the grid cells TR_SALE_ORD
 * saves at :9205-9305, the labour amount only when it was typed over the rate, and its stone components.
 */
export function salesOrderRequest(v) {
  const h = (v.tables.SL_ORD_DATA ?? [])[0];
  if (!h) throw new ReplayBuildError('no SL_ORD_DATA header');
  const lines = [...(v.tables.SL_ORD_DETL ?? [])].sort(bySr);
  const comps = v.tables.SL_ORD_IDTL ?? [];
  const old = [...(v.tables.SL_PR_DETL ?? [])].filter((o) => v.book === str(o.CO_BOOK)).sort(bySr);
  const upi = [...(v.tables.UPI_DATA ?? [])].sort(bySr);
  if (num(h.UPI_AMT) && !upi.length) throw new ReplayBuildError('UPI_AMT without UPI_DATA rows');
  if (num(h.RCUT_RATE)) throw new ReplayBuildError('rate-cut advance (RCUT_RATE) not rebuilt yet');
  const delDate = isoDay(h.DEL_DATE);
  const body = {
    coBook: v.book,
    coYear: opt(h.CO_YEAR),
    lcCode: opt(h.LC_CODE),
    acCode: str(h.AC_CODE),
    acName: opt(h.AC_NAME),
    vchDate: isoDay(h.VCH_DATE),
    // The bill number defaults to the voucher number; a different one was typed.
    billNo: str(h.BILL_NO) && str(h.BILL_NO) !== str(v.vchNo) ? str(h.BILL_NO) : undefined,
    taxCode: opt(h.TAX_CODE),
    taxRatePct: num(h.TAX_PRC),
    vchDesc: opt(h.VCH_DESC),
    empCode: opt(h.EMP_CODE),
    mobile: opt(h.MOBILE),
    address1: opt(h.ADD1),
    address2: opt(h.ADD2),
    address3: opt(h.ADD3),
    city: opt(h.CITY),
    deliveryDate: delDate,
    functionDate: isoDay(h.FUN_DATE),
    advanceAmount: num(h.CASH_AMT),
    chequeAmount: nz(h.CHQ_AMT),
    bankAc: num(h.CHQ_AMT) ? opt(h.BANK_AC) : undefined,
    chequeNo: num(h.CHQ_AMT) ? opt(h.CHQ_NO) : undefined,
    bankName: opt(h.BANK_NAME),
    cardAmount: nz(h.CARD_AMT),
    cardAc: num(h.CARD_AMT) ? opt(h.CARD_AC) : undefined,
    cardAdj: opt(h.CARD_ADJ),
    schemeAmount: nz(h.SCHM_AMT),
    adjustGold: nz(h.ADJ_GOLD),
    adjustSilver: nz(h.ADJ_SILVER),
    orderAdjustAmount: nz(h.ORD_ADJ_AMT),
    upiRows: upi.length
      ? upi.map((u) => ({
          upiAc: str(u.UPI_AC_CODE),
          upiType: str(u.UPI_TYPE),
          upiId: str(u.UPI_ID),
          amount: num(u.UPI_AMT),
        }))
      : undefined,
    oldMetalRows: old.length ? old.map(orderOldMetal) : undefined,
    // An order without grid lines is saved on its typed amount (salesOrder.ts `input.netAmount`).
    netAmount: lines.length ? undefined : nz(h.NET_AMT),
    lines: lines.map((l) => {
      const labour = labourOf(l);
      const tagNo = tagOf(l.TAG_NO);
      const lineDel = isoDay(l.ORD_DEL_DATE);
      return {
        srNo: nz(l.SR_NO),
        oldSrNo: num(l.OLD_SRNO) !== num(l.SR_NO) ? nz(l.OLD_SRNO) : undefined,
        itCode: str(l.IT_CODE),
        tagNo,
        vchSrno: tagNo ? nz(l.VCH_SRNO) : undefined,
        designNo: opt(l.DESIGN_NO),
        tblCode: opt(l.TBL_CODE),
        itmColor: opt(l.ITM_COLOR),
        itmSize: opt(l.ITM_SIZE),
        bagWt: nz(l.BAG_WT),
        pcs: num(l.ITM_PCS),
        grossWt: num(l.ITM_GWT),
        lessWt: nz(l.ITM_OTH_WT),
        netWt: num(l.ITM_NWT),
        ghtPct: nz(l.ITM_GHT_PRC),
        ghtWt: nz(l.ITM_GHT_WT),
        touch: num(l.ITM_TOUCH),
        westPct: nz(l.ITM_WEST_PRC),
        rate: num(l.ITM_RATE),
        rateFix: opt(l.RATE_FIX),
        labourType: opt(l.LBR_TYPE),
        labourPct: nz(l.LBR_PRC),
        labourRate: nz(l.LBR_RATE),
        // The amount cell is typed only where it is not the rate x weight product (labourOf).
        labourAmount: labour.labourType === 'fixed' ? labour.labourFixed : undefined,
        otherAmount: nz(l.OTH_AMT),
        mrp: nz(l.ITM_MRP),
        remark: opt(l.ITM_REMARK),
        // A line delivery date equal to the header's is the default the grid copies (:9285-9290).
        orderDeliveryDate: lineDel && lineDel !== delDate ? lineDel : undefined,
        karigarNetWt: nz(l.KR_NET_WT),
        karigarTouch: nz(l.KR_TOUCH),
        karigarWestPct: nz(l.KR_WEST_PRC),
        karigarFine: nz(l.KR_FINE),
        karigarName: opt(l.KR_NAME),
        tagCost: nz(l.TAG_COST),
        rateType: opt(l.RATE_TYPE),
        itType: opt(l.IT_TYPE),
        prCode: opt(l.PR_CODE),
        oldTblCode: opt(l.OLD_TBL_CODE),
        tagStockLess: str(l.TAG_STK_LESS) === 'Y' ? 'Y' : undefined,
        huid: opt(l.HM_ID),
        hallmarkId2: opt(l.HM_ID2),
        hallmarkId3: opt(l.HM_ID3),
        hallmarkId4: opt(l.HM_ID4),
        hallmarkIdWt: nz(l.HM_ID_WT),
        hallmarkId2Wt: nz(l.HM_ID2_WT),
        hallmarkId3Wt: nz(l.HM_ID3_WT),
        hallmarkId4Wt: nz(l.HM_ID4_WT),
        // The route requires the component array on every line (txn.ts completeSalesOrderInput).
        components: comps
          .filter((c) => num(c.SR_NO) === num(l.SR_NO))
          .sort((a, b) => num(a.ISR_NO) - num(b.ISR_NO))
          .map(orderComponent),
      };
    }),
  };
  return { method: 'POST', path: '/sales-orders', body: compact(body) };
}

/**
 * One RATE_CUT_ISU (issue) or RATE_CUT_REC (receive) row back to the TR_WH_SALE grid row the page posts
 * (web lib/wholesaleVoucher.ts linePayload). The grid derives net (gross - other), the tag weights (the line's own
 * gross and net), fine, amounts and the karigar columns; a stored value is sent only where it is not that formula.
 */
export function wholesaleLine(r, side) {
  const net = Math.round((num(r.ITM_GWT) - num(r.ITM_OTH_WT)) * 1000) / 1000;
  const tagNo = side === 'issue' ? tagOf(r.TAG_NO) : undefined;
  const rate = num(r.LBR_RATE);
  return {
    ...(tagNo ? {} : wholesaleHeldFineOf(r, side)),
    itCode: str(r.IT_CODE),
    itemName: opt(r.ITM_REMARK),
    tagNo,
    vchSrno: tagNo ? nz(r.VCH_SRNO) : undefined,
    tblCode: side === 'issue' ? opt(r.TBL_CODE) : undefined,
    designNo: opt(r.DESIGN_NO),
    itemSize: side === 'issue' ? opt(r.ITM_SIZE) : undefined,
    hallmarkId: side === 'issue' ? opt(r.HM_ID) : undefined,
    hallmarkIdWt: side === 'issue' ? nz(r.HM_ID_WT) : undefined,
    karigarName: side === 'issue' ? opt(r.KR_NAME) : undefined,
    prCode: opt(r.PR_CODE),
    lotNo: opt(r.LOT_NO),
    itemLot: opt(r.ITM_LOT),
    pcs: nz(r.ITM_PCS),
    grossWt: num(r.ITM_GWT),
    othWt: nz(r.ITM_OTH_WT),
    netWt: Math.abs(num(r.ITM_NWT) - net) > 1e-9 ? num(r.ITM_NWT) : undefined,
    ghtWt: nz(r.ITM_GHT_WT),
    touch: nz(r.ITM_TOUCH),
    westPct: nz(r.ITM_WEST_PRC),
    lessTouch: nz(r.LESS_TOUCH),
    lessWt: nz(r.LESS_WT),
    hallmarkFine: side === 'issue' ? nz(r.HM_FINE) : undefined,
    convRate: nz(r.CONV_RATE),
    convPct: nz(r.CONV_PRC),
    rate: nz(r.ITM_RATE),
    rateType: opt(r.RATE_TYPE),
    // The Lbr Type cell starts as the company basis (CommPassAdd, TR_WH_SALE.cs:8362) and can be cleared; a stored
    // blank is what the operator left, so the cell is always sent (the page sends it once it is not the company's).
    lbrType: str(r.LBR_TYPE).toUpperCase(),
    lbrRate: nz(rate),
    // With a rate the grid computes the labour amount (rateCut.ts RateCutLine.lbrRate); without one it is typed.
    lbrAmt: rate ? undefined : nz(r.LBR_AMT),
    othAmt: nz(r.OTH_AMT),
    otherRate: nz(r.ITM_OTH_RATE),
    otherFine: nz(r.ITM_OTH_FINE),
    mrp: nz(r.ITM_MRP),
    taxPct: nz(r.TAX_PRC),
    tagCost: nz(r.TAG_COST),
    tagGrossWt: side === 'issue' && num(r.TAG_GWT) !== num(r.ITM_GWT) ? num(r.TAG_GWT) : undefined,
    tagNetWt: num(r.TAG_NWT) !== num(r.ITM_NWT) ? num(r.TAG_NWT) : undefined,
    silverFine: nz(r.SILVER_FINE),
    adjustWt: nz(r.ADJ_WT),
    isuRef: str(r.ISU_NO)
      ? {
          yrcd: opt(r.ISU_YRCD),
          dbcd: opt(r.ISU_DBCD),
          no: opt(r.ISU_NO),
          srno: nz(r.ISU_SRNO),
        }
      : undefined,
  };
}

/**
 * B241: the Fine cell (issue col 26, receive col 15) as the grid HELD it, sent only when it is not today's formula.
 * The source computes it as Format(..., "0.000") (TR_WH_SALE.cs:9436-9660 issue, :6872-6906 receive) and prices the
 * line from that cell, ItAmt = Math.Round(fine x rate, 0) (:9662-9674, :6939-6948), exactly as the web
 * (@datacare/core wholesaleLine.ts). The 2024-25 vouchers up to July 2024 were saved by a build that held the fine at
 * 2 decimals (the WH SALES build-difference below), and their ITM_AMT is that fine x the rate: sending the fine the
 * grid held lets the amount follow as it did on the desktop instead of differing by the rounding (+20 on one voucher).
 * A tagged line keeps the tag's fine (wholesaleLineDefaults.ts), so only loose lines send it.
 */
export function wholesaleHeldFineOf(r, side) {
  if (r.ITM_FINE == null) return {};
  const net = num(r.ITM_NWT) + num(r.ITM_GHT_WT);
  const pct = num(r.ITM_TOUCH) + num(r.ITM_WEST_PRC);
  let formula;
  if (side === 'issue') {
    const adj = num(r.HM_FINE) - num(r.LESS_WT);
    formula =
      pct === 0 ? net + adj : num(r.ITM_NWT) === 0 && !num(r.HM_FINE) ? 0 : (net * pct) / 100 + adj;
  } else {
    formula = pct === 0 ? net : num(r.ITM_NWT) === 0 ? 0 : (net * (pct - num(r.LESS_TOUCH))) / 100;
  }
  const computed = Math.round((formula + Math.sign(formula) * Number.EPSILON) * 1000) / 1000;
  return Math.abs(computed - num(r.ITM_FINE)) > 0.0005 ? { fine: num(r.ITM_FINE) } : {};
}

/** Math.Round(x, 0): banker's rounding to whole rupees. */
const bankers0 = (x) => {
  const floor = Math.floor(x);
  return Math.abs(x - floor - 0.5) < 1e-9 ? floor + (floor % 2 === 0 ? 0 : 1) : Math.round(x);
};

/**
 * B241: a BILL_TOTAL money leg the operator typed. TR_WH_SALE derives DR_AMT = Math.Round(CR_FINE x FINE_RATE / F, 0)
 * and CR_AMT from DR_FINE alike only while the amount box is empty, and a typed amount is never overwritten
 * (TR_WH_SALE.cs:15378-15417; F from CO_SET.RATE_PAR, T = 10, K = 1000, else 1). A stored amount that is not that
 * formula was typed (the fine then derived from it, :15420-15459), so it is sent; one Rate Cut of 2024-25 differed
 * by -7 on CR_AMT because it was not.
 */
export function typedSettlementOf(h, ratePar = 'G') {
  const p = str(ratePar).toUpperCase().slice(0, 1);
  const f = p === 'T' ? 10 : p === 'K' ? 1000 : 1;
  const rate = num(h.FINE_RATE);
  const out = {};
  for (const [amt, fine, key] of [
    ['DR_AMT', 'CR_FINE', 'settleDrAmt'],
    ['CR_AMT', 'DR_FINE', 'settleCrAmt'],
  ]) {
    const stored = num(h[amt]);
    if (!stored) continue;
    const derived = rate && num(h[fine]) ? bankers0(num(h[fine]) * (rate / f)) : 0;
    if (Math.abs(derived - stored) > 0.005) out[key] = stored;
  }
  return out;
}

/**
 * Wholesale sale (TR_WH_SALE on a WH SALES book; page app/(app)/txn/wholesale-sale/page.tsx through
 * components/WholesaleVoucherForm.tsx and lib/wholesaleVoucher.ts voucherPayload). The settlement boxes of BILL_TOTAL
 * are sent as the operator fills them: the fine rate, the fine cut (DR_FINE / CR_FINE) and the fine kasar; the money
 * legs follow from them.
 */
export function wholesaleSaleRequest(v, ctx = {}) {
  const h = (v.tables.RATE_CUT_DATA ?? [])[0];
  if (!h) throw new ReplayBuildError('no RATE_CUT_DATA header');
  const issued = [...(v.tables.RATE_CUT_ISU ?? [])].sort(bySr);
  const received = [...(v.tables.RATE_CUT_REC ?? [])].sort(bySr);
  const tender = (p) => ({
    cash: nz(h[`${p}_CASH_AMT`]),
    chq: nz(h[`${p}_CHQ_AMT`]),
    card: nz(h[`${p}_CARD_AMT`]),
    kasar: nz(h[`${p}_KASAR_AMT`]),
  });
  const body = {
    coBook: v.book,
    coYear: opt(h.CO_YEAR),
    lcCode: opt(h.LC_CODE),
    vchDate: isoDay(h.VCH_DATE),
    billNo: str(h.BILL_NO) && str(h.BILL_NO) !== str(v.vchNo) ? str(h.BILL_NO) : undefined,
    acCode: str(h.AC_CODE),
    acName: opt(h.AC_NAME),
    mobile: opt(h.MOBILE),
    add1: opt(h.ADD1),
    add2: opt(h.ADD2),
    add3: opt(h.ADD3),
    city: opt(h.CITY),
    bankName: opt(h.BANK_NAME),
    empCode: opt(h.EMP_CODE),
    vchDesc: opt(h.VCH_DESC),
    itType: str(h.IT_TYPE).toUpperCase() === 'S' ? 'S' : 'G',
    fineRate: nz(h.FINE_RATE),
    convRate: nz(h.CONV_RATE),
    convPct: nz(h.CONV_PRC),
    settleDrFine: nz(h.DR_FINE),
    settleCrFine: nz(h.CR_FINE),
    ksrFineDr: nz(h.KSR_FINE_DR),
    ksrFineCr: nz(h.KSR_FINE_CR),
    ...typedSettlementOf(h, ctx.ratePar),
    lines: issued.map((r) => wholesaleLine(r, 'issue')),
    receivedLines: received.map((r) => wholesaleLine(r, 'receive')),
    pay: {
      ...tender('SL'),
      bankAc: opt(h.BANK_AC),
      chqNo: opt(h.CHQ_NO),
      cardAc: opt(h.CARD_AC),
    },
    receivedPay: tender('PR'),
  };
  return { method: 'POST', path: '/wholesale-sales', body: compact(body) };
}

/**
 * G59: Rate Cut (TR_WH_SALE opened on a RATE CUT book, Ctrl+F6; page app/(app)/txn/rate-cut/page.tsx through the same
 * components/WholesaleVoucherForm.tsx and lib/wholesaleVoucher.ts voucherPayload, endpoint `/rate-cut`). The form, its
 * BILL_TOTAL settlement and its grid are the Wh Sales ones, so the body is built the same way; every real rate cut of
 * the 2024-25 year is header only (no RATE_CUT_ISU / RATE_CUT_REC rows) and carries the cut in DR_FINE / CR_FINE at
 * FINE_RATE, from which the money legs follow (Wh_Sales_Ledr legs 01/02 and 08/09, Ac_Ledr.cs:615-646).
 */
export function rateCutRequest(v, ctx = {}) {
  const r = wholesaleSaleRequest(v, ctx);
  return { ...r, path: '/rate-cut' };
}

export class ReplayBuildError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ReplayBuildError';
  }
}

/** The request for one desktop voucher, or a ReplayBuildError naming why it cannot be rebuilt. */
export function buildRequest(v, ctx) {
  switch (v.family) {
    case 'CONTRA':
      return contraRequest(v);
    case 'FINE JV':
      return fineJvRequest(v);
    case 'CASH/BANK':
      return cashRequest(v);
    case 'SALES':
      return saleRequest(v, ctx);
    case 'PURCHASE':
      return purchaseRequest(v, ctx);
    case 'SALES ORDER':
      return salesOrderRequest(v);
    case 'WH SALES':
      return wholesaleSaleRequest(v, ctx);
    case 'RATE CUT':
      return rateCutRequest(v, ctx);
    default:
      throw new ReplayBuildError(`no request builder for the ${v.family} family yet`);
  }
}

/* ---------------------------------------------------------------------------------------------- *
 * Normalisation — only what CANNOT agree by construction. Everything else is compared.
 *
 * bundleDiff already excludes tenant_id, row_id, the voucher-number trail, VCH_TIME, ENTRY_TIME, MAIN_USER and
 * USER_UPDATE (modules/parity/bundle.ts EXCLUDED_FIELDS). On top of that:
 * ---------------------------------------------------------------------------------------------- */

/** Tables dropped from both sides, each with the reason. */
export const DROP_TABLES = {
  DELETE_DATA:
    'audit of an earlier desktop delete of the same book/number (desktop history, not written by a create)',
  OP_LDR:
    'year-opening ledger snapshot; (CO_BOOK, VCH_NO) does not identify a voucher (parity-extract-mssql.mjs)',
  FINE_DATA:
    'scheme ledger staging: the scheme module deletes and rebuilds it for the whole company (Module_Schm.cs:138, ' +
    ':963) and no voucher save writes it',
  RATE_CUT_ISU_REC:
    'Wh Sales print scratch: BtnPrint_Click empties it for the company and refills it with the printed voucher ' +
    '(TR_WH_SALE.cs:13682-13722), so it holds whichever voucher was printed last, not what a save wrote',
};

/** Columns dropped from both sides: wall clock and operator identity, which differ between two sessions. */
export function isDroppedColumn(name) {
  const n = String(name).toUpperCase();
  return (
    /_TIME$/.test(n) ||
    n === 'ADD_USER' ||
    n === 'DELETE_USER' ||
    n === 'TENANT_ID' ||
    n === 'ROW_ID' ||
    // A copy of the voucher's own hidden number (HD_VCH_NO), which bundle.ts excludes as independently allocated.
    n === 'BILL_HD_VCH_NO'
  );
}

/**
 * Desktop columns a LATER voucher or utility rewrites after the save: the replayed save writes the save-time value,
 * so the desktop side is compared at that value. Each entry names the save and the later writer.
 */
export const LATER_UPDATES = {
  // B238: SL_ORD_DETL.ORD_REC_AMT is no longer listed. The real desktop rows hold the advance spread, and the web
  // writes the same (B220), so the column is compared as stored.
};

/**
 * Normalise one bundle case in place-free style. `desktopTables` is the set of table names in the DESKTOP schema: a
 * table only the web schema has (audit, idempotency, version tables) is a web addition and cannot be a parity failure,
 * while a desktop table the web wrote and the desktop did not stays as a genuine extra write.
 */
export function normaliseCase(c, desktopTables, side) {
  const tables = {};
  for (const [name, t] of Object.entries(c.tables)) {
    const upper = name.toUpperCase();
    if (DROP_TABLES[upper]) continue;
    if (desktopTables && !desktopTables.has(upper)) continue;
    const keep = t.columns.map((col, i) => [col, i]).filter(([col]) => !isDroppedColumn(col.name));
    const later = side === 'desktop' ? (LATER_UPDATES[upper] ?? {}) : {};
    tables[upper] = {
      columns: keep.map(([col]) => col),
      rows: t.rows.map((r) =>
        keep.map(([col, i]) =>
          later[String(col.name).toUpperCase()]
            ? later[String(col.name).toUpperCase()].saved
            : r[i],
        ),
      ),
    };
  }
  // #480 (REALDATA-R7 R7-01, R7-02): an older-build day book is paired with the web's by role and line.
  const family = familyOfDescription(c.description);
  if (side === 'desktop') markOlderBuildDayBook(family, tables);
  else if (side === 'web')
    pairDayBookByRole(family, tables, replayCases.get(`desktop|${c.caseId}`));
  if (side === 'desktop' || side === 'web') replayCases.set(`${side}|${c.caseId}`, tables);
  return { ...c, tables };
}

/*
 * #480: the day book of a year an older desktop build wrote carries other row codes than the source (SAL-608, B255).
 * bundleDiff pairs ROJ_MEL_DATA on LEDR_KEY alone, so a renumbered row did not pair and none of its columns was
 * compared; the old listing then only checked that the unpaired rows named the same roles (R7-02), and a code both
 * builds use for different roles (data 04 tax, source 04 credit party) paired two different rows (R7-01).
 *
 * The replay builds the desktop case first and the web case after it (replay-desktop.mjs), each through
 * normaliseCase, and diffs the two afterwards. So:
 *  - desktop: a sale or purchase day book holding a code only the older build uses (sale 01 item, 02 party, 11
 *    cheque ...; purchase 03 tax, 08 party ...) gets the column LEDR_KEY_SAVED, a copy of LEDR_KEY;
 *  - web: its rows are paired with those desktop rows by role and line (older-build code map on the desktop, source
 *    map on the web). A paired web row takes the desktop row's LEDR_KEY, so bundleDiff pairs the two and compares
 *    every column, and keeps its own stored key in LEDR_KEY_SAVED, which is compared too. Only that stored key is
 *    listed, and only when both codes name the same role on the same voucher (fieldBuildDifferenceOf); a money or
 *    account difference in the row stays a defect. A web row that pairs with no desktop row keeps its key (marked
 *    when a desktop row uses the same code for another role, so the two are not paired on the key).
 * A day book written with the source codes (a newer-build year) is left alone.
 */
const replayCases = new Map();

/** The normalised tables of a case on one side, as normaliseCase last saw them (groupDifferences reads them). */
export function replayCaseTables(caseId, side) {
  return replayCases.get(`${side}|${caseId}`);
}

/** Forget the cases normaliseCase has seen (a new run, or a test). */
export function forgetReplayCases() {
  replayCases.clear();
}

/** The family a case description starts with ('SALES ORDER 030/12 dated ...'), the longest name first. */
function familyOfDescription(description) {
  const d = String(description ?? '');
  return Object.keys(FAMILIES)
    .sort((a, b) => b.length - a.length)
    .find((f) => d.startsWith(`${f} `));
}

export const SAVED_KEY_COLUMN = 'LEDR_KEY_SAVED';

/** The older-build and source day-book code maps of a family, or undefined. */
function dayBookRolesOf(family) {
  if (family === 'SALES') return SALE_DAY_BOOK_ROLES;
  if (family === 'PURCHASE') return PURCHASE_DAY_BOOK_ROLES;
  return undefined;
}

const columnAt = (t, name) => t.columns.findIndex((col) => String(col.name).toUpperCase() === name);

/** The voucher part of a LEDR_KEY: the key without its row code (and line). */
function keyPrefix(key) {
  const k = String(key ?? '').trimEnd();
  const tail = k.slice(-12);
  return /^\s+\d+$/.test(tail) || /^\d\d\s+\d+$/.test(tail) ? k.slice(0, -12) : k.slice(0, -2);
}

/** Desktop side: add LEDR_KEY_SAVED to a day book that holds an older-build-only code. */
function markOlderBuildDayBook(family, tables) {
  const roles = dayBookRolesOf(family);
  const t = tables.ROJ_MEL_DATA;
  if (!roles || !t) return;
  const at = columnAt(t, 'LEDR_KEY');
  if (at < 0 || columnAt(t, SAVED_KEY_COLUMN) >= 0) return;
  const olderOnly = (key) => keyRole(key, roles.desktop) && !keyRole(key, roles.web);
  if (!t.rows.some((r) => olderOnly(r[at]))) return;
  tables.ROJ_MEL_DATA = {
    columns: [...t.columns, { ...t.columns[at], name: SAVED_KEY_COLUMN }],
    rows: t.rows.map((r) => [...r, r[at]]),
  };
}

/** Web side: pair the day book with a marked desktop day book by role and line (see above). */
function pairDayBookByRole(family, tables, desktopTables) {
  const roles = dayBookRolesOf(family);
  const w = tables.ROJ_MEL_DATA;
  const d = desktopTables?.ROJ_MEL_DATA;
  if (!roles || !w || !d) return;
  const dAt = columnAt(d, 'LEDR_KEY');
  const wAt = columnAt(w, 'LEDR_KEY');
  if (dAt < 0 || wAt < 0 || columnAt(d, SAVED_KEY_COLUMN) < 0) return;
  if (columnAt(w, SAVED_KEY_COLUMN) >= 0) return;
  const dKeys = d.rows.map((r) => str(r[dAt]));
  const wKeys = w.rows.map((r) => str(r[wAt]));
  const claimed = new Set();
  const pairedKey = [];
  // Web rows in key order, each to the first unclaimed desktop row (in key order) of the same role and line.
  const byKey = (keys) =>
    keys.map((_, i) => i).sort((a, b) => (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : 0));
  const desktopOrder = byKey(dKeys);
  for (const i of byKey(wKeys)) {
    const role = keyRole(wKeys[i], roles.web);
    if (!role) continue;
    const j = desktopOrder.find(
      (x) => !claimed.has(x) && keyRole(dKeys[x], roles.desktop) === role,
    );
    if (j === undefined) continue;
    claimed.add(j);
    pairedKey[i] = dKeys[j];
  }
  tables.ROJ_MEL_DATA = {
    columns: [...w.columns, { ...w.columns[wAt], name: SAVED_KEY_COLUMN }],
    rows: w.rows.map((r, i) => {
      let key = pairedKey[i];
      if (key === undefined) {
        key = r[wAt];
        // The same code on an unpaired desktop row names another role (or that row is already paired): keep apart.
        const j = dKeys.indexOf(wKeys[i]);
        if (
          j >= 0 &&
          (claimed.has(j) || keyRole(wKeys[i], roles.desktop) || keyRole(wKeys[i], roles.web))
        )
          key = `${wKeys[i]} (web)`;
      }
      const out = [...r, r[wAt]];
      out[wAt] = key;
      return out;
    }),
  };
}

/* ---------------------------------------------------------------------------------------------- *
 * Reporting helpers.
 * ---------------------------------------------------------------------------------------------- */

/** Personal / free-text columns whose VALUES must not appear in a report. Codes and numbers stay readable. */
const PERSONAL =
  /(NAME|ADD\d|ADDRESS|MOBILE|PHONE|PAN|GST_NO|GSTIN|EMAIL|CITY|AREA|REMARK|DESC|NARR|IT_NAME|CHQ_PRINT|ADHAR|AADHAR)/i;
const NOT_PERSONAL = /^(BOOK_NAME|TAX_NAME|LDR_NAME_TYPE)$/i;

export function maskValue(column, value) {
  const v = value == null ? '(null)' : String(value);
  if (PERSONAL.test(column) && !NOT_PERSONAL.test(column)) {
    if (v === '' || v === '(null)') return v;
    return `<text ${v.length}ch>`;
  }
  return v;
}

/**
 * Differences the replay is EXPECTED to report because the web follows the current desktop source while the replayed
 * year was written by an older build (owner decision: copy the current DataCareNext source). They are grouped apart
 * in the report as "desktop build difference" rather than as defects. These are the Sales Order and Wh Sales
 * entries, matched per group by table and column (a tolerance or row-key entry only for its own kind); the SALES key
 * renumbering is matched per field by saleKeyRole below.
 */
export const KNOWN_BUILD_DIFFERENCES = [
  {
    family: 'SALES ORDER',
    table: 'SL_ORD_DETL',
    columns: ['TAG_NO'],
    note: "untagged order line TAG_NO: data '', source 'N' (TR_SALE_ORD.cs:9208-9215)",
  },
  {
    family: 'SALES ORDER',
    table: 'ROJ_MEL_DATA',
    // Only when every unpaired row is a day-book row 05 (key = voucher key + '05'); a missing advance row 01 stays a
    // defect.
    rowKeys: /^LEDR_KEY=.{21}05\s*$/,
    note:
      "scheme adjustment day-book row 05 (account 00079, 'MADJ - party'): source writes it whenever SCHM_AMT <> 0 " +
      '(Ac_Rojmel.cs:19), the data has none',
  },
  ...[
    ['RATE_CUT_ISU', ['ITM_FINE']],
    ['MAIN_STOCK', ['ITM_FINE']],
    ['ROJ_MEL_DATA', ['ITM_FINE']],
    ['AC_DATA', ['FINE_WT']],
    ['RATE_CUT_DATA', ['SL_FINE', 'TOT_FINE_DR']],
  ].map(([table, columns]) => ({
    family: 'WH SALES',
    table,
    columns,
    // Rounding a 3-decimal fine to 2 moves it by at most 0.005; a larger difference is not this.
    tolerance: 0.005,
    note:
      'loose-line fine net x (touch + wastage) / 100: data rounded to 2 decimals on the vouchers up to July 2024 and ' +
      'to 3 after, source Strings.Format(..., "0.000") (TR_WH_SALE.cs:10692, :10799)',
  })),
  {
    family: 'WH SALES',
    table: 'MAIN_STOCK',
    columns: ['TBL_CODE'],
    note: "loose-line issue stock TBL_CODE: data '001', source the line's own blank A.TBL_CODE (Ac_Stock.cs:153)",
  },
  ...['SALES ORDER', 'WH SALES'].map((family) => ({
    family,
    table: 'MAIN_STOCK',
    columns: ['ITM_LOT'],
    note:
      "stock ITM_LOT: data NULL up to July 2024 and '' from March 2025; source '' (Order_Stk, Ac_Stock.cs:86-97) " +
      "or the line's NOT NULL ITM_LOT (Wh_Sale_Stk, :153)",
  })),
  {
    family: 'WH SALES',
    table: 'MAIN_STOCK',
    columns: ['ITM_SIZE'],
    note: "received-line stock ITM_SIZE: data '', source the RATE_CUT_REC row's NULL A.ITM_SIZE (Ac_Stock.cs:155)",
  },
  {
    family: 'WH SALES',
    table: 'ROJ_MEL_DATA',
    columns: ['IT_TYPE', 'SIGN'],
    note: "purchase bill outstanding day-book row 13: data IT_TYPE 'G', SIGN '-'; source 'A', '' (Ac_Rojmel.cs:247)",
  },
  // B256 (WIN2-VERIFY-4 R3 P1): every 2024-25 PR_IDTL row has AC_CODE NULL; the source saves the party
  // (TR_PURC.cs:13221). AC_CODE is part of the content key, so those rows do not pair: they are known when the
  // unpaired rows match once AC_CODE is left out. The value difference itself is a FIELD_BUILD_DIFFERENCES row.
  {
    family: 'PURCHASE',
    table: 'PR_IDTL',
    pairs: (missing, extra) => sameRows(missing, extra, (r) => withoutField(r, 'AC_CODE')),
    note: 'purchase stone row PR_IDTL.AC_CODE: data NULL, source the party (TR_PURC.cs:13221)',
  },
  // B255: the purchase day book in the 2024-25 data was written by an older build with tighter row codes; the web
  // writes the source's (Ac_Rojmel.cs:119-175). ROJ_MEL_DATA pairs on LEDR_KEY, so a renumbered row is unpaired: the
  // rows are known when the unpaired desktop rows and web rows name the same roles on the same lines. Their amounts
  // are not compared here; the same money is compared on AC_DATA, which pairs on account and amount.
  {
    family: 'PURCHASE',
    table: 'ROJ_MEL_DATA',
    pairs: (missing, extra) =>
      sameRows(
        missing.map((r) => keyRole(rowKeyValue(r), PURCHASE_DAY_BOOK_ROLES.desktop)),
        extra.map((r) => keyRole(rowKeyValue(r), PURCHASE_DAY_BOOK_ROLES.web)),
      ),
    note:
      'purchase day-book row codes: older-build data (03 tax, 04 TCS, 08 party, 09 cheque, 11 kasar, 14 metal), ' +
      'source 06 / 07 / 13 / 14 / 16 / 20 (Ac_Rojmel.cs:136-173, B255)',
  },
  // SAL-608: the sale day book likewise.
  // #480: in a replay run normaliseCase pairs both day books by role and line first, so every column of a renumbered
  // row is compared and these two entries only see rows that pairing could not match (whose roles then differ, so
  // they stay defects). They still classify a diff.json made without the rows (an earlier run re-read).
  {
    family: 'SALES',
    table: 'ROJ_MEL_DATA',
    pairs: (missing, extra) =>
      sameRows(
        missing.map((r) => keyRole(rowKeyValue(r), SALE_DAY_BOOK_ROLES.desktop)),
        extra.map((r) => keyRole(rowKeyValue(r), SALE_DAY_BOOK_ROLES.web)),
      ),
    note:
      'sale day-book row codes: older-build data (01 item, 02 party, 04 tax, 11 cheque, 13 kasar, 16 old metal), ' +
      'source 02 / 03 / 05 / 16 / 18 / 21 (Ac_Rojmel.cs:49-106, SAL-608)',
  },
];

/** Whether two lists hold the same rows, compared through `as` (an undefined value never matches). */
function sameRows(a, b, as = (x) => x) {
  const x = a.map(as);
  const y = b.map(as);
  if (x.length !== y.length || x.some((v) => v === undefined) || y.some((v) => v === undefined))
    return false;
  x.sort();
  y.sort();
  return x.every((v, i) => v === y[i]);
}

/** A content row key without one field (`content:A=1|B=2|...`). */
function withoutField(row, column) {
  return String(row)
    .split('|')
    .map((part) => part.replace(/^content:/, ''))
    .filter((part) => !part.startsWith(`${column}=`))
    .join('|');
}

/** The LEDR_KEY value of a `LEDR_KEY=<key>` row key. */
function rowKeyValue(row) {
  return String(row).replace(/^LEDR_KEY=/, '');
}

/**
 * The role and line of a LEDR_KEY under one build's code map, or undefined. A plain key ends in the 2-character code;
 * a line key ends in STR(SR_NO)+code (ledger legs) or code+STR(SR_NO) (day-book rows), 12 characters with the line
 * right-aligned in 10. `roles.line` maps the line codes, `roles.plain` the others; `roles.lineless` names roles
 * whose line is not compared (one build posts them per voucher, the other per line).
 */
function keyRole(key, roles) {
  const k = String(key ?? '').trimEnd();
  const tail = k.slice(-12);
  if (/^\s+\d+$/.test(tail) || /^\d\d\s+\d+$/.test(tail)) {
    const codeFirst = /^\d\d\s/.test(tail);
    const code = codeFirst ? tail.slice(0, 2) : tail.slice(-2);
    const line = (codeFirst ? tail.slice(2) : tail.slice(0, 10)).trim();
    const role = roles.line?.[code];
    if (!role) return undefined;
    return roles.lineless?.includes(role) ? `${role}#` : `${role}#${line}`;
  }
  const role = roles.plain?.[k.slice(-2)];
  return role ? `${role}#` : undefined;
}

/**
 * B255: purchase LEDR_KEY codes. `desktop` is the 2024-25 data's older build, measured on books 035/036/041
 * (purchasePosting.ts before B255; WIN2-VERIFY-4 R3 P2): 01 party, 03 purchase, 06 tax, 07 TCS, 16/17 cash,
 * 18/19 kasar, 12/13 cheque, per-line 21 fine. `web` is Purc_Ledr's source numbering (Ac_Ledr.cs:377-468), which the
 * newer desktop build also writes. The roles are compared, so the colliding codes (data 18/19 kasar against source
 * 18/19 cheque, data 12/13 cheque against source 12/13 tax/TCS) cannot pass as a renumbering.
 */
const PURCHASE_KEY_ROLES = {
  desktop: {
    plain: {
      '01': 'party',
      '03': 'purchase',
      '06': 'tax',
      '07': 'tcs',
      12: 'cheque.party',
      13: 'cheque.account',
      16: 'cash.party',
      17: 'cash.account',
      18: 'kasar.party',
      19: 'kasar.account',
    },
    line: { 21: 'fine' },
    lineless: ['purchase'],
  },
  web: {
    plain: {
      '01': 'party',
      '09': 'purchase',
      10: 'purchase',
      11: 'labour',
      12: 'tax',
      13: 'tcs',
      16: 'hallmark',
      17: 'hallmark.tax',
      18: 'cheque.party',
      19: 'cheque.account',
      20: 'card.party',
      21: 'card.account',
      22: 'cash.party',
      23: 'cash.account',
      24: 'kasar.party',
      25: 'kasar.account',
      26: 'roundoff',
      27: 'discount.party',
      28: 'discount.account',
    },
    line: { '08': 'purchase', 29: 'fine', 30: 'silver.fine' },
    lineless: ['purchase'],
  },
};

/** B255: purchase day-book codes, older-build data (measured, purchaseRojmel.ts before B255) and source (:119-175). */
const PURCHASE_DAY_BOOK_ROLES = {
  desktop: {
    plain: { '03': 'tax', '04': 'tcs', '08': 'party', '09': 'cheque', 11: 'kasar' },
    line: { '01': 'item', 14: 'metal' },
  },
  web: {
    plain: { '06': 'tax', '07': 'tcs', 13: 'party', 14: 'cheque', 15: 'card', 16: 'kasar' },
    line: { '01': 'item', '02': 'item', 20: 'metal', 21: 'silver' },
  },
};

/** SAL-608: sale day-book codes, older-build data (measured) and source (Ac_Rojmel.cs:49-106); the web writes these. */
const SALE_DAY_BOOK_ROLES = {
  desktop: {
    plain: {
      ...{
        '02': 'party',
        '03': 'party.credit',
        '04': 'tax',
        '05': 'tcs',
        11: 'cheque',
        12: 'card',
      },
      ...{ 13: 'kasar', 14: 'advance', 15: 'discount', 18: 'card.adjusted' },
    },
    line: { '01': 'item', 16: 'oldmetal', 19: 'upi' },
  },
  web: {
    plain: {
      ...{
        '03': 'party',
        '04': 'party.credit',
        '05': 'tax',
        '06': 'tcs',
        16: 'cheque',
        17: 'card',
      },
      ...{ 18: 'kasar', 19: 'advance', 20: 'discount', 23: 'card.adjusted' },
    },
    line: { '02': 'item', 21: 'oldmetal', 24: 'upi' },
  },
};

const blankValue = (v) => v == null || v === '(null)' || String(v).trim() === '';
const zeroValue = (v) => !blankValue(v) && Number(v) === 0;

/**
 * B256 (WIN2-VERIFY-4 R3 S1-S6, S9, P1, R1): field differences the 2024-25 data owes to an older desktop build (or a
 * book renamed after its vouchers), judged per field on the two values, so only that exact pattern passes.
 */
export const FIELD_BUILD_DIFFERENCES = [
  {
    families: ['SALES', 'PURCHASE'],
    table: 'MAIN_STOCK',
    columns: ['ITM_LOT'],
    when: (d, w) => d === '(null)' && w === '',
    note:
      "stock ITM_LOT: data NULL up to August 2024 and '' from March 2025; source the line's ITM_LOT '' " +
      '(Sale_Stk Ac_Stock.cs:114, Purc_Stk :140)',
  },
  {
    families: ['SALES'],
    table: 'SL_DETL',
    columns: ['RATE_WITH'],
    when: (d, w) => blankValue(d) && w === 'N',
    note: "sale line RATE_WITH: data '', source the company's MsSlAmtType, blank read as 'N' (TR_SALE.cs:9161, :15432; MS_OPNCOMP.cs:881-884)",
  },
  {
    families: ['SALES'],
    table: 'SL_DETL',
    columns: ['TAG_GWT', 'TAG_NWT'],
    when: (d, w) => zeroValue(d) && !blankValue(w) && Number(w) !== 0,
    note: 'untagged sale line TAG_GWT / TAG_NWT: data 0, source the line gross / net weight (TR_SALE.cs:15413-15417)',
  },
  {
    families: ['SALES'],
    table: 'SL_DATA',
    columns: ['OTH_AMT'],
    when: (d) => zeroValue(d),
    note: 'sale header other charges: the data build wrote 0, the source writes the line total MSG_TOT[0,29] (TR_SALE.cs:15224)',
  },
  {
    families: ['SALES'],
    table: 'SL_DETL',
    columns: ['TBL_CODE'],
    when: (d, w) => blankValue(d) && w === '001',
    note: "untagged sale line with a blank counter: data NULL, source '001' (TR_SALE.cs:15388-15394)",
  },
  {
    families: ['SALES'],
    table: 'SL_DETL',
    columns: ['LBR_TYPE'],
    when: (d, w) => blankValue(d) && !blankValue(w),
    note: "sale line LBR_TYPE: data '', source the company's MsLbrType (TR_SALE.cs:9135, :15425)",
  },
  {
    families: ['PURCHASE'],
    table: 'PR_IDTL',
    columns: ['AC_CODE'],
    when: (d, w) => blankValue(d) && !blankValue(w),
    note: 'purchase stone row PR_IDTL.AC_CODE: data NULL, source the party (TR_PURC.cs:13221)',
  },
  {
    families: ['WH SALES', 'RATE CUT'],
    table: 'ROJ_MEL_DATA',
    columns: ['IT_TYPE', 'SIGN', 'ITM_FINE', 'ITM_RATE'],
    rowKey: /^LEDR_KEY=.{21}13\s*$/,
    when: (_d, w) => ['A', '', '(null)'].includes(String(w).trim()) || zeroValue(w),
    note: "Wh Sales / Rate Cut day-book row 13: data IT_TYPE 'G', SIGN '-', fine and rate; source money only 'A', '', 0, 0 (Ac_Rojmel.cs:247)",
  },
  {
    families: null,
    table: 'TEMP_BOOK_DATA',
    columns: ['BOOK_NAME'],
    when: (d, w) => !blankValue(d) && !blankValue(w) && renamedOld(String(d), String(w)),
    note: "TEMP_BOOK_DATA.BOOK_NAME: the name at save (TR_SALE.cs:15181) against the book's current name, renamed later with 'OLD' added (data, not a build)",
  },
];

/**
 * Whether `current` is `atSave` with the word OLD added once more (any case, any place), the book having been renamed
 * after the voucher. B259: a name that already held OLD at save and got a second OLD later counts too
 * ('SALE OLD' -> 'SALE OLD OLD'); each OLD of the current name is tried in turn.
 */
function renamedOld(atSave, current) {
  const norm = (x) => x.replace(/\s+/g, ' ').trim().toUpperCase();
  const target = norm(atSave);
  for (const m of current.matchAll(/old/gi)) {
    const stripped = current.slice(0, m.index) + current.slice(m.index + m[0].length);
    if (norm(stripped) === target) return true;
  }
  return false;
}

/** The per-field build-difference note of one difference (FIELD_BUILD_DIFFERENCES, purchase keys), or undefined. */
function fieldBuildDifferenceOf({ family, table, column, desktop, web, rowKey }) {
  const rule = FIELD_BUILD_DIFFERENCES.find(
    (r) =>
      (!r.families || r.families.includes(family)) &&
      r.table === table &&
      r.columns.includes(column) &&
      (!r.rowKey || r.rowKey.test(String(rowKey ?? ''))) &&
      r.when(desktop, web),
  );
  if (rule) return rule.note;
  if (family === 'PURCHASE' && table === 'AC_DATA' && column === 'LEDR_KEY') {
    const before = keyRole(desktop, PURCHASE_KEY_ROLES.desktop);
    return before && before === keyRole(web, PURCHASE_KEY_ROLES.web)
      ? `purchase LEDR_KEY renumbered, same role ${before.replace(/#$/, '')} (Ac_Ledr.cs:377-468, B255)`
      : undefined;
  }
  // B259: a purchase day-book row that pairs on its content but carries the older build's code (08 party -> 13,
  // 11 kasar -> 16, 14 metal -> 20, ...) differs only in LEDR_KEY; listed when both codes name the same role and line.
  if (family === 'SALES' && table === 'ROJ_MEL_DATA' && column === 'LEDR_KEY') {
    const before = keyRole(desktop, SALE_DAY_BOOK_ROLES.desktop);
    return before && before === keyRole(web, SALE_DAY_BOOK_ROLES.web)
      ? `sale day-book LEDR_KEY renumbered, same role ${before.replace(/#$/, '')} (Ac_Rojmel.cs:49-106, SAL-608)`
      : undefined;
  }
  // #480: the stored key of a day-book row paired by role and line (normaliseCase); every other column was compared.
  if (column === SAVED_KEY_COLUMN && table === 'ROJ_MEL_DATA') {
    const roles = dayBookRolesOf(family);
    const before = roles && keyRole(desktop, roles.desktop);
    if (!before || before !== keyRole(web, roles.web)) return undefined;
    if (keyPrefix(desktop) !== keyPrefix(web)) return undefined;
    return family === 'SALES'
      ? `sale day-book row code renumbered, same role ${before.replace(/#$/, '')}; paired by role and line, every other column compared (Ac_Rojmel.cs:49-106, SAL-608)`
      : `purchase day-book row code renumbered, same role ${before.replace(/#$/, '')}; paired by role and line, every other column compared (Ac_Rojmel.cs:136-173, B255)`;
  }
  if (family === 'PURCHASE' && table === 'ROJ_MEL_DATA' && column === 'LEDR_KEY') {
    const before = keyRole(desktop, PURCHASE_DAY_BOOK_ROLES.desktop);
    return before && before === keyRole(web, PURCHASE_DAY_BOOK_ROLES.web)
      ? `purchase day-book LEDR_KEY renumbered, same role ${before.replace(/#$/, '')} (Ac_Rojmel.cs:136-173, B255)`
      : undefined;
  }
  return undefined;
}

/** The note of a KNOWN_BUILD_DIFFERENCES entry covering a grouped difference, or undefined. */
function knownBuildDifferenceOf(group) {
  // An entry naming columns covers the value differences of those columns; one without covers its known rows.
  // A tolerance entry covers only the 'value-within-tolerance' kind; a row-key entry only the 'known rows' kinds.
  const columnEntry = KNOWN_BUILD_DIFFERENCES.find(
    (k) =>
      k.columns &&
      k.family === group.family &&
      k.table === group.table &&
      group.kind === (k.tolerance ? 'value-within-tolerance' : 'value') &&
      k.columns.includes(group.column),
  );
  if (columnEntry) return columnEntry.note;
  const known = KNOWN_BUILD_DIFFERENCES.find(
    (k) => !k.columns && k.family === group.family && k.table === group.table,
  );
  if (!known) return undefined;
  return (known.rowKeys || known.pairs) &&
    (group.kind === 'row-count (known rows)' || group.kind === 'rows-unpaired (known rows)')
    ? known.note
    : undefined;
}

/**
 * SALES: only the key TEXT is a build difference. AC_DATA rows pair on (AC_CODE, DR_AMT, CR_AMT) (bundleDiff.ts ROW_KEYS),
 * so an unpaired row or a row-count difference is a real posting difference and stays a defect. A paired row's
 * LEDR_KEY difference is a build difference only when the old code and the source code name the SAME role on the
 * same line: each key's code is translated to its role first, so the colliding codes (data 09 bank against source 09
 * tax, data 25 kasar against source 25 cash) cannot pass as a renumbering.
 */
const SALE_KEY_ROLES = {
  // The 2024-25 data's build.
  desktop: {
    '01': 'party',
    '02': 'item.line',
    '03': 'item.book',
    '04': 'tax',
    '09': 'bank.party',
    10: 'bank.account',
    17: 'oldmetal.party',
    18: 'oldmetal.account',
    19: 'cash.party',
    20: 'cash.account',
    21: 'cashpaid.party',
    22: 'cashpaid.account',
    23: 'cashpaid.party',
    24: 'cashpaid.account',
    25: 'kasar.party',
    26: 'kasar.account',
  },
  // The current source, Sales_Ledr (Ac_Ledr.cs:61-172); the web writes these.
  web: {
    '01': 'party',
    '07': 'item.line',
    '08': 'item.book',
    '09': 'tax',
    15: 'bank.party',
    16: 'bank.account',
    17: 'bank.party',
    18: 'bank.account',
    23: 'oldmetal.party',
    24: 'oldmetal.account',
    25: 'cash.party',
    26: 'cash.account',
    27: 'cashpaid.party',
    28: 'cashpaid.account',
    29: 'cashpaid.party',
    30: 'cashpaid.account',
    31: 'kasar.party',
    32: 'kasar.account',
  },
};

/**
 * The role and line of a sale LEDR_KEY as one side's build numbers it, or undefined for a code that side does not
 * map. A plain key ends in the 2-character code; a line key ends in STR(SR_NO)+code (line legs) or code+STR(SR_NO)
 * (settlement rows such as UPI), 12 characters with the line right-aligned in 10.
 */
export function saleKeyRole(key, side) {
  const k = String(key ?? '');
  const roles = SALE_KEY_ROLES[side];
  if (!roles) return undefined;
  const tail = k.slice(-12);
  if (/^\s+\d+$/.test(tail) || /^\d\d\s+\d+$/.test(tail)) {
    const codeFirst = /^\d\d\s/.test(tail);
    const code = codeFirst ? tail.slice(0, 2) : tail.slice(-2);
    const line = (codeFirst ? tail.slice(2) : tail.slice(0, 10)).trim();
    const role = roles[code];
    return role ? `${role}#${line}` : undefined;
  }
  const role = roles[k.slice(-2)];
  return role ? `${role}#` : undefined;
}

/**
 * The build-difference note of a difference, or undefined for a genuine one. SALES is judged per field (desktop and
 * web values); the other families per group (kind) against KNOWN_BUILD_DIFFERENCES.
 */
export function buildDifferenceOf(difference) {
  const { family, table, column, desktop, web } = difference;
  const field = fieldBuildDifferenceOf(difference);
  if (field) return field;
  if (family !== 'SALES' || table === 'ROJ_MEL_DATA') return knownBuildDifferenceOf(difference);
  if (table === 'AC_DATA' && column === 'LEDR_KEY') {
    const before = saleKeyRole(desktop, 'desktop');
    return before && before === saleKeyRole(web, 'web')
      ? `sale LEDR_KEY renumbered, same role ${before.replace(/#$/, '')} (Ac_Ledr.cs:61-172)`
      : undefined;
  }
  if (table === 'SL_DATA' && column === 'LBR_AMT' && Number(desktop) === 0) {
    return 'sale header labour: the data build wrote 0, the source writes the line labour total (TR_SALE.cs:15223)';
  }
  if (table === 'MAIN_STOCK' && column === 'SR_NO') {
    const pair = `${Number(desktop)}>${Number(web)}`;
    return pair === '1>3' || pair === '2>4'
      ? 'sale stock section SR_NO: data 1/2, source 3/4 (Ac_Stock.cs:114, :116)'
      : undefined;
  }
  return undefined;
}

/**
 * Group the field differences of a diff report so identical defects read as one line:
 * key = family | table | column | kind, with a count of cases and up to three masked examples.
 */
/** 'value-within-tolerance' when a tolerance build difference names the column and the two numbers are that close. */
function valueKind(family, table, d) {
  const entry = KNOWN_BUILD_DIFFERENCES.find(
    (k) => k.tolerance && k.family === family && k.table === table && k.columns.includes(d.column),
  );
  const a = Number(d.desktop);
  const b = Number(d.web);
  return entry &&
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    Math.abs(a - b) <= entry.tolerance + 1e-9
    ? 'value-within-tolerance'
    : 'value';
}

/*
 * B269 (REALDATA-R5 R5-01): two older-build patterns the replay can only see on a whole row, each listed only on its
 * exact shape. `tablesOf(caseId, side)` gives the normalised tables of the case (normaliseCase keeps them).
 */
const CASH_SLOT_BOOK = { '01': 'CASH REC', '04': 'CASH PAY' };

/** A row's value of one column of a normalised table (columns matched upper-case), or undefined. */
const cell = (t, row, name) => {
  const at = t ? columnAt(t, name) : -1;
  return at < 0 ? undefined : row[at];
};

/**
 * Cash day-book rows 01 (cash receipt) and 04 (cash payment): the source writes the party in AC_CODE and the cash
 * account in LD_CODE (`A.AC_CODE,B.AC_CODE`, Ac_Rojmel.cs:181, :187; the web since #546, cashBankLegs.ts:368-384);
 * the older build wrote them the other way round. Listed only when the row's two codes are exactly swapped and no
 * other column of the row differs, on a row whose desktop BOOK_NAME is that cash book.
 */
function cashCodeOrderOf(field, rowDiffs, tablesOf, caseId) {
  if (field.family !== 'CASH/BANK' || field.table !== 'ROJ_MEL_DATA') return undefined;
  if (!['AC_CODE', 'LD_CODE'].includes(field.column)) return undefined;
  const m = /^LEDR_KEY=(.*)$/.exec(String(field.rowKey ?? ''));
  if (!m) return undefined;
  const key = m[1].trim();
  const tail = key.slice(-12);
  const book = /^\d\d\s+\d+$/.test(tail) ? CASH_SLOT_BOOK[tail.slice(0, 2)] : undefined;
  if (!book || rowDiffs?.length !== 2) return undefined;
  const ac = rowDiffs.find((x) => x.column === 'AC_CODE');
  const ld = rowDiffs.find((x) => x.column === 'LD_CODE');
  if (!ac || !ld || ac.desktop === ac.web) return undefined;
  if (ac.desktop !== ld.web || ld.desktop !== ac.web) return undefined;
  const t = tablesOf?.(caseId, 'desktop')?.ROJ_MEL_DATA;
  const row = t?.rows.find((r) => str(cell(t, r, 'LEDR_KEY')) === key);
  if (!row || str(cell(t, row, 'BOOK_NAME')).toUpperCase() !== book) return undefined;
  return (
    'cash day-book row 01 / 04: older-build data holds the cash account in AC_CODE and the party in LD_CODE; ' +
    'source the party in AC_CODE, the cash account in LD_CODE (Ac_Rojmel.cs:181, :187; #546, B269)'
  );
}

/**
 * Purchase tax row 1 TOT_AMT: the source writes TOT_AMT - (OTH_AMT + OTH_TAX_AMT + HM_AMT + HM_TAX_AMT)
 * (Purc_GST, Ac_Tax.cs:122; the web since #540); the older build wrote row 2's TOT_AMT - (HM_AMT + HM_TAX_AMT).
 * Listed only when the desktop value is the older formula and the web value the source's, both on row 1 and from
 * the desktop header, and the other charges are not zero.
 */
function purchaseTaxRowOneOf(field, tablesOf, caseId) {
  if (field.family !== 'PURCHASE' || field.table !== 'TAX_DATA' || field.column !== 'TOT_AMT')
    return undefined;
  const desktop = tablesOf?.(caseId, 'desktop');
  const web = tablesOf?.(caseId, 'web');
  const pr = desktop?.PR_DATA;
  if (!pr || pr.rows.length !== 1 || !desktop.TAX_DATA || !web?.TAX_DATA) return undefined;
  const h = (name) => num(cell(pr, pr.rows[0], name));
  const other = h('OTH_AMT') + h('OTH_TAX_AMT');
  const hallmark = h('HM_AMT') + h('HM_TAX_AMT');
  const near = (a, b) => Math.abs(a - b) <= 0.005;
  const d = num(field.desktop);
  const w = num(field.web);
  if (other === 0 || !near(d, h('TOT_AMT') - hallmark) || !near(w, h('TOT_AMT') - hallmark - other))
    return undefined;
  const rowsAt = (t, value) =>
    t.rows
      .filter((r) => near(num(cell(t, r, 'TOT_AMT')), value))
      .map((r) => num(cell(t, r, 'SR_NO')));
  // The desktop row 1 holds the older value; the web's source value sits on row 1 and on no other row.
  if (!rowsAt(desktop.TAX_DATA, d).includes(1)) return undefined;
  const webRows = rowsAt(web.TAX_DATA, w);
  if (webRows.length !== 1 || webRows[0] !== 1) return undefined;
  return (
    'purchase tax row 1 TOT_AMT: older-build data TOT_AMT - (HM_AMT + HM_TAX_AMT) like row 2; source ' +
    'TOT_AMT - (OTH_AMT + OTH_TAX_AMT + HM_AMT + HM_TAX_AMT) (Ac_Tax.cs:122; #540, B269)'
  );
}

export function groupDifferences(report, familyOfCase, tablesOf = replayCaseTables) {
  const groups = new Map();
  const builds = new Map();
  const add = (fam, table, column, kind, caseId, example) => {
    const key = `${fam}|${table}|${column}|${kind}`;
    const g = groups.get(key) ?? {
      family: fam,
      table,
      column,
      kind,
      cases: new Set(),
      examples: [],
    };
    g.cases.add(caseId);
    if (example && g.examples.length < 3) g.examples.push({ caseId, ...example });
    groups.set(key, g);
  };
  for (const c of report.cases) {
    const fam = familyOfCase(c.caseId);
    for (const t of c.tables) {
      if (t.presentOn === 'desktop-only')
        add(fam, t.table, '*', 'table-not-written-by-web', c.caseId);
      else if (t.presentOn === 'web-only')
        add(fam, t.table, '*', 'table-written-only-by-web', c.caseId);
      else {
        // Unpaired rows a row-key build difference names (every one of them) are grouped apart.
        const rowEntry = KNOWN_BUILD_DIFFERENCES.find(
          (k) => (k.rowKeys || k.pairs) && k.family === fam && k.table === t.table,
        );
        const unpaired = [...t.missingRows, ...t.extraRows];
        const known =
          rowEntry &&
          unpaired.length &&
          (rowEntry.pairs
            ? rowEntry.pairs(t.missingRows, t.extraRows)
            : unpaired.every((r) => rowEntry.rowKeys.test(r)))
            ? ' (known rows)'
            : '';
        if (t.desktopRows !== t.webRows)
          add(fam, t.table, '*', `row-count${known}`, c.caseId, {
            desktop: String(t.desktopRows),
            web: String(t.webRows),
          });
        else if (unpaired.length) add(fam, t.table, '*', `rows-unpaired${known}`, c.caseId);
        for (const col of t.missingColumns)
          add(fam, t.table, col, 'column-missing-in-web', c.caseId);
        const byRow = new Map();
        for (const d of t.differences) byRow.set(d.rowKey, [...(byRow.get(d.rowKey) ?? []), d]);
        for (const d of t.differences) {
          const field = {
            family: fam,
            table: t.table,
            column: d.column,
            desktop: d.desktop,
            web: d.web,
            rowKey: d.rowKey,
          };
          const build =
            (fam === 'SALES' ? buildDifferenceOf(field) : fieldBuildDifferenceOf(field)) ??
            cashCodeOrderOf(field, byRow.get(d.rowKey), tablesOf, c.caseId) ??
            purchaseTaxRowOneOf(field, tablesOf, c.caseId);
          add(
            fam,
            t.table,
            d.column,
            build ? 'build-difference' : valueKind(fam, t.table, d),
            c.caseId,
            {
              rowKey: d.rowKey.startsWith('content:')
                ? '(content key)'
                : maskValue('key', d.rowKey),
              desktop: maskValue(d.column, d.desktop),
              web: maskValue(d.column, d.web),
            },
          );
          if (build) builds.set(`${fam}|${t.table}|${d.column}|build-difference`, build);
        }
      }
    }
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      cases: g.cases.size,
      buildDifference:
        builds.get(`${g.family}|${g.table}|${g.column}|${g.kind}`) ?? knownBuildDifferenceOf(g),
    }))
    .sort((a, b) => b.cases - a.cases || a.table.localeCompare(b.table));
}

/** Per-family tallies from the replay log and the diff. */
export function familyTallies(results, report) {
  const byCase = new Map(report.cases.map((c) => [c.caseId, c]));
  const out = {};
  for (const r of results) {
    const f = (out[r.family] ??= {
      vouchers: 0,
      replayed: 0,
      matched: 0,
      differed: 0,
      couldNotReplay: 0,
      reasons: {},
    });
    f.vouchers += 1;
    if (r.status !== 'REPLAYED') {
      f.couldNotReplay += 1;
      const reason = shortReason(r.reason);
      f.reasons[reason] = (f.reasons[reason] ?? 0) + 1;
      continue;
    }
    f.replayed += 1;
    const d = byCase.get(r.caseId);
    if (d?.matched) f.matched += 1;
    else f.differed += 1;
  }
  return out;
}

/** A refusal message reduced to its shape, so the same refusal on many vouchers groups together. */
export function shortReason(reason) {
  return String(reason ?? 'unknown')
    .replace(/\b\d{5}\b/g, '#####')
    .replace(/\b0\d{4,}\b/g, '<code>')
    .replace(/\d+(\.\d+)?/g, 'N')
    .slice(0, 160);
}

/**
 * TEMP_BOOK_DATA has no year and its VCH_NO is the header's HD_VCH_NO, not its visible number
 * (TR_CASH.cs:2976-3004). Resolve independently on each side, including company/location.
 * A header without a hidden identity has no attributable TEMP_BOOK_DATA comparison.
 */
export function withHiddenBookRows(tables, header, tempRows) {
  const out = { ...tables };
  delete out.TEMP_BOOK_DATA;
  const headers = tables[header] ?? [];
  const rows = tempRows.filter((r) =>
    headers.some(
      (h) =>
        str(h.HD_VCH_NO) &&
        str(r.VCH_NO) === str(h.HD_VCH_NO) &&
        ['CO_CODE', 'LC_CODE', 'CO_BOOK'].every((c) => str(r[c]) === str(h[c])),
    ),
  );
  if (rows.length) out.TEMP_BOOK_DATA = rows;
  return out;
}
