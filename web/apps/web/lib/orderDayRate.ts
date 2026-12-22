import { get } from './api';

export interface FineRates {
  gold: number;
  silver: number;
}

/** The fine gold and silver rates of the last day on or before the date, for a gram (TR_SALE_ORD.cs:4505-4595). */
export async function orderFineRates(vchDate: string): Promise<FineRates> {
  try {
    return await get<FineRates>(`/rate?fine=Y&date=${encodeURIComponent(vchDate)}`);
  } catch {
    return { gold: 0, silver: 0 };
  }
}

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
