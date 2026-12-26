/**
 * The bill-wise rows of Party Opening (TR_AC_OPBL: the MSG grid, columns 1-18, MSG_CLEAR :1562-1675): the row's shape, the
 * columns in desktop order, a blank row, the fine a G or S row works out (CommPassTotal) and the signed totals under the
 * grid (MSG_TOT_FILL). Numbers are kept as typed text until save. The grid itself is BillGrid.tsx.
 */
/** One bill-wise row. */
export interface Bill {
  key: number;
  vchNo: string;
  vchDate: string;
  billNo: string;
  crDays: string;
  itemDesc: string;
  itType: string;
  grossWt: string;
  netWt: string;
  ghatWt: string;
  touch: string;
  wastage: string;
  goldFine: string;
  silverFine: string;
  dmPcs: string;
  dmWt: string;
  dmAmt: string;
  amount: string;
  sign: string;
}
export type BillField = Exclude<keyof Bill, 'key'>;
/** A bill row as the API sends and takes it. */
export type BillRow = Record<BillField, string | number | null>;

/** The grid's columns in desktop order (MSG_CLEAR, TR_AC_OPBL.cs:1562-1675). `num` is the places a number shows. */
export const BILL_COLUMNS: { field: BillField; label: string; width: number; num?: number }[] = [
  { field: 'vchNo', label: 'VchNo', width: 70 },
  { field: 'vchDate', label: 'VchDate', width: 130 },
  { field: 'billNo', label: 'BillNo', width: 70 },
  { field: 'crDays', label: 'Days', width: 50, num: 0 },
  { field: 'itemDesc', label: 'Item Name', width: 140 },
  { field: 'itType', label: 'ItType', width: 50 },
  { field: 'grossWt', label: 'GrWt', width: 80, num: 3 },
  { field: 'netWt', label: 'NetWt', width: 80, num: 3 },
  { field: 'ghatWt', label: 'GhtWt', width: 70, num: 2 },
  { field: 'touch', label: 'Touch', width: 60, num: 2 },
  { field: 'wastage', label: 'West%', width: 60, num: 2 },
  { field: 'goldFine', label: 'Gold Fine', width: 80, num: 3 },
  { field: 'silverFine', label: 'Silver Fine', width: 80, num: 3 },
  { field: 'dmPcs', label: 'DmPcs', width: 55, num: 0 },
  { field: 'dmWt', label: 'DmWt', width: 65, num: 2 },
  { field: 'dmAmt', label: 'DmAmt', width: 80, num: 2 },
  { field: 'amount', label: 'Amount', width: 100, num: 2 },
  { field: 'sign', label: 'Cr/Dr', width: 50 },
];
/** TR_AC_OPBL.cs:2905-2916 (TR_AC_OPBL_KeyPress): the text boxes upper-case every typed character. */
export const TEXT_FIELDS: BillField[] = ['vchNo', 'billNo', 'itemDesc'];

let billKey = 0;
/**
 * A new row. ItType is empty on the first row and taken from the row above on the next ones (CommPassAdd, :1841-1851); Cr/Dr is
 * always typed (:3069-3073).
 */
export const blankBill = (vchDate = '', itType = ''): Bill => ({
  key: (billKey += 1),
  vchNo: '',
  vchDate,
  billNo: '',
  crDays: '',
  itemDesc: '',
  itType,
  grossWt: '',
  netWt: '',
  ghatWt: '',
  touch: '',
  wastage: '',
  goldFine: '',
  silverFine: '',
  dmPcs: '',
  dmWt: '',
  dmAmt: '',
  amount: '',
  sign: '',
});
export const n = (v: string) => Number(v || 0) || 0;
export const fixed = (v: number, places: number) => (v ? v.toFixed(places) : '');
/**
 * CommPassTotal (TR_AC_OPBL.cs:1853-1880): a G row's gold fine and an S row's silver fine are the net weight times
 * (touch + wastage) / 100, or the net weight when touch is blank.
 * The desktop runs it when any figure or Cr/Dr is left (MSG_LeaveCell, :1799-1828), so a typed fine gives way to the worked-out
 * one: `left` is that, the cell being left. Only then does the gross weight fill a blank net weight (case 7, :1816-1822): filled
 * while typing, the net weight kept the first digit alone (B272).
 */
export function recalc(b: Bill, changed: BillField, left = false): Bill {
  const next = { ...b };
  if (left && changed === 'grossWt' && !n(next.netWt)) next.netWt = fixed(n(next.grossWt), 3);
  if (left || ['netWt', 'touch', 'wastage', 'itType'].includes(changed)) {
    const fine = n(next.touch)
      ? (n(next.netWt) * (n(next.touch) + n(next.wastage))) / 100
      : n(next.netWt);
    if (next.itType === 'G') next.goldFine = fixed(fine, 3);
    if (next.itType === 'S') next.silverFine = fixed(fine, 3);
  }
  return next;
}
/** The cells MSG_LeaveCell works the fine out after (:1799-1828): every figure but Days and DmPcs, and Cr/Dr. */
export const FINE_CELLS: readonly BillField[] = BILL_COLUMNS.filter(
  (c) => c.field === 'sign' || (c.num !== undefined && c.field !== 'crDays' && c.field !== 'dmPcs'),
).map((c) => c.field);
export const isBlank = (b: Bill) =>
  ![b.vchNo, b.billNo, b.itemDesc].some((v) => v.trim()) &&
  ![b.grossWt, b.netWt, b.goldFine, b.silverFine, b.amount, b.dmWt].some((v) => n(v));
/** MSG_TOT_FILL: Cr rows add and Dr rows subtract; gold only from G rows, silver only from S rows. */
export function billTotals(bills: Bill[]) {
  const t = { grossWt: 0, netWt: 0, goldFine: 0, silverFine: 0, dmWt: 0, dmAmt: 0, amount: 0 };
  for (const b of bills) {
    const k = b.sign === 'D' ? -1 : 1;
    t.grossWt += k * n(b.grossWt);
    t.netWt += k * n(b.netWt);
    if (b.itType === 'G') t.goldFine += k * n(b.goldFine);
    if (b.itType === 'S') t.silverFine += k * n(b.silverFine);
    t.dmWt += k * n(b.dmWt);
    t.dmAmt += k * n(b.dmAmt);
    t.amount += k * n(b.amount);
  }
  return t;
}
export type BillTotals = ReturnType<typeof billTotals>;
export const asBill = (r: BillRow): Bill => {
  const b = blankBill();
  for (const c of BILL_COLUMNS) {
    const v = r[c.field];
    b[c.field] =
      v === null || v === undefined
        ? ''
        : c.num !== undefined
          ? fixed(Number(v), c.num)
          : String(v);
  }
  return b;
};
