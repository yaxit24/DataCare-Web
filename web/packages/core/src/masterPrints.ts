/**
 * The printed lists of the five masters: one column set for the list on the screen and for the printed document, so what
 * the operator sees is what prints (U336). The desktop's report files (AcMast, PartyMast, EmpMast, TaxMast, GroupMast)
 * do not come with it; captions and figures follow each master's form.
 */
export interface MasterPrintColumn {
  key: string;
  caption: string;
  /** `money` groups the rupees; `two` and `rate` are the form's plain figures (a tax's own rows carry three places). */
  kind?: 'text' | 'count' | 'money' | 'two' | 'rate' | 'itemType';
}

export interface MasterPrintSpec {
  /** The Crystal report name (`DC_Main.RptName`). */
  report: string;
  title: string;
  columns: MasterPrintColumn[];
}

const ITEM_TYPE_NAMES: Record<string, string> = {
  ...{ G: 'Gold', S: 'Silver', D: 'Diamond', R: 'Real Stone' },
  ...{ E: 'Emitation', O: 'Other', P: 'Platinum' },
};

export const masterPrintIsFigure = (column: MasterPrintColumn): boolean =>
  ['count', 'money', 'two', 'rate'].includes(column.kind ?? 'text');

export function masterPrintCell(row: Record<string, unknown>, column: MasterPrintColumn): string {
  const value = row[column.key];
  const text = String(value ?? '');
  const figure = Number(value ?? 0) || 0;
  switch (column.kind) {
    case 'money':
      return figure.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'two':
      return figure.toFixed(2);
    case 'rate':
      return figure.toFixed(Number(row.srNo ?? 0) === 0 ? 2 : 3);
    case 'itemType':
      return ITEM_TYPE_NAMES[text] ?? text;
    default:
      return text;
  }
}

/** The columns of each master print: the fields its form shows. */
export const MASTER_PRINTS = {
  party: {
    report: 'AcMast',
    title: 'Party Master',
    columns: [
      { key: 'code', caption: 'Code' },
      { key: 'name', caption: 'Name' },
      { key: 'group', caption: 'Group' },
      { key: 'address', caption: 'Address' },
      { key: 'city', caption: 'City' },
      { key: 'mobile', caption: 'Mobile No' },
      { key: 'gstNo', caption: 'Gst No' },
    ],
  },
  address: {
    report: 'PartyMast',
    title: 'Address Master',
    columns: [
      { key: 'code', caption: 'Code' },
      { key: 'name', caption: 'Name' },
      { key: 'address', caption: 'Address' },
      { key: 'city', caption: 'City' },
      { key: 'pin', caption: 'Pin Code' },
      { key: 'mobile', caption: 'Mobile No' },
      { key: 'phone', caption: 'Phone No' },
    ],
  },
  employee: {
    report: 'EmpMast',
    title: 'Employee Master',
    columns: [
      { key: 'code', caption: 'Code' },
      { key: 'name', caption: 'Name' },
      { key: 'user', caption: 'User Name' },
      { key: 'account', caption: 'Account Code' },
      { key: 'amount', caption: 'Amount', kind: 'money' },
      { key: 'dayHours', caption: 'Day Hour', kind: 'two' },
    ],
  },
  tax: {
    report: 'TaxMast',
    title: 'Tax Master',
    columns: [
      { key: 'code', caption: 'Code' },
      { key: 'srNo', caption: 'Sr', kind: 'count' },
      { key: 'taxType', caption: 'Tax Type' },
      { key: 'name', caption: 'Tax Name' },
      { key: 'pct', caption: 'Tax %', kind: 'rate' },
      { key: 'addPct', caption: 'Add Tax %', kind: 'two' },
      { key: 'account', caption: 'Ac Code' },
    ],
  },
  group: {
    report: 'GroupMast',
    title: 'Item Group Master',
    columns: [
      { key: 'code', caption: 'Code' },
      { key: 'name', caption: 'Name' },
      { key: 'itemType', caption: 'Type', kind: 'itemType' },
      { key: 'tradeType', caption: 'Trade' },
      { key: 'rateTouch', caption: 'Rate Touch', kind: 'two' },
      { key: 'purcTouch', caption: 'Purc Touch', kind: 'two' },
      { key: 'melting', caption: 'Melting %', kind: 'two' },
      { key: 'west', caption: 'West %', kind: 'two' },
      { key: 'saleAc', caption: 'Sales Ac' },
      { key: 'purcAc', caption: 'Purchase Ac' },
      { key: 'hsn', caption: 'Hsn Code' },
      { key: 'taxPct', caption: 'Tax %', kind: 'two' },
    ],
  },
} satisfies Record<string, MasterPrintSpec>;
