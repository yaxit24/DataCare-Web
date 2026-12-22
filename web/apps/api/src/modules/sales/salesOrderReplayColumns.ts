/**
 * The Sales Order line cells the design / labour journal replays (salesOrder.ts replaySalesOrderLineTx), and the
 * SL_ORD_DETL column each one reads its saved value from. Moved out of salesOrder.ts (size budget).
 */
export const REPLAY_NUMBERS = [
  'pcs',
  'grossWt',
  'netWt',
  'ghtWt',
  'rate',
  'touch',
  'westPct',
  'labourPct',
  'labourRate',
  'labourAmount',
  'otherAmount',
] as const;
export const REPLAY_TEXT = [
  'itCode',
  'designNo',
  'itmSize',
  'karigarName',
  'designImageId',
  'labourType',
] as const;
export const REPLAY_COLUMNS = {
  pcs: 'ITM_PCS',
  grossWt: 'ITM_GWT',
  netWt: 'ITM_NWT',
  ghtWt: 'ITM_GHT_WT',
  rate: 'ITM_RATE',
  touch: 'ITM_TOUCH',
  westPct: 'ITM_WEST_PRC',
  labourPct: 'LBR_PRC',
  labourRate: 'LBR_RATE',
  labourAmount: 'LBR_AMT',
  otherAmount: 'OTH_AMT',
  itCode: 'IT_CODE',
  designNo: 'DESIGN_NO',
  itmSize: 'ITM_SIZE',
  karigarName: 'KR_NAME',
  designImageId: 'DESIGN_IMG_ID',
  labourType: 'LBR_TYPE',
} as const;
/** The amounts and the Tax% typed in the row, and the item's rate type: replayed when the journal carries them. */
export const REPLAY_AMOUNTS = {
  itemAmount: 'ITM_AMT',
  lineTotalAmount: 'TOT_AMT',
  mrp: 'ITM_MRP',
  taxPct: 'TAX_PRC',
} as const;
