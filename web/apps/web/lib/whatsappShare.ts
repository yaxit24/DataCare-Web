/**
 * X03 (decision D6): the WhatsApp share link of a voucher print. The desktop sends the bill by WhatsApp from the
 * Print button (TR_SALE_HM.cs:11842-11846, WappReport :12006-12033) to `MsCountryId + party mobile` with
 * `"Dear : " + party + " Bill No = " + vchNo + " Total :" + total + " " + SmsDetail` (:11612). The web opens a
 * wa.me link in a new tab and sends nothing from the server. The link carries only that message, never a token.
 */

/** DC_Main.MsCountryId defaults to "91" (MS_OPNCOMP.cs:1120-1123). */
export const WHATSAPP_COUNTRY_ID = '91';

/** The mobile as wa.me digits, or '' when it has none: a 10-digit number gets the country code, longer ones are kept. */
export function whatsappPhone(mobile: string | null | undefined): string {
  const digits = String(mobile ?? '').replace(/\D/g, '');
  // The desktop sends only when the mobile is longer than 5 characters (TR_SALE_HM.cs:12008).
  if (digits.length <= 5) return '';
  const national = digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return national.length === 10 ? WHATSAPP_COUNTRY_ID + national : national;
}

export interface WhatsAppShare {
  coName?: string | null;
  party?: string | null;
  voucherType?: string | null;
  vchNo: string;
  /** dd/MM/yyyy as the screen shows it. */
  date?: string | null;
  amount: string;
  mobile?: string | null;
}

/** The short message: the desktop's "Dear : party Bill No = n Total :amt" with the voucher type, date and company. */
export function whatsappMessage(s: WhatsAppShare): string {
  const type = String(s.voucherType ?? '').trim() || 'Bill';
  const party = String(s.party ?? '').trim();
  return [
    party ? `Dear : ${party}` : 'Dear Customer',
    `${type} No = ${s.vchNo}`,
    s.date ? `Date : ${s.date}` : '',
    `Total :${s.amount}`,
    String(s.coName ?? '').trim() ? `- ${String(s.coName).trim()}` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** `https://wa.me/<phone>?text=<message>`, or null when the party has no mobile (the button is then disabled). */
export function whatsappShareUrl(s: WhatsAppShare): string | null {
  const phone = whatsappPhone(s.mobile);
  return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(whatsappMessage(s))}` : null;
}
