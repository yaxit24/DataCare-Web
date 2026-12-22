import { get } from './api';

/**
 * The day's RATE_MAST rate of the item's group for one gram, whole rupee, as "0.00" (TR_SALE_ORD.cs:7374-7394 and
 * :4065-4084: GR_RATE / 10 on the voucher date); null when that day has no rate.
 */
export async function orderDayRate(itCode: string, vchDate: string): Promise<string | null> {
  if (!itCode.trim() || !vchDate) return null;
  try {
    const { rate } = await get<{ rate: number }>(
      `/rate?itCode=${encodeURIComponent(itCode.trim())}&date=${encodeURIComponent(vchDate)}`,
    );
    return rate > 0 ? rate.toFixed(2) : null;
  } catch {
    return null;
  }
}
