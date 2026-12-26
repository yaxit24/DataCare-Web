/**
 * AC_GST_TYPE decides the GST split of a voucher: only 'I' is inter-state (IGST); 'L', blank and any other value are local
 * (Ac_Tax.cs:92-128 and TR_SALE.cs:15112 test `= 'I'` and `<> 'I'`).
 */
export const isInterStateType = (gstType: unknown): boolean =>
  String(gstType ?? '')
    .trim()
    .toUpperCase() === 'I';
